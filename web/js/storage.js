// ============================================================================
// DockyDroid — Storage & Sync Engine
// Supports:
//   1. Self-Hosted Linux NAS Server (/api/state)
//   2. Google Account / Google Apps Script Web App (google.script.run + Drive)
//   3. Client-Side Google Drive Sync (OAuth2 GIS -> Drive appDataFolder)
//   4. Offline-First LocalStorage + JSON Export/Import
// ============================================================================

import { createDefaultState } from './state.js';

const LOCAL_KEY = 'dockydroid_state_v1';
const GDRIVE_FILE_NAME = 'dockydroid-state.json';

export class StorageEngine {
  constructor(onStatusChange) {
    this.onStatusChange = onStatusChange || (() => {});
    this.mode = 'local'; // 'nas' | 'gas' | 'gdrive' | 'local'
    this.saveTimer = null;
    this.gdriveToken = null;
    this.gdriveFileId = null;
  }

  isGasEnvironment() {
    return typeof window !== 'undefined' && !!(window.google && window.google.script && window.google.script.run);
  }

  getNasBase(state) {
    const custom = state?.settings?.nasUrl?.trim();
    if (custom) return custom.replace(/\/+$/, '');
    return '';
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
          const res = await fetch(`${base}/api/health`, { method: 'GET', cache: 'no-store' });
          if (res.ok) {
            const info = await res.json();
            if (info && info.service === 'dockydroid-nas') {
              this.mode = 'nas';
              this.onStatusChange('nas', 'ok', 'NAS Synced');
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
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      return this.mergeWithDefaults(parsed);
    } catch {
      return createDefaultState();
    }
  }

  mergeWithDefaults(parsed) {
    const def = createDefaultState();
    return {
      ...def,
      ...parsed,
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
        weather: { ...def.settings.weather, ...(parsed.settings?.weather || {}) },
        homeAssistant: { ...def.settings.homeAssistant, ...(parsed.settings?.homeAssistant || {}) }
      }
    };
  }

  async load() {
    const local = this.loadLocal();
    const detected = await this.detectBackend(local);

    if (detected === 'nas') {
      try {
        this.onStatusChange('nas', 'syncing', 'Syncing NAS…');
        const base = this.getNasBase(local);
        const res = await fetch(`${base}/api/state`, { cache: 'no-store' });
        if (res.ok) {
          const remote = await res.json();
          if (remote && remote.cards && (!local.updatedAt || (remote.updatedAt || 0) >= local.updatedAt)) {
            const merged = this.mergeWithDefaults(remote);
            localStorage.setItem(LOCAL_KEY, JSON.stringify(merged));
            this.onStatusChange('nas', 'ok', 'NAS Synced');
            return merged;
          }
        }
        this.onStatusChange('nas', 'ok', 'NAS Synced');
      } catch {
        this.onStatusChange('nas', 'error', 'NAS Offline');
      }
    } else if (detected === 'gas') {
      try {
        this.onStatusChange('gas', 'syncing', 'Loading Drive…');
        const remote = await this.gasCall('loadState');
        if (remote && remote.cards) {
          const merged = this.mergeWithDefaults(remote);
          localStorage.setItem(LOCAL_KEY, JSON.stringify(merged));
          this.onStatusChange('gas', 'ok', 'Google Drive');
          return merged;
        }
        this.onStatusChange('gas', 'ok', 'Google Drive');
      } catch {
        this.onStatusChange('gas', 'error', 'Drive Error');
      }
    }

    return local;
  }

  save(state) {
    state.updatedAt = Date.now();
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('LocalStorage quota warning:', err);
    }

    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.pushRemote(state), 650);
  }

  async pushRemote(state) {
    if (this.mode === 'nas') {
      try {
        this.onStatusChange('nas', 'syncing', 'Saving NAS…');
        const base = this.getNasBase(state);
        const res = await fetch(`${base}/api/state`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state)
        });
        if (!res.ok) throw new Error('NAS save failed');
        this.onStatusChange('nas', 'ok', 'NAS Synced');
      } catch {
        this.onStatusChange('nas', 'error', 'NAS Offline');
      }
    } else if (this.mode === 'gas') {
      try {
        this.onStatusChange('gas', 'syncing', 'Saving Drive…');
        await this.gasCall('saveState', JSON.stringify(state));
        this.onStatusChange('gas', 'ok', 'Google Drive');
      } catch {
        this.onStatusChange('gas', 'error', 'Drive Error');
      }
    } else if (this.mode === 'gdrive' && this.gdriveToken) {
      try {
        this.onStatusChange('gdrive', 'syncing', 'Saving Drive…');
        await this.saveToGoogleDriveApi(state);
        this.onStatusChange('gdrive', 'ok', 'Drive Synced');
      } catch {
        this.onStatusChange('gdrive', 'error', 'Drive Auth');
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
