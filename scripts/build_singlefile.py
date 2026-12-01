#!/usr/bin/env python3
"""
Builds a single self-contained HTML bundle from web/ for:
  1. google-apps-script/Index.html (paste directly into Google Apps Script)
  2. dist/dockydroid-standalone.html (open directly or host on Google Drive / static host)

Zero Node/npm required — pure Python 3 stdlib.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"

JS_ORDER = [
    "js/state.js",
    "js/storage.js",
    "js/ics.js",
    "js/weather.js",
    "js/widgets/calendar.js",
    "js/widgets/weather.js",
    "js/widgets/whiteboard.js",
    "js/widgets/household.js",
    "js/widgets/utilities.js",
    "js/widgets/index.js",
    "js/app.js",
]


def strip_esm(source: str, filename: str) -> str:
    # Remove single-line and multi-line ES import statements
    cleaned = re.sub(r"^\s*import\s+[\s\S]*?from\s+['\"][^'\"]+['\"];?\s*$", "", source, flags=re.MULTILINE)
    # Strip `export ` prefix from declarations
    cleaned = re.sub(r"^\s*export\s+(?=(async\s+)?(function|class|const|let|var)\b)", "", cleaned, flags=re.MULTILINE)
    # Scope helper `escapeHtml` safely by removing duplicate top-level helpers after the first
    return f"// ---- {filename} ----\n{cleaned.strip()}\n"


def build():
    html = (WEB / "index.html").read_text(encoding="utf-8")
    css = (WEB / "css" / "styles.css").read_text(encoding="utf-8")

    js_parts = [
        "(function() {",
        "function escapeHtml(str = '') {",
        "  return String(str).replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));",
        "}",
    ]
    for rel in JS_ORDER:
        src = (WEB / rel).read_text(encoding="utf-8")
        # Remove local escapeHtml definitions so there are no duplicate declarations in IIFE scope
        src = re.sub(r"\nfunction escapeHtml\(str = ''\) \{[\s\S]*?\n\}\s*", "\n", src)
        js_parts.append(strip_esm(src, rel))
    js_parts.append("})();")

    bundled_js = "\n".join(js_parts)

    # Inline CSS and JS into HTML (handles optional ?v=... cache-busting query strings)
    out = re.sub(
        r'<link\s+rel="stylesheet"\s+href="\./css/styles\.css[^"]*"\s*/>',
        lambda _: f"<style>\n{css}\n</style>",
        html,
    )
    out = out.replace('<link rel="manifest" href="./manifest.webmanifest" />', "")
    out = out.replace('<link rel="icon" type="image/svg+xml" href="./icons/icon.svg" />', "")
    out = re.sub(
        r'<script\s+type="module"\s+src="\./js/app\.js[^"]*"></script>',
        lambda _: f"<script>\n{bundled_js}\n</script>",
        out,
    )

    gas_out = ROOT / "google-apps-script" / "Index.html"
    dist_out = ROOT / "dist" / "dockydroid-standalone.html"
    dist_out.parent.mkdir(parents=True, exist_ok=True)

    gas_out.write_text(out, encoding="utf-8")
    dist_out.write_text(out, encoding="utf-8")
    print(f"Built {gas_out} ({len(out):,} bytes)")
    print(f"Built {dist_out} ({len(out):,} bytes)")


if __name__ == "__main__":
    build()
