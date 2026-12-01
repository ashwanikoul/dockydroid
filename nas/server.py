#!/usr/bin/env python3
"""
DockyDroid — Lightweight Linux / Synology NAS Self-Hosted Backend (v1.0.1)
Zero external Python dependencies (stdlib only).

Features:
  - Serves the DockyDroid PWA from ./web
  - Multi-tablet household sync via GET / POST / PUT /api/state -> data/state.json
  - Live storage health diagnostics via GET /api/health
  - CORS-free ICS/WebCal/CalDAV proxy via GET /api/ics-proxy?url=...
  - Local Home Assistant REST proxy via POST /api/ha-proxy
  - Local NAS photo slideshow streaming via GET /api/photos & /photos/<file>
"""

import json
import mimetypes
import os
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
                "version": "1.0.3",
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
                    headers={"User-Agent": "DockyDroid-NAS/1.0.1 (+https://github.com/ashwanikoul/dockydroid)"}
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
    print(f"DockyDroid NAS server v1.0.1 listening on http://{HOST}:{PORT}", flush=True)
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
