# Running DockyDroid on Synology NAS (DSM 7)

You have **two easy ways** to run DockyDroid on your Synology NAS — pick whichever fits your model best!

---

## Option 1 (Simplest — Works on ALL Synology DSM 7 Models, No Docker Required!)
### Install the Native Synology `.spk` App

Because the `.spk` uses DSM 7's built-in Python 3 (`arch="noarch"`), it works on **every** Synology DSM 7 NAS (DS220+, DS920+, DS923+, DS423+, DS223j, DS1522+, Intel/AMD/ARM).

1. Open your Synology **DSM** web interface.
2. Open **Package Center** → click **Manual Install** (top right).
3. Click **Browse** and select [`dist/dockydroid-1.0.1-noarch.spk`](../dist/dockydroid-1.0.1-noarch.spk).
4. Click **Next** → **Agree** (unsigned third-party community package prompt) → **Done**.
5. Wait ~5 seconds for DSM to start the service!
6. Open **DSM Main Menu** (top-left grid icon) and click **DockyDroid Family Hub** — or open `http://<YOUR-SYNOLOGY-IP>:8088` directly from your Android tablet or the DockyDroid APK!

**Where your Synology stores DockyDroid files:**
- Dashboard state, events, notes & pen drawings: `/var/packages/dockydroid/var/data/state.json`
- Local photo slideshow folder: `/var/packages/dockydroid/var/photos/`
- Logs: `/var/packages/dockydroid/var/dockydroid.log`

---

## Option 2 (Docker / Synology Container Manager — Best for Mounting `/volume1/photo`)

If your Synology supports **Container Manager** (Plus/XS/Play series) and you want easy access to your existing `/volume1/photo` shared folder:

1. In **File Station**, create an empty folder `/volume1/docker/dockydroid` (no need to download or clone the repo!).
2. Open **Container Manager** → **Project** → **Create**.
3. Set **Project Name** to `dockydroid`, **Path** to `/volume1/docker/dockydroid`, choose **Create docker-compose.yml**, and paste [`synology/docker-compose.synology.yml`](docker-compose.synology.yml) (it fetches DockyDroid directly from GitHub and builds automatically!).
4. *(Optional)* Change `- ./photos:/app/photos:ro` to mount a Synology Photos folder, e.g.:
   `- /volume1/photo/FamilyFrame:/app/photos:ro`
5. Click **Next** → **Done**. Open `http://<YOUR-SYNOLOGY-IP>:8088`!

---

## Bonus: Enable HTTPS on Synology (Optional — Unlocks PWA Camera Mirror & Wake Lock in Chrome)

If you use the **DockyDroid Android APK**, Wake Lock and HTTP LAN access already work out of the box without HTTPS!
If you open DockyDroid in **Android Chrome** instead and want HTTPS:

1. In DSM, go to **Control Panel → Login Portal → Advanced → Reverse Proxy → Create**.
2. Set:
   - **Source:** HTTPS, Hostname `hub.yourname.synology.me` (or local domain), Port `443`
   - **Destination:** HTTP, Hostname `localhost`, Port `8088`
3. Assign your free Synology DDNS Let's Encrypt certificate under **Control Panel → Security → Certificate**.
