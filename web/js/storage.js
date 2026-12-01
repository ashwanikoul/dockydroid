// ============================================================================
// DockyDroid — Storage & Sync Engine (v1.0.1)
// Supports:
//   1. Self-Hosted Linux / Synology NAS Server (GET/POST/PUT /api/state)
//   2. Google Account / Google Apps Script Web App (google.script.run + Drive)
//   3. Client-Side Google Drive Sync (OAuth2 GIS -> Drive appDataFolder)
//   4. Offline-First LocalStorage + JSON Export/Import
// ============================================================================

import { createDefaultState } from './state.js';

const LOCAL_KEY = 'dockydroid_state_v1';
const DIRTY_KEY = 'dockydroid_dirty_v1';
const GDRIVE_FILE_NAME = 'dockydroid-state.json';

export class StorageEngine {
  constructor(onStatusChange) {
    this.onStatusChange = onStatusChange || (() => {});
    this.mode = 'local'; // 'nas' | 'gas' | 'gdrive' | 'local'
    this.saveTimer = null;
    this.pendingState = null;
    this.pushInFlight = false;
    this.gdriveToken = null;
    this.gdriveFileId = null;
    this.healthInfo = null;
    this.lastError = '';
  }

  isGasEnvironment() {
    return typeof window !== 'undefined' && !!(window.google && window.google.script && window.google.script.run);
  }

  getNasBase(state) {
    const custom = state?.settings?.nasUrl?.trim();
    if (custom) return custom.replace(/\/+$/, '');
    return '';
  }

  isDirty() {
    try {
      return localStorage.getItem(DIRTY_KEY) === '1';
    } catch {
      return false;
    }
  }

  setDirty(flag) {
    try {
      if (flag) localStorage.setItem(DIRTY_KEY, '1');
      else localStorage.removeItem(DIRTY_KEY);
    } catch {
      // Ignore storage restrictions
    }
  }

  async detectBackend(localState) {
    const preferred = localState?.settings?.storageMode || 'auto';

    if (preferred === 'gas' || (preferred === 'auto' && this.isGasEnvironment())) {
      if (this.isGasEnvironment()) {
        this.mode = 'gas';
        this.onStatusChange('gas', 'ok', 'Google Drive');
        return 'gas';
      }
    }

    if (preferred === 'nas' || preferred === 'auto') {
      const base = this.getNasBase(localState);
      if (window.location.protocol.startsWith('http')) {
        try {
          const res = await fetch(`${base}/api/health?t=${Date.now()}`, { method: 'GET', cache: 'no-store' });
          if (res.ok) {
            const info = await res.json();
            if (info && info.service === 'dockydroid-nas') {
              this.healthInfo = info;
              this.mode = 'nas';
              if (info.writable === false) {
                this.lastError = info.writeError || 'NAS data directory is not writable';
                this.onStatusChange('nas', 'error', 'NAS Read-Only');
              } else {
                this.lastError = '';
                this.onStatusChange('nas', 'ok', 'NAS Synced');
              }
              return 'nas';
            }
          }
        } catch {
          // Not running on NAS backend; continue fallback
        }
      }
    }

    if (preferred === 'gdrive' && localState?.settings?.gdriveClientId) {
      this.mode = 'gdrive';
      this.onStatusChange('gdrive', 'ok', 'Google Drive');
      return 'gdrive';
    }

    this.mode = 'local';
    this.onStatusChange('local', 'ok', 'Local');
    return 'local';
  }

