#!/usr/bin/env python3
"""
DockyDroid — Synology DSM 7 Native Package (.spk) Builder
Produces dist/dockydroid-1.0.0-noarch.spk installable via DSM Package Center -> Manual Install.

Works on ALL Synology DSM 7.0+ NAS models (x86_64 Intel/AMD & ARM64/ARMv7) using
DSM 7's built-in /usr/bin/python3 with zero third-party dependencies.
"""

import io
import json
import tarfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "web"
NAS_SERVER = ROOT / "nas" / "server.py"
SYNO_ICONS = ROOT / "synology" / "icons"
DIST_DIR = ROOT / "dist"

PKG_NAME = "dockydroid"
PKG_VERSION = "1.0.5-0006"
PKG_PORT = 8088


def _add_bytes(tf: tarfile.TarFile, arcname: str, data: bytes, mode: int = 0o644):
    ti = tarfile.TarInfo(name=arcname)
    ti.size = len(data)
    ti.mode = mode
    ti.mtime = int(time.time())
    ti.uid = 0
    ti.gid = 0
    ti.uname = "root"
    ti.gname = "root"
    tf.addfile(ti, io.BytesIO(data))


def build_package_tgz() -> tuple[bytes, int]:
    """Build inner package.tgz extracted into /var/packages/dockydroid/target/."""
    buf = io.BytesIO()
    total_size = 0

    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        # 1. Web PWA files
        for path in sorted(WEB_DIR.rglob("*")):
            if path.is_file():
                rel = path.relative_to(ROOT).as_posix()
                data = path.read_bytes()
                total_size += len(data)
                _add_bytes(tf, rel, data, mode=0o644)

        # 2. Python NAS server
        srv_bytes = NAS_SERVER.read_bytes()
        total_size += len(srv_bytes)
        _add_bytes(tf, "nas/server.py", srv_bytes, mode=0o755)

        # 3. DSM Main Menu UI Config (gives a clickable app icon in DSM!)
        ui_config = {
            ".url": {
                "SYNO.SDS.DockyDroid": {
                    "type": "url",
                    "allUsers": True,
                    "title": "DockyDroid Family Hub",
                    "desc": "Always-on tablet family dashboard (calendars, weather, pen pad, chores, smart home)",
                    "icon": "images/icon_{0}.png",
                    "protocol": "http",
                    "port": str(PKG_PORT),
                    "url": "/",
                    "allowMultiInstance": True,
                }
            }
        }
        ui_bytes = json.dumps(ui_config, indent=2).encode("utf-8")
        total_size += len(ui_bytes)
        _add_bytes(tf, "ui/config", ui_bytes, mode=0o644)

        for sz in (72, 256):
            icon_bytes = (SYNO_ICONS / f"icon_{sz}.png").read_bytes()
            total_size += len(icon_bytes)
            _add_bytes(tf, f"ui/images/icon_{sz}.png", icon_bytes, mode=0o644)

        # 4. DSM Port Config definition (for DSM Control Panel -> Security -> Firewall)
        port_sc = (
            "[dockydroid]\n"
            'title="DockyDroid Family Hub"\n'
            'desc="DockyDroid Web Dashboard & Sync Server"\n'
            f'port_forward="yes"\n'
            f'dst.ports="{PKG_PORT}/tcp"\n'
        ).encode("utf-8")
        total_size += len(port_sc)
        _add_bytes(tf, "conf/dockydroid.sc", port_sc, mode=0o644)

    return buf.getvalue(), max(1, (total_size + 1023) // 1024)


def build_spk():
    # Ensure icons exist
    if not (SYNO_ICONS / "icon_256.png").exists():
        import sys
        sys.path.insert(0, str(ROOT / "scripts"))
        import generate_icons
        generate_icons.generate_all(ROOT)

    DIST_DIR.mkdir(parents=True, exist_ok=True)
    pkg_tgz, extract_kb = build_package_tgz()

    info_text = "\n".join([
        f'package="{PKG_NAME}"',
        f'version="{PKG_VERSION}"',
        'os_min_ver="7.0-40000"',
        'arch="noarch"',
        'displayname="DockyDroid Family Hub"',
        'description="Always-on modular family dashboard for Android tablets and browsers. Includes multi-calendar sync (Google, Outlook, iCloud, Nextcloud, .ics), Open-Meteo weather, freeform pen & finger whiteboard, chores, meals, groceries, Home Assistant, and NAS photo slideshow."',
        'maintainer="DockyDroid"',
        'distributor="DockyDroid Open Source"',
        'dsmuidir="ui"',
        'dsmappname="SYNO.SDS.DockyDroid"',
        f'adminport="{PKG_PORT}"',
        'adminprotocol="http"',
        'adminurl="/"',
        'support_center="no"',
        'startable="yes"',
        f'extractsize="{extract_kb}"',
        "",
    ]).encode("utf-8")

    privilege_json = json.dumps({
        "defaults": {
            "run-as": "package"
        }
    }, indent=2).encode("utf-8")

    resource_json = json.dumps({
        "port-config": {
            "protocol-file": "conf/dockydroid.sc"
        }
    }, indent=2).encode("utf-8")

    start_stop_status = f"""#!/bin/sh
# DockyDroid DSM 7 Service Controller

PKG_DIR="/var/packages/{PKG_NAME}/target"
VAR_DIR="${{SYNOPKG_PKGVAR:-/var/packages/{PKG_NAME}/var}}"
PID_FILE="${{VAR_DIR}}/dockydroid.pid"
LOG_FILE="${{VAR_DIR}}/dockydroid.log"
DATA_DIR="${{VAR_DIR}}/data"
PHOTOS_DIR="${{VAR_DIR}}/photos"

mkdir -p "${{DATA_DIR}}" "${{PHOTOS_DIR}}"

# Auto-detect python3 binary on DSM 7
PYTHON_BIN="$(command -v python3 || echo /usr/bin/python3)"

is_running() {{
    if [ -f "${{PID_FILE}}" ]; then
        PID="$(cat "${{PID_FILE}}" 2>/dev/null)"
        if [ -n "${{PID}}" ] && kill -0 "${{PID}}" 2>/dev/null; then
            return 0
        fi
    fi
    return 1
}}

case "$1" in
    start)
        if is_running; then
            echo "DockyDroid is already running."
            exit 0
        fi
        export DOCKY_HOST="0.0.0.0"
        export DOCKY_PORT="{PKG_PORT}"
        export DOCKY_WEB_DIR="${{PKG_DIR}}/web"
        export DOCKY_DATA_DIR="${{DATA_DIR}}"
        export DOCKY_PHOTOS_DIR="${{PHOTOS_DIR}}"
        nohup "${{PYTHON_BIN}}" "${{PKG_DIR}}/nas/server.py" >> "${{LOG_FILE}}" 2>&1 &
        echo $! > "${{PID_FILE}}"
        sleep 1
        if is_running; then
            exit 0
        fi
        echo "Failed to start DockyDroid. Check ${{LOG_FILE}}."
        exit 1
        ;;
    stop)
        if is_running; then
            PID="$(cat "${{PID_FILE}}")"
            kill "${{PID}}" 2>/dev/null
            sleep 1
            if kill -0 "${{PID}}" 2>/dev/null; then
                kill -9 "${{PID}}" 2>/dev/null
            fi
        fi
        rm -f "${{PID_FILE}}"
        exit 0
        ;;
    status)
        if is_running; then
            exit 0
        fi
        exit 3
        ;;
    log)
        echo "${{LOG_FILE}}"
        exit 0
        ;;
    *)
        exit 1
        ;;
esac
""".encode("utf-8")

    noop_script = b"#!/bin/sh\nexit 0\n"
    postinst_script = f"""#!/bin/sh
VAR_DIR="${{SYNOPKG_PKGVAR:-/var/packages/{PKG_NAME}/var}}"
mkdir -p "${{VAR_DIR}}/data" "${{VAR_DIR}}/photos"
exit 0
""".encode("utf-8")

    spk_path = DIST_DIR / f"{PKG_NAME}-{PKG_VERSION.split('-')[0]}-noarch.spk"
    with tarfile.open(spk_path, mode="w") as spk:
        _add_bytes(spk, "INFO", info_text, mode=0o644)
        _add_bytes(spk, "PACKAGE_ICON.PNG", (SYNO_ICONS / "icon_72.png").read_bytes(), mode=0o644)
        _add_bytes(spk, "PACKAGE_ICON_256.PNG", (SYNO_ICONS / "icon_256.png").read_bytes(), mode=0o644)
        _add_bytes(spk, "package.tgz", pkg_tgz, mode=0o644)
        _add_bytes(spk, "conf/privilege", privilege_json, mode=0o644)
        _add_bytes(spk, "conf/resource", resource_json, mode=0o644)
        _add_bytes(spk, "scripts/start-stop-status", start_stop_status, mode=0o755)
        _add_bytes(spk, "scripts/preinst", noop_script, mode=0o755)
        _add_bytes(spk, "scripts/postinst", postinst_script, mode=0o755)
        _add_bytes(spk, "scripts/preuninst", noop_script, mode=0o755)
        _add_bytes(spk, "scripts/postuninst", noop_script, mode=0o755)
        _add_bytes(spk, "scripts/preupgrade", noop_script, mode=0o755)
        _add_bytes(spk, "scripts/postupgrade", noop_script, mode=0o755)

    print(f"Built Synology DSM 7 package: {spk_path} ({spk_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    build_spk()
