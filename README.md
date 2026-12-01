# DockyDroid — Tablet Family Hub (Android & Linux Edition)

An open, self-hostable **Android tablet & PWA family dashboard** inspired by iPad's DockyHub — built with zero subscriptions, zero proprietary cloud lock-in, and native support for **Linux NAS hosting** OR **Google Account / Google Drive hosting**.

---

## Quick Downloads

| Platform | Package | Instructions |
| :--- | :--- | :--- |
| **Android Tablets (7.0+)** | [`dist/dockydroid-v1.0.4-release.apk`](dist/dockydroid-v1.0.4-release.apk) | [Android Install & Build Guide](android/ANDROID_BUILD_GUIDE.md) |
| **Synology NAS (DSM 7.0+)** | [`dist/dockydroid-1.0.4-noarch.spk`](dist/dockydroid-1.0.4-noarch.spk) | [Synology DSM & Container Manager Guide](synology/SYNOLOGY_GUIDE.md) |
| **Docker / Container Manager** | [`docker-compose.yml`](docker-compose.yml) | Fetches directly from GitHub (`docker compose up -d --build`) |
| **Google Account / Drive** | [`google-apps-script/Code.gs`](google-apps-script/Code.gs) + [`Index.html`](google-apps-script/Index.html) | See Deployment Option 2 below |
| **Standalone Single HTML** | [`dist/dockydroid-standalone.html`](dist/dockydroid-standalone.html) | Open in any browser or static host |

---

## Features

- **Universal Calendar Support (Any Calendar App!)**
  - Connect **Google Calendar**, **Outlook / Microsoft 365**, **Apple iCloud**, **Nextcloud / OwnCloud / Baïkal (CalDAV `.ics`)**, **Proton Calendar**, **Fastmail**, or upload local `.ics` files.
  - Built-in RFC 5545 `.ics` parser with recurring event (`RRULE`) support, Today & Upcoming Agenda + Month view, Next Event banner, and one-tap **Android Calendar App Launchers** (Google Calendar, Outlook, Samsung Calendar, Proton, Fossify, DAVx5).
- **Freeform Pen & Finger Writing Card (Whiteboard / Sketch Pad)**
  - Pressure-sensitive stylus support (**Samsung S Pen**, **Lenovo Precision Pen**, **USI styluses**) + smooth finger drawing via Pointer Events & quadratic Bézier curves.
  - **Palm Rejection (`Pen Only`) mode**, Highlighter, Eraser, 7 ink colors, Dot-Grid / Ruled / Blank / Chalkboard paper styles, Undo stack, PNG export, and Fullscreen drawing mode. Add as many independent ink cards as you want!
- **Live Weather**
  - Powered by **Open-Meteo** (100% free, no API key required) with current conditions, feels-like, wind, humidity, 5-day forecast, °F/°C toggle, city search, and tablet GPS detection.
- **Full Household Suite (DockyHub Parity)**
  - **Reminders & Tasks** (filtered by family profile)
  - **Chores Tracker** (progress bar, family member badges, one-tap daily reset)
  - **Grocery / Shopping List** (shared checklist + clear purchased)
  - **Weekly Meal Planner** (7-day tap-to-edit planner)
  - **Family Sticky Notes** (colorful shared notes)
  - **Countdown Cards** (days/hours/minutes to birthdays, trips, holidays)
  - **Kitchen Timer** (presets + Web Audio chime)
  - **Smart Home (Home Assistant)** (LAN REST integration + interactive Demo Mode)
  - **Photo Slideshow Frame** (uploads, image URLs, or automatic NAS `/photos` folder streaming)
  - **Daily Family Trivia** & **Front Camera Mirror** (privacy off-by-default + selfie snap)
- **Always-On Tablet Polish**
  - **Standby / Screensaver Mode** (idle timeout or tap clock) with clock, live weather, next event & photo backdrop.
  - **Screen Wake Lock API** button to keep docked Android tablets awake.
  - **Modular Drag-and-Drop Grid** with card resizing (`SM`, `MD`, `TALL`, `LG`, `WIDE`, `FULL`), family profile filter pills, and 5 themes (including **Midnight OLED** for AMOLED tablets).

---

## Deployment Option 1: Self-Host on a Linux NAS (Recommended)

Works on **Synology, TrueNAS, Unraid, Raspberry Pi, Proxmox LXC, Ubuntu/Debian, or any Docker host**.
Gives all tablets on your Wi-Fi automatic state sync (`data/state.json`), a **CORS-free `.ics` calendar proxy**, a **Home Assistant LAN proxy**, and automatic **`/photos` slideshow streaming**.

### With Docker Compose (Zero Clone — Fetches Directly from GitHub)
```bash
mkdir -p dockydroid/data dockydroid/photos && cd dockydroid
curl -fsSLO https://raw.githubusercontent.com/ashwanikoul/dockydroid/main/docker-compose.yml
docker compose up -d --build
```
Open `http://<YOUR-NAS-IP>:8088` on your Android tablet!

*(To update later, just run `docker compose build --no-cache && docker compose up -d`.)*

### Without Docker (Pure Python 3, Zero Dependencies)
```bash
python3 nas/server.py
```
For permanent Linux background service, copy `nas/dockydroid.service` to `/etc/systemd/system/` and run:
```bash
sudo systemctl enable --now dockydroid
```

---

## Deployment Option 2: Host Free on Your Google Account / Google Drive

Zero server or NAS needed! Your dashboard data & drawings save directly to **`DockyDroid/DockyDroid-State.json`** inside your **Google Drive**, and it natively reads your **Google Calendars** + fetches external `.ics` feeds without CORS errors.

1. Visit [script.google.com](https://script.google.com) → **New Project** (name it `DockyDroid`).
2. Paste [`google-apps-script/Code.gs`](google-apps-script/Code.gs) into `Code.gs`.
3. Click **+** next to Files → **HTML** → name it `Index` → paste [`google-apps-script/Index.html`](google-apps-script/Index.html).
4. Click **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Only myself` (or `Anyone with the link` if sharing with a wall-mounted family tablet).
5. Open the deployed Web App URL on your Android tablet!

*(If you edit files in `web/`, re-run `python3 scripts/build_singlefile.py` to regenerate `google-apps-script/Index.html` and `dist/dockydroid-standalone.html`.)*

---

## Android Tablet Setup Tips

1. Open your DockyDroid URL in **Chrome** (or Brave/Firefox) on your Android tablet.
2. Tap **Menu (⋮) → Install app / Add to Home screen** to run DockyDroid fullscreen as a standalone PWA with no browser address bar.
3. Tap the **Sun icon** in the top-right bar to engage **Wake Lock** so the screen stays awake while docked, or pair with Android **Screen Pinning** / **Fully Kiosk Browser** for a dedicated wall-mounted household display.