  loadLocal() {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return { state: createDefaultState(), hasLocal: false };
      const parsed = JSON.parse(raw);
      return { state: this.mergeWithDefaults(parsed), hasLocal: true };
    } catch {
      return { state: createDefaultState(), hasLocal: false };
    }
  }

  mergeWithDefaults(parsed) {
    const def = createDefaultState();
    const merged = {
      ...def,
      ...parsed,
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
        weather: { ...def.settings.weather, ...(parsed.settings?.weather || {}) },
        homeAssistant: { ...def.settings.homeAssistant, ...(parsed.settings?.homeAssistant || {}) }
      }
    };

    // One-time v1 -> v2 migration: remove untouched starter dummy profiles (Alex/Sam/Kids)
    // and rename default "Everyone" -> "Family" while preserving any user-added members.
    if ((parsed.version || 1) < 2 && Array.isArray(merged.profiles)) {
      const dummyIds = new Set();
      merged.profiles = merged.profiles
        .filter((p) => {
          const isDummy =
            (p.id === 'p1' && p.name === 'Alex') ||
            (p.id === 'p2' && p.name === 'Sam') ||
            (p.id === 'p3' && p.name === 'Kids');
          if (isDummy) dummyIds.add(p.id);
          return !isDummy;
        })
        .map((p) => (p.id === 'all' && p.name === 'Everyone' ? { ...p, name: 'Family' } : p));
      if (!merged.profiles.length) merged.profiles = def.profiles;
      if (dummyIds.has(merged.activeProfileId)) merged.activeProfileId = 'all';
      merged.version = 2;
    }

    if (!Array.isArray(merged.photoAlbums)) merged.photoAlbums = [];
    return merged;
  }

  async load() {
    const { state: local, hasLocal } = this.loadLocal();
    const detected = await this.detectBackend(local);

    if (detected === 'nas') {
      try {
        this.onStatusChange('nas', 'syncing', 'Syncing NAS…');
        const base = this.getNasBase(local);
        const res = await fetch(`${base}/api/state?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const remote = await res.json();
          const hasRemote = !!(remote && Array.isArray(remote.cards));

          if (hasRemote) {
            const remoteTs = Number(remote.updatedAt || 0);
            const localTs = hasLocal ? Number(local.updatedAt || 0) : 0;

            // Server is authoritative unless this device has newer unsynced offline edits
            if (this.isDirty() && localTs > remoteTs) {
              this.onStatusChange('nas', 'syncing', 'Pushing offline edits…');
              await this.pushRemote(local);
              return local;
            }

            const merged = this.mergeWithDefaults(remote);
            try {
              localStorage.setItem(LOCAL_KEY, JSON.stringify(merged));
            } catch {}
            this.setDirty(false);
            this.onStatusChange('nas', 'ok', 'NAS Synced');
            return merged;
          } else if (this.isDirty() && hasLocal && (local.updatedAt || 0) > 0) {
            // Brand-new NAS with no state.json yet, but browser has local edits -> push them up
            await this.pushRemote(local);
            return local;
          }
        }
        this.onStatusChange('nas', 'ok', 'NAS Synced');
      } catch (err) {
        this.lastError = err?.message || 'Could not reach NAS';
        this.onStatusChange('nas', 'error', 'NAS Offline');
      }
    } else if (detected === 'gas') {
      try {
        this.onStatusChange('gas', 'syncing', 'Loading Drive…');
        const remote = await this.gasCall('loadState');
        if (remote && Array.isArray(remote.cards)) {
          const merged = this.mergeWithDefaults(remote);
          try {
            localStorage.setItem(LOCAL_KEY, JSON.stringify(merged));
          } catch {}
          this.setDirty(false);
          this.onStatusChange('gas', 'ok', 'Google Drive');
          return merged;
        }
        this.onStatusChange('gas', 'ok', 'Google Drive');
      } catch (err) {
        this.lastError = err?.message || 'Drive load failed';
        this.onStatusChange('gas', 'error', 'Drive Error');
      }
    }

    return local;
  }

  async pullRemoteIfNewer(currentState) {
    if (this.mode !== 'nas' || this.pushInFlight || this.pendingState) return null;
    try {
      const base = this.getNasBase(currentState);
      const res = await fetch(`${base}/api/state?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      const remote = await res.json();
      if (!remote || !Array.isArray(remote.cards)) return null;
      const remoteTs = Number(remote.updatedAt || 0);
      const curTs = Number(currentState?.updatedAt || 0);
      if (remoteTs > curTs) {
        const merged = this.mergeWithDefaults(remote);
        try {
          localStorage.setItem(LOCAL_KEY, JSON.stringify(merged));
        } catch {}
        this.setDirty(false);
        this.onStatusChange('nas', 'ok', 'NAS Synced');
        return merged;
      }
    } catch {
      // Silent background poll failure
    }
    return null;
  }

  save(state) {
    state.updatedAt = Date.now();
    this.setDirty(true);
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('LocalStorage quota warning:', err);
    }

    this.pendingState = state;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 180);
  }

  async flush(useKeepalive = false) {
    clearTimeout(this.saveTimer);
    if (!this.pendingState) return;
    const stateToSave = this.pendingState;
    this.pendingState = null;
    await this.pushRemote(stateToSave, useKeepalive);
  }

  async pushRemote(state, useKeepalive = false) {
    this.pushInFlight = true;
    try {
      if (this.mode === 'nas') {
        try {
          this.onStatusChange('nas', 'syncing', 'Saving NAS…');
          const base = this.getNasBase(state);
          const payload = JSON.stringify(state);
          // Use POST /api/state (supported alongside PUT; avoids proxy PUT blocks)
          const res = await fetch(`${base}/api/state`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            keepalive: useKeepalive && payload.length < 60000
          });
          if (!res.ok) {
            const errBody = await res.text().catch(() => '');
            throw new Error(`HTTP ${res.status}: ${errBody}`);
          }
          const respJson = await res.json().catch(() => ({}));
          if (respJson.updatedAt && !state.updatedAt) {
            state.updatedAt = respJson.updatedAt;
          }
          this.setDirty(false);
          this.lastError = '';
          this.onStatusChange('nas', 'ok', 'NAS Synced');
        } catch (err) {
          this.lastError = err?.message || 'NAS save failed';
          this.onStatusChange('nas', 'error', 'NAS Save Error');
          console.error('NAS save failed:', err);
        }
      } else if (this.mode === 'gas') {
        try {
          this.onStatusChange('gas', 'syncing', 'Saving Drive…');
          await this.gasCall('saveState', JSON.stringify(state));
          this.setDirty(false);
          this.lastError = '';
          this.onStatusChange('gas', 'ok', 'Google Drive');
        } catch (err) {
          this.lastError = err?.message || 'Drive save failed';
          this.onStatusChange('gas', 'error', 'Drive Error');
        }
      } else if (this.mode === 'gdrive' && this.gdriveToken) {
        try {
          this.onStatusChange('gdrive', 'syncing', 'Saving Drive…');
          await this.saveToGoogleDriveApi(state);
          this.setDirty(false);
          this.lastError = '';
          this.onStatusChange('gdrive', 'ok', 'Drive Synced');
        } catch (err) {
          this.lastError = err?.message || 'Drive auth expired';
          this.onStatusChange('gdrive', 'error', 'Drive Auth');
        }
      }
    } finally {
      this.pushInFlight = false;
      // If another save queued while this request was in flight, flush it immediately
      if (this.pendingState) {
        this.flush();
      }
    }
  }

  gasCall(fnName, ...args) {
    return new Promise((resolve, reject) => {
      if (!this.isGasEnvironment()) return reject(new Error('Not in Google Apps Script'));
      window.google.script.run
        .withSuccessHandler(resolve)
        .withFailureHandler(reject)[fnName](...args);
    });
  }

  // ---- Direct Google Drive REST v3 Sync via Google Identity Services ----
  async connectGoogleDriveOAuth(clientId) {
    if (!clientId) throw new Error('Enter a Google OAuth 2.0 Client ID first.');
    if (!window.google?.accounts?.oauth2) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Could not load Google Identity Services'));
        document.head.appendChild(s);
      });
    }

    return new Promise((resolve, reject) => {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/calendar.readonly',
        callback: async (resp) => {
          if (resp.error) return reject(new Error(resp.error));
          this.gdriveToken = resp.access_token;
          this.mode = 'gdrive';
          this.onStatusChange('gdrive', 'ok', 'Drive Synced');
          resolve(resp.access_token);
        }
      });
      tokenClient.requestAccessToken({ prompt: 'consent' });
    });
  }

  async findGoogleDriveFile() {
    const q = encodeURIComponent(`name='${GDRIVE_FILE_NAME}' and trashed=false`);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`, {
      headers: { Authorization: `Bearer ${this.gdriveToken}` }
    });
    if (!res.ok) throw new Error('Drive list failed');
    const data = await res.json();
    return data.files?.[0]?.id || null;
  }

  async loadFromGoogleDriveApi() {
    if (!this.gdriveToken) return null;
    const fileId = await this.findGoogleDriveFile();
    if (!fileId) return null;
    this.gdriveFileId = fileId;
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${this.gdriveToken}` }
    });
    if (!res.ok) throw new Error('Drive download failed');
    return await res.json();
  }

  async saveToGoogleDriveApi(state) {
    if (!this.gdriveToken) return;
    if (!this.gdriveFileId) {
      this.gdriveFileId = await this.findGoogleDriveFile();
    }
    const body = JSON.stringify(state);

    if (this.gdriveFileId) {
      await fetch(`https://www.googleapis.com/upload/drive/v3/files/${this.gdriveFileId}?uploadType=media`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${this.gdriveToken}`,
          'Content-Type': 'application/json'
        },
        body
      });
    } else {
      const boundary = 'dockydroid_boundary_735323031399963166993862150';
      const metadata = JSON.stringify({ name: GDRIVE_FILE_NAME, parents: ['appDataFolder'] });
      const multipart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
      const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.gdriveToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: multipart
      });
      const created = await res.json();
      this.gdriveFileId = created.id;
    }
  }
}
