#!/usr/bin/env python3
"""
DockyDroid — Lightweight Linux / Synology NAS Self-Hosted Backend (v1.0.4)
Zero external Python dependencies (stdlib only).

Features:
  - Serves the DockyDroid PWA from ./web (strict no-cache headers for instant upgrades)
  - Multi-tablet household sync via GET / POST / PUT /api/state -> data/state.json
  - Live storage health diagnostics via GET /api/health
  - CORS-free ICS/WebCal/CalDAV proxy via GET /api/ics-proxy?url=...
  - Cloud Photo Album resolver via GET /api/photo-album?provider=...&url=...
    (Google Photos, Apple iCloud Shared Albums, Amazon Photos)
  - Local Home Assistant REST proxy via POST /api/ha-proxy
  - Local NAS photo slideshow streaming via GET /api/photos & /photos/<file>
"""

import json
import mimetypes
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = Path(os.environ.get("DOCKY_WEB_DIR", ROOT_DIR / "web")).resolve()
DATA_DIR = Path(os.environ.get("DOCKY_DATA_DIR", ROOT_DIR / "data")).resolve()
PHOTOS_DIR = Path(os.environ.get("DOCKY_PHOTOS_DIR", ROOT_DIR / "photos")).resolve()
HOST = os.environ.get("DOCKY_HOST", "0.0.0.0")
PORT = int(os.environ.get("DOCKY_PORT", "8088"))

try:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
except Exception as exc:
    print(f"[DockyDroid] WARNING: Could not create DATA_DIR {DATA_DIR}: {exc}", flush=True)

try:
    PHOTOS_DIR.mkdir(parents=True, exist_ok=True)
except Exception as exc:
    print(f"[DockyDroid] WARNING: Could not create PHOTOS_DIR {PHOTOS_DIR}: {exc}", flush=True)

STATE_FILE = DATA_DIR / "state.json"
STATE_LOCK = threading.Lock()

PHOTO_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
MAX_BODY_BYTES = 25 * 1024 * 1024  # 25 MB (supports ink sketches & uploaded photos)
USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

ALBUM_CACHE = {}  # (provider, url) -> (expires_at, photos_list)
ALBUM_CACHE_TTL = 900  # 15 minutes (keeps expiring iCloud/Amazon CDN links fresh)

mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("image/svg+xml", ".svg")


def check_data_writable():
    probe = DATA_DIR / ".write_probe"
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return True, ""
    except Exception as exc:
        return False, str(exc)


def _http_request(url, method="GET", body=None, headers=None, timeout=15):
    hdrs = {"User-Agent": USER_AGENT}
    if headers:
        hdrs.update(headers)
    data = body.encode("utf-8") if isinstance(body, str) else body
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, dict(resp.headers.items()), resp.read(8 * 1024 * 1024)


def detect_photo_provider(url: str, hint: str = "auto") -> str:
    h = (hint or "auto").lower().strip()
    if h in ("google", "icloud", "amazon"):
        return h
    low = url.lower()
    if "photos.app.goo.gl" in low or "photos.google.com" in low:
        return "google"
    if "icloud.com/sharedalbum" in low or "sharedstreams.icloud.com" in low:
        return "icloud"
    if "amazon." in low and "/photos/" in low:
        return "amazon"
    return "google"


def resolve_google_photos(url: str):
    _, _, raw = _http_request(url)
    html = raw.decode("utf-8", errors="ignore")
    # Public Google Photos shared album image URLs use /pw/<token>
    matches = re.findall(r'https://lh3\.googleusercontent\.com/pw/[A-Za-z0-9_\-]+', html)
    seen = set()
    photos = []
    for base in matches:
        if base in seen:
            continue
        seen.add(base)
        photos.append({
            "url": f"{base}=w1600-no",
            "caption": "Google Photos",
            "provider": "google"
        })
        if len(photos) >= 100:
            break
    if not photos:
        raise ValueError("No public photos found. Make sure Link Sharing is turned ON for this Google Photos album.")
    return photos


