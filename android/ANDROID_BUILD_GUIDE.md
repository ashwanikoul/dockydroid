# DockyDroid Android Tablet APK — Install & Distribution Guide

## Ready-to-Install Signed APK
- **File:** [`dist/dockydroid-v1.0.5-release.apk`](../dist/dockydroid-v1.0.5-release.apk)
- **Package ID:** `com.dockydroid.hub`
- **Supported Android Tablets:** Android 7.0+ (API 24–35), Landscape & Portrait, ARM64 / ARMv7 / x86_64 (`noarch` pure Dalvik/ART bytecode — works on Samsung Galaxy Tab, Lenovo Tab, Pixel Tablet, Amazon Fire Tablets, Boox, and Android x86!).

### What's Built Inside the APK
1. **Works Immediately Offline** — Embeds the full DockyDroid dashboard right inside the APK so anyone who installs it can start using it immediately.
2. **One-Tap Synology NAS or Google Apps Script Mode** — Open **Settings → NAS & Google Drive → Switch APK Server URL** (or press the Android Back button) to connect the APK to your Synology NAS (`http://<NAS-IP>:8088`) or your Google Apps Script URL!
3. **Tablet Hardware Integration:**
   - Native `FLAG_KEEP_SCREEN_ON` (toggleable from the top-bar Sun button) so docked tablets never sleep.
   - Immersive fullscreen kiosk mode (swipe from edge to reveal Android navigation bars).
   - Native file picker for uploading photos, `.ics` calendars, and JSON backups.
   - Native front-camera mirror & GPS weather permission handling.
   - Native Android `intent://` launches for Google Calendar, Outlook, Samsung Calendar, Proton Calendar, and Fossify Calendar.

---

## Publishing & Distribution

### Direct Distribution (GitHub Releases, F-Droid, Website, Sideload / ADB)
You can distribute [`dist/dockydroid-v1.0.5-release.apk`](../dist/dockydroid-v1.0.5-release.apk) directly:
- **Install via USB (ADB):**
  ```bash
  adb install -r dist/dockydroid-v1.0.5-release.apk
  ```
- **Install on Tablet:** Copy the `.apk` to Google Drive or your NAS, tap it on the tablet, and allow "Install unknown apps" once.

### Publishing to Google Play Store (Important Keystore Note!)
For public Play Store releases, generate your own **private** production keystore (keep it backed up and never commit it to public Git!) and re-run the builder:
```bash
keytool -genkeypair -v -keystore ~/my-private-release.jks -alias dockydroid \
  -keyalg RSA -keysize 2048 -validity 10000

DOCKY_KEYSTORE=~/my-private-release.jks \
DOCKY_KEY_ALIAS=dockydroid \
DOCKY_KEY_PASS="your-strong-password" \
bash android/build_apk.sh
```
*(You can also open the [`android/`](.) folder in **Android Studio** using the included `build.gradle` files to export a Play Store `.aab` Android App Bundle.)*
