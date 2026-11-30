#!/usr/bin/env python3
"""
Pure-Python PNG icon generator for DockyDroid (Synology SPK + Android mipmaps).
Zero external dependencies (uses zlib + struct only).
"""

import struct
import zlib
from pathlib import Path


def _chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def _in_rrect(x, y, rx, ry, rw, rh, rad):
    if x < rx or x > rx + rw or y < ry or y > ry + rh:
        return False
    cx = min(max(x, rx + rad), rx + rw - rad)
    cy = min(max(y, ry + rad), ry + rh - rad)
    dx = x - cx
    dy = y - cy
    return (dx * dx + dy * dy) <= rad * rad


def render_icon_png(size: int) -> bytes:
    """Render DockyDroid modular dashboard icon at size x size RGBA PNG."""
    raw = bytearray()
    inv = 1.0 / max(1, size - 1)

    for py in range(size):
        raw.append(0)  # PNG filter type 0 (None)
        ny = py * inv
        for px in range(size):
            nx = px * inv

            # Outer rounded square mask
            if not _in_rrect(nx, ny, 0.04, 0.04, 0.92, 0.92, 0.21):
                raw.extend((0, 0, 0, 0))
                continue

            # Rich blue gradient background (#3b82f6 -> #1d4ed8)
            t = 0.5 * (nx + ny)
            r = int(59 + (29 - 59) * t)
            g = int(130 + (78 - 130) * t)
            b = int(246 + (216 - 246) * t)
            a = 255

            # Top-left Weather card (white)
            if _in_rrect(nx, ny, 0.13, 0.15, 0.34, 0.33, 0.06):
                r, g, b = 255, 255, 255
                # Sun circle inside weather card
                dx, dy = nx - 0.30, ny - 0.29
                if dx * dx + dy * dy <= 0.075 * 0.075:
                    r, g, b = 245, 158, 11

            # Top-right Sticky Note card (warm yellow)
            elif _in_rrect(nx, ny, 0.53, 0.15, 0.34, 0.21, 0.055):
                r, g, b = 254, 243, 199

            # Bottom-left Sketch / Pen card (mint green)
            elif _in_rrect(nx, ny, 0.13, 0.54, 0.34, 0.31, 0.06):
                r, g, b = 220, 252, 231
                # Stylized ink wave stroke
                wave_y = 0.70 + 0.045 * ((nx - 0.30) * 16.0) ** 2 - 0.04
                if 0.19 <= nx <= 0.41 and abs(ny - (0.71 - 0.05 * (1.0 - abs(nx - 0.30) * 9.0))) < 0.022:
                    r, g, b = 21, 128, 61

            # Bottom-right Calendar card (white + accent bars)
            elif _in_rrect(nx, ny, 0.53, 0.42, 0.34, 0.43, 0.06):
                r, g, b = 255, 255, 255
                if _in_rrect(nx, ny, 0.59, 0.50, 0.22, 0.045, 0.02):
                    r, g, b = 37, 99, 235
                elif _in_rrect(nx, ny, 0.59, 0.59, 0.17, 0.036, 0.015):
                    r, g, b = 148, 163, 184
                elif _in_rrect(nx, ny, 0.59, 0.67, 0.20, 0.036, 0.015):
                    r, g, b = 148, 163, 184
                elif _in_rrect(nx, ny, 0.59, 0.75, 0.14, 0.036, 0.015):
                    r, g, b = 203, 213, 225

            raw.extend((r, g, b, a))

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", idat)
        + _chunk(b"IEND", b"")
    )


def generate_all(root: Path):
    android_res = root / "android" / "app" / "src" / "main" / "res"
    densities = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    for folder, sz in densities.items():
        out = android_res / folder / "ic_launcher.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(render_icon_png(sz))
        print(f"Generated {out} ({sz}x{sz})")

    syno_icons = root / "synology" / "icons"
    syno_icons.mkdir(parents=True, exist_ok=True)
    for sz in (72, 256):
        out = syno_icons / f"icon_{sz}.png"
        out.write_bytes(render_icon_png(sz))
        print(f"Generated {out} ({sz}x{sz})")


if __name__ == "__main__":
    generate_all(Path(__file__).resolve().parent.parent)