def resolve_icloud_photos(url: str):
    token = ""
    if "#" in url:
        token = url.split("#", 1)[1].strip().split("/")[0].split("?")[0]
    else:
        token = url.rstrip("/").split("/")[-1].split("?")[0]
    if not token or not re.match(r"^[A-Za-z0-9_-]{8,}$", token):
        raise ValueError("Invalid iCloud Shared Album link (expected https://www.icloud.com/sharedalbum/#TOKEN)")

    host = "p23-sharedstreams.icloud.com"
    webstream_url = f"https://{host}/{token}/sharedstreams/webstream"
    payload = json.dumps({"streamCtag": None})

    try:
        _, _, raw = _http_request(
            webstream_url,
            method="POST",
            body=payload,
            headers={"Content-Type": "application/json"}
        )
    except urllib.error.HTTPError as err:
        if err.code == 330:
            redirect_host = err.headers.get("X-Apple-MMe-Host") or err.headers.get("x-apple-mme-host")
            if not redirect_host:
                raise ValueError("iCloud redirect missing partition host")
            host = redirect_host.strip()
            _, _, raw = _http_request(
                f"https://{host}/{token}/sharedstreams/webstream",
                method="POST",
                body=payload,
                headers={"Content-Type": "application/json"}
            )
        else:
            raise ValueError(f"iCloud Shared Album returned HTTP {err.code}. Ensure Public Website is enabled.")

    stream = json.loads(raw.decode("utf-8"))
    stream_name = stream.get("streamName") or "iCloud Photos"
    raw_photos = (stream.get("photos") or [])[:100]
    if not raw_photos:
        raise ValueError("iCloud Shared Album has no photos.")

    # Pick largest image derivative checksum per photo
    guids = []
    photo_meta = []
    for ph in raw_photos:
        guid = ph.get("photoGuid")
        derivs = ph.get("derivatives") or {}
        best = None
        best_size = -1
        for d in derivs.values():
            w = int(d.get("width") or 0)
            sz = int(d.get("fileSize") or 0)
            if w > best_size or (w == best_size and sz > best_size):
                best = d
                best_size = max(w, sz)
        if guid and best and best.get("checksum"):
            guids.append(guid)
            photo_meta.append({
                "checksum": best["checksum"],
                "caption": ph.get("caption") or stream_name
            })

    _, _, asset_raw = _http_request(
        f"https://{host}/{token}/sharedstreams/webasseturls",
        method="POST",
        body=json.dumps({"photoGuids": guids}),
        headers={"Content-Type": "application/json"}
    )
    asset_data = json.loads(asset_raw.decode("utf-8"))
    items = asset_data.get("items") or {}

    photos = []
    for meta in photo_meta:
        info = items.get(meta["checksum"])
        if not info:
            continue
        loc = info.get("url_location")
        path = info.get("url_path")
        if loc and path:
            photos.append({
                "url": f"https://{loc}{path}",
                "caption": meta["caption"],
                "provider": "icloud"
            })
    if not photos:
        raise ValueError("Could not resolve iCloud photo URLs.")
    return photos


def resolve_amazon_photos(url: str):
    parsed = urllib.parse.urlparse(url)
    host = parsed.netloc or "www.amazon.com"
    m = re.search(r"/photos/shared/([^/?#]+)", parsed.path)
    share_id = m.group(1) if m else (urllib.parse.parse_qs(parsed.query).get("shareId") or [""])[0]
    if not share_id:
        raise ValueError("Invalid Amazon Photos shared link (expected https://www.amazon.com/photos/shared/...)")

    photos = []
    try:
        share_api = f"https://{host}/drive/v1/shares/{urllib.parse.quote(share_id)}?resourceVersion=V2&ContentType=JSON&asset=ALL"
        _, _, share_raw = _http_request(share_api, headers={"Accept": "application/json"})
        share_data = json.loads(share_raw.decode("utf-8"))
        node_info = share_data.get("nodeInfo") or {}
        node_id = node_info.get("id")
        album_name = node_info.get("name") or "Amazon Photos"

        if node_info.get("kind") == "FILE" and node_info.get("tempLink"):
            photos.append({
                "url": node_info["tempLink"],
                "caption": album_name,
                "provider": "amazon"
            })
        elif node_id:
            children_api = (
                f"https://{host}/drive/v1/nodes/{urllib.parse.quote(node_id)}/children"
                f"?shareId={urllib.parse.quote(share_id)}&asset=ALL&tempLink=true"
                f"&limit=100&resourceVersion=V2&ContentType=JSON"
            )
            _, _, child_raw = _http_request(children_api, headers={"Accept": "application/json"})
            child_data = json.loads(child_raw.decode("utf-8"))
            for item in child_data.get("data") or []:
                link = item.get("tempLink")
                if not link:
                    continue
                is_img = bool((item.get("contentProperties") or {}).get("image")) or any(
                    (item.get("name") or "").lower().endswith(ext) for ext in PHOTO_EXTS
                )
                if is_img:
                    photos.append({
                        "url": f"{link}?viewBox=1600",
                        "caption": album_name,
                        "provider": "amazon"
                    })
    except Exception:
        # Fallback: inspect shared page HTML for preview/cdn image URLs
        _, _, html_raw = _http_request(url)
        html = html_raw.decode("utf-8", errors="ignore")
        for match in re.findall(r'https://content-[a-z0-9\-]+\.drive\.amazonaws\.com/cdproxy/templink/[A-Za-z0-9_\-\.]+', html):
            if match not in {p["url"] for p in photos}:
                photos.append({"url": match, "caption": "Amazon Photos", "provider": "amazon"})
        if not photos:
            og = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']', html)
            if og:
                photos.append({"url": og.group(1), "caption": "Amazon Photos", "provider": "amazon"})

    if not photos:
        raise ValueError("No public photos found in Amazon Photos link. Make sure the shared album link is public.")
    return photos


def resolve_cloud_album(url: str, provider_hint: str = "auto", force_refresh: bool = False):
    provider = detect_photo_provider(url, provider_hint)
    cache_key = (provider, url)
    now = time.time()
    if not force_refresh and cache_key in ALBUM_CACHE:
        expires_at, cached = ALBUM_CACHE[cache_key]
        if expires_at > now:
            return provider, cached

    if provider == "google":
        photos = resolve_google_photos(url)
    elif provider == "icloud":
        photos = resolve_icloud_photos(url)
    elif provider == "amazon":
        photos = resolve_amazon_photos(url)
    else:
        raise ValueError(f"Unsupported photo provider: {provider}")

    ALBUM_CACHE[cache_key] = (now + ALBUM_CACHE_TTL, photos)
    return provider, photos


class DockyHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        # Prevent stale cached JS/HTML across Synology SPK & Docker upgrades
        if not self.path.startswith("/photos/"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length > MAX_BODY_BYTES:
            raise ValueError("Payload exceeds 25MB limit")
        return self.rfile.read(length) if length > 0 else b""

    def handle_save_state(self):
        try:
            raw = self.read_body()
            parsed_json = json.loads(raw.decode("utf-8"))
            if not isinstance(parsed_json, dict):
                raise ValueError("State payload must be a JSON object")
            if not parsed_json.get("updatedAt"):
                parsed_json["updatedAt"] = int(time.time() * 1000)

            with STATE_LOCK:
                DATA_DIR.mkdir(parents=True, exist_ok=True)
                tmp = STATE_FILE.with_suffix(".json.tmp")
                tmp.write_text(json.dumps(parsed_json, indent=2), encoding="utf-8")
                tmp.replace(STATE_FILE)

            self.send_json(200, {
                "ok": True,
                "updatedAt": parsed_json["updatedAt"]
            })
        except PermissionError as exc:
            print(f"[DockyDroid] ERROR saving state to {STATE_FILE}: {exc}", flush=True)
            self.send_json(500, {"error": f"Permission denied writing {STATE_FILE}: {exc}"})
        except Exception as exc:
            print(f"[DockyDroid] ERROR saving state: {exc}", flush=True)
            self.send_json(400, {"error": str(exc)})

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            writable, write_err = check_data_writable()
            state_exists = STATE_FILE.exists()
            state_updated_at = 0
            if state_exists:
                try:
                    data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
                    state_updated_at = data.get("updatedAt", 0)
                except Exception:
                    pass
            self.send_json(200, {
                "service": "dockydroid-nas",
                "version": "1.0.5",
                "status": "ok",
                "dataDir": str(DATA_DIR),
                "photosDir": str(PHOTOS_DIR),
                "writable": writable,
                "writeError": write_err,
                "stateExists": state_exists,
                "stateUpdatedAt": state_updated_at
            })
            return

        if path == "/api/state":
            with STATE_LOCK:
                if STATE_FILE.exists():
                    try:
                        data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
                        self.send_json(200, data)
                        return
                    except Exception as exc:
                        print(f"[DockyDroid] ERROR reading {STATE_FILE}: {exc}", flush=True)
            self.send_json(200, {})
            return

        if path == "/api/ics-proxy":
            qs = urllib.parse.parse_qs(parsed.query)
            target_url = (qs.get("url") or [""])[0].strip()
            if target_url.lower().startswith("webcal://"):
                target_url = "https://" + target_url[9:]
            if not (target_url.startswith("http://") or target_url.startswith("https://")):
                self.send_json(400, {"error": "Invalid calendar URL scheme"})
                return
            try:
                req = urllib.request.Request(
                    target_url,
                    headers={"User-Agent": "DockyDroid-NAS/1.0.4 (+https://github.com/ashwanikoul/dockydroid)"}
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    raw = resp.read(5 * 1024 * 1024)
                self.send_response(200)
                self.send_header("Content-Type", "text/calendar; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(raw)
            except Exception as exc:
                self.send_json(502, {"error": f"Calendar fetch failed: {exc}"})
            return

        if path == "/api/photo-album":
            qs = urllib.parse.parse_qs(parsed.query)
            target_url = (qs.get("url") or [""])[0].strip()
            provider_hint = (qs.get("provider") or ["auto"])[0].strip()
            force = (qs.get("refresh") or ["0"])[0] == "1"
            if not (target_url.startswith("http://") or target_url.startswith("https://")):
                self.send_json(400, {"error": "Invalid album URL"})
                return
            try:
                provider, photos = resolve_cloud_album(target_url, provider_hint, force_refresh=force)
                self.send_json(200, {
                    "provider": provider,
                    "count": len(photos),
                    "photos": photos
                })
            except Exception as exc:
                self.send_json(502, {"error": str(exc)})
            return

        if path == "/api/photos":
            items = []
            if PHOTOS_DIR.exists():
                for f in sorted(PHOTOS_DIR.iterdir()):
                    if f.is_file() and f.suffix.lower() in PHOTO_EXTS:
                        items.append({
                            "name": f.stem.replace("_", " ").replace("-", " "),
                            "url": f"/photos/{urllib.parse.quote(f.name)}"
                        })
            self.send_json(200, items)
            return

        if path.startswith("/photos/"):
            filename = urllib.parse.unquote(path[len("/photos/"):])
            candidate = (PHOTOS_DIR / filename).resolve()
            if candidate.parent == PHOTOS_DIR and candidate.is_file() and candidate.suffix.lower() in PHOTO_EXTS:
                raw = candidate.read_bytes()
                ctype = mimetypes.guess_type(str(candidate))[0] or "application/octet-stream"
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(raw)))
                self.send_header("Cache-Control", "public, max-age=3600")
                self.end_headers()
                self.wfile.write(raw)
            else:
                self.send_json(404, {"error": "Photo not found"})
            return

        super().do_GET()

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/state":
            self.handle_save_state()
            return
        self.send_json(404, {"error": "Not found"})

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/state":
            self.handle_save_state()
            return
        if parsed.path == "/api/ha-proxy":
            try:
                body = json.loads(self.read_body().decode("utf-8"))
                ha_url = (body.get("haUrl") or "").rstrip("/")
                token = body.get("token") or ""
                ha_path = body.get("path") or ""
                payload = body.get("payload") or {}
                if not (ha_url.startswith("http://") or ha_url.startswith("https://")):
                    self.send_json(400, {"error": "Invalid Home Assistant URL"})
                    return
                req = urllib.request.Request(
                    f"{ha_url}{ha_path}",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={
                        "Authorization": f"Bearer {token}",
                        "Content-Type": "application/json"
                    },
                    method="POST"
                )
                with urllib.request.urlopen(req, timeout=10) as resp:
                    raw = resp.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as exc:
                self.send_json(502, {"error": f"Home Assistant proxy error: {exc}"})
            return
        self.send_json(404, {"error": "Not found"})

    def log_message(self, fmt, *args):
        print(f"[DockyDroid] {self.address_string()} - {fmt % args}", flush=True)


def main():
    writable, write_err = check_data_writable()
    server = ThreadingHTTPServer((HOST, PORT), DockyHandler)
    print(f"DockyDroid NAS server v1.0.4 listening on http://{HOST}:{PORT}", flush=True)
    print(f"  Web root : {WEB_DIR}", flush=True)
    print(f"  Data dir : {DATA_DIR} (writable={writable}{', err=' + write_err if write_err else ''})", flush=True)
    print(f"  Photos   : {PHOTOS_DIR}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down DockyDroid server...")
        server.server_close()


if __name__ == "__main__":
    main()
