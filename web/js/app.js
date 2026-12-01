// ============================================================================
// DockyDroid — Main Application Controller
// ============================================================================

import { WIDGET_CATALOG, createDefaultState, uid } from './state.js?v=1.0.5';
import { StorageEngine } from './storage.js?v=1.0.5';
import { fetchCalendarEvents } from './ics.js?v=1.0.5';
import { fetchWeather } from './weather.js?v=1.0.5';
import { WIDGET_RENDERERS } from './widgets/index.js?v=1.0.5';

const APP_VERSION = '1.0.5';

const DAILY_QUOTES = [
  'Small steps every day lead to big results.',
  'Start where you are. Use what you have. Do what you can. — Arthur Ashe',
  'The secret of getting ahead is getting started. — Mark Twain',
  'Every day is a fresh beginning. Take a deep breath and start again.',
  'Kindness is free — sprinkle that stuff everywhere.',
  'Progress, not perfection, is what makes today count.',
  'Focus on the step in front of you, not the whole staircase.',
  'Joy is found in the little moments we share together.',
  'You are capable of amazing things — one moment at a time.',
  'Make today so awesome that yesterday gets jealous.',
  'Believe you can and you are halfway there. — Theodore Roosevelt',
  'Consistency beats intensity when building a great life.',
  'A grateful heart is a magnet for miracles.',
  'Do something today that your future self will thank you for.',
  'Act as if what you do makes a difference. It does. — William James',
  'Good things take time — keep showing up.',
  'Your attitude determines your direction.',
  'Be the reason someone smiles today.',
  'Stay curious, stay kind, and keep learning.',
  'Little by little, a little becomes a lot.',
  'Simplicity is the ultimate sophistication. — Leonardo da Vinci',
  'Courage does not always roar; sometimes it is the quiet voice saying I will try again tomorrow.',
  'Happiness is not by chance, but by choice.',
  'Dream big, start small, act now.',
  'What you do every day matters more than what you do once in a while.',
  'Turn your face toward the sunshine and shadows fall behind you.',
  'Energy flows where attention goes.',
  'The best way to predict the future is to create it. — Peter Drucker',
  'Take time to do what makes your soul happy.',
  'Strength grows in the moments you think you cannot go on, but keep going anyway.',
  'Home is where love resides and memories are created.',
  'Every accomplishment starts with the decision to try.',
  'Patience and persistence conquer all things.',
  'Today is a great day to learn something new.',
  'Work hard in silence; let your kindness make the noise.',
  'Great things never come from comfort zones.',
  'One kind word can change someone’s entire day.',
  'Keep your eyes on the stars and your feet on the ground.',
  'Done is better than perfect.',
  'Let today be the day you give yourself credit for how far you have come.',
  'Peace begins with a smile. — Mother Teresa',
  'Write it on your heart that every day is the best day in the year. — Ralph Waldo Emerson'
];

function getDailyQuote(date = new Date()) {
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const diff = date - startOfYear;
  const dayOfYear = Math.floor(diff / 86400000);
  return DAILY_QUOTES[dayOfYear % DAILY_QUOTES.length];
}

const CARD_SIZES = [
  { id: 'size-sm', label: 'SM' },
  { id: 'size-md', label: 'MD' },
  { id: 'size-tall', label: 'TALL' },
  { id: 'size-lg', label: 'LG' },
  { id: 'size-wide', label: 'WIDE' },
  { id: 'size-full', label: 'FULL' }
];

class DockyDroidApp {
  constructor() {
    this.state = createDefaultState();
    this.runtime = {
      events: [],
      weather: null,
      nasPhotos: [],
      cloudPhotos: [],
      cloudAlbumCounts: {},
      cloudAlbumErrors: {},
      editMode: false,
      wakeLock: null,
      standbyActive: false
    };
    this.cleanups = [];
    this.modalOnClose = null;
    this.idleTimer = null;
    this.dragCardId = null;

    this.storage = new StorageEngine((mode, status, label) => {
      this.updateSyncBadge(status, label);
    });
  }

  async init() {
    this.bindTopbar();
    this.registerServiceWorker();
    this.startClock();

    this.state = await this.storage.load();
    this.applyTheme();
    this.renderProfiles();
    this.renderDashboard();

    // Fetch live data in parallel
    this.refreshWeather();
    this.refreshCalendars();
    this.refreshNasPhotos();
    this.refreshCloudPhotoAlbums(false);

    // Auto-refresh schedules (weather 20m, calendars 10m, cloud photo albums 15m, NAS multi-device sync 12s)
    setInterval(() => this.refreshWeather(), 20 * 60 * 1000);
    setInterval(() => this.refreshCalendars(), 10 * 60 * 1000);
    setInterval(() => this.refreshCloudPhotoAlbums(true), 15 * 60 * 1000);
    setInterval(() => this.syncFromRemote(), 12 * 1000);

    // Flush pending saves when switching tabs/closing & pull latest when returning
    window.addEventListener('pagehide', () => this.storage.flush(true));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.storage.flush(true);
      } else {
        this.syncFromRemote();
      }
    });

    // Idle standby monitor
    ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((ev) => {
      window.addEventListener(ev, () => this.resetIdleTimer(), { passive: true });
    });
    this.resetIdleTimer();

    if (this.state.settings.autoWakeLock) {
      this.requestWakeLock(true);
    }
  }

  registerServiceWorker() {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http') && !this.storage.isGasEnvironment()) {
      navigator.serviceWorker.register('./sw.js?v=1.0.5', { updateViaCache: 'none' }).then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }
  }

  // ---- Clock & Standby ----
  formatClockParts(now, clock24h) {
    const rawHours = now.getHours();
    const mins = String(now.getMinutes()).padStart(2, '0');
    if (clock24h) {
      return { digits: `${String(rawHours).padStart(2, '0')}:${mins}`, ampm: '' };
    }
    const ampm = rawHours >= 12 ? 'PM' : 'AM';
    const h12 = rawHours % 12 || 12;
    return { digits: `${h12}:${mins}`, ampm };
  }

  startClock() {
    const tick = () => {
      const now = new Date();
      const clock24h = !!this.state.settings?.clock24h;
      const { digits, ampm } = this.formatClockParts(now, clock24h);
      const timeStr = ampm ? `${digits} ${ampm}` : digits;
      const dateStr = now.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric'
      });
      const quote = getDailyQuote(now);

      const topDigits = document.getElementById('top-time-digits');
      const topAmpm = document.getElementById('top-time-ampm');
      const topDate = document.getElementById('top-date');
      const topGreet = document.getElementById('top-greeting');
      if (topDigits) topDigits.textContent = digits;
      if (topAmpm) {
        topAmpm.textContent = ampm;
        topAmpm.classList.toggle('hidden', !ampm);
      }
      if (topDate) topDate.textContent = dateStr;
      if (topGreet) {
        topGreet.textContent = `“${quote}”`;
        topGreet.title = quote;
      }

      if (this.runtime.standbyActive) {
        this.updateStandbyContent(timeStr, now);
      }
    };
    tick();
    setInterval(tick, 1000);
  }

  updateStandbyContent(timeStr, now) {
    document.getElementById('standby-time').textContent = timeStr;
    document.getElementById('standby-date').textContent = now.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    });
    const w = this.runtime.weather;
    document.getElementById('standby-weather').textContent = w
      ? `${w.emoji} ${w.temp}${w.unit} • ${w.label} (${this.state.settings.weather.city})`
      : `📍 ${this.state.settings.weather.city}`;

    const nextEv = (this.runtime.events || []).find((ev) => ev.end >= now);
    document.getElementById('standby-next-event').textContent = nextEv
      ? `📅 Next: ${nextEv.title} (${nextEv.allDay ? 'All Day' : nextEv.start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })})`
      : '📅 All clear ahead';

    const bgPhoto = (this.runtime.cloudPhotos?.[0] || this.runtime.nasPhotos?.[0] || this.state.photos?.[0])?.url;
    if (bgPhoto) {
      document.getElementById('standby-bg').style.backgroundImage = `url("${bgPhoto}")`;
    }
    const standbyQuote = document.getElementById('standby-quote');
    if (standbyQuote) standbyQuote.textContent = `“${getDailyQuote(now)}”`;
  }

  enterStandby() {
    this.runtime.standbyActive = true;
    const overlay = document.getElementById('standby-overlay');
    overlay.classList.remove('hidden');
    const now = new Date();
    const timeStr = now.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: !this.state.settings.clock24h
    });
    this.updateStandbyContent(timeStr, now);
  }

  exitStandby() {
    if (!this.runtime.standbyActive) return;
    this.runtime.standbyActive = false;
    document.getElementById('standby-overlay').classList.add('hidden');
    this.resetIdleTimer();
  }

  resetIdleTimer() {
    clearTimeout(this.idleTimer);
    const mins = Number(this.state.settings?.standbyIdleMinutes || 0);
    if (mins > 0 && !this.runtime.standbyActive) {
      this.idleTimer = setTimeout(() => this.enterStandby(), mins * 60 * 1000);
    }
  }

  async requestWakeLock(silent = false) {
    const btn = document.getElementById('btn-wakelock');
    if (window.DockyAndroid && typeof window.DockyAndroid.setKeepScreenOn === 'function') {
      const next = silent ? true : !btn.classList.contains('active');
      window.DockyAndroid.setKeepScreenOn(next);
      btn.classList.toggle('active', next);
      if (!silent) this.toast(next ? 'Android screen awake ON' : 'Android screen awake OFF');
      return;
    }
    if (!('wakeLock' in navigator)) {
      if (!silent) this.toast('Screen Wake Lock not supported in this browser');
      return;
    }
    try {
      if (this.runtime.wakeLock) {
        await this.runtime.wakeLock.release();
        this.runtime.wakeLock = null;
        btn.classList.remove('active');
        if (!silent) this.toast('Always-on Wake Lock off');
      } else {
        this.runtime.wakeLock = await navigator.wakeLock.request('screen');
        btn.classList.add('active');
        this.runtime.wakeLock.addEventListener('release', () => {
          this.runtime.wakeLock = null;
          btn.classList.remove('active');
        });
        if (!silent) this.toast('Tablet screen will stay awake');
      }
    } catch {
      if (!silent) this.toast('Wake Lock requires active tab / HTTPS');
    }
  }

  // ---- Topbar Bindings ----
  bindTopbar() {
    document.getElementById('clock-block').onclick = () => this.enterStandby();
    document.getElementById('btn-standby').onclick = () => this.enterStandby();
    document.getElementById('standby-overlay').onclick = () => this.exitStandby();
    document.getElementById('btn-wakelock').onclick = () => this.requestWakeLock(false);
    document.getElementById('btn-sync-status').onclick = () => this.openSettings('hosting');
    document.getElementById('btn-settings').onclick = () => this.openSettings('general');
    document.getElementById('btn-add-card').onclick = () => this.openWidgetPicker();

    const toggleEdit = () => {
      this.runtime.editMode = !this.runtime.editMode;
      document.getElementById('btn-edit-layout').classList.toggle('active', this.runtime.editMode);
      document.getElementById('edit-banner').classList.toggle('hidden', !this.runtime.editMode);
      this.renderDashboard();
    };
    document.getElementById('btn-edit-layout').onclick = toggleEdit;
    document.getElementById('btn-done-edit').onclick = toggleEdit;

    document.getElementById('modal-close').onclick = () => this.closeModal();
    document.getElementById('modal-backdrop').onclick = (e) => {
      if (e.target.id === 'modal-backdrop') this.closeModal();
    };
  }

  updateSyncBadge(status, label) {
    const pill = document.getElementById('btn-sync-status');
    const lbl = document.getElementById('sync-label');
    if (!pill || !lbl) return;
    pill.classList.remove('syncing', 'error');
    if (status === 'syncing') pill.classList.add('syncing');
    if (status === 'error') pill.classList.add('error');
    lbl.textContent = label || 'Local';
  }

  applyTheme() {
    const s = this.state.settings || {};
    const theme = s.theme || 'warm';
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-clock-size', s.clockSize || 'large');
    root.setAttribute('data-clock-font', s.clockFont || 'modern');
    root.setAttribute('data-clock-style', s.clockStyle || 'solid');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = theme === 'oled' ? '#000000' : theme === 'slate' ? '#0f172a' : '#f3efe7';
    }
  }

  renderProfiles() {
    const bar = document.getElementById('profile-bar');
    bar.innerHTML = '';
    (this.state.profiles || []).forEach((p) => {
      const btn = document.createElement('button');
      btn.className = `profile-chip ${this.state.activeProfileId === p.id ? 'active' : ''}`;
      btn.innerHTML = `<span>${p.emoji}</span><span>${escapeHtml(p.name)}</span>`;
      btn.onclick = () => {
        this.state.activeProfileId = p.id;
        this.renderProfiles();
        this.renderDashboard();
        this.save();
      };
      bar.appendChild(btn);
    });
  }

  // ---- Data Refreshers ----
  async refreshWeather() {
    const { lat, lon, unit } = this.state.settings.weather;
    try {
      this.runtime.weather = await fetchWeather(lat, lon, unit);
      this.renderDashboard();
    } catch (err) {
      console.warn('Weather fetch warning:', err);
    }
  }

  async refreshCalendars() {
    try {
      this.runtime.events = await fetchCalendarEvents(this.state, this.storage);
      this.renderDashboard();
    } catch (err) {
      console.warn('Calendar refresh warning:', err);
    }
  }

  async refreshNasPhotos() {
    if (this.storage.mode !== 'nas') return;
    try {
      const base = this.storage.getNasBase(this.state);
      const res = await fetch(`${base}/api/photos`);
      if (res.ok) {
        const list = await res.json();
        this.runtime.nasPhotos = (list || []).map((p) => ({
          url: `${base}${p.url}`,
          caption: p.name
        }));
        if (this.runtime.nasPhotos.length) this.renderDashboard();
      }
    } catch {
      // Ignore if NAS has no photos
    }
  }

  async refreshCloudPhotoAlbums(force = false) {
    const albums = (this.state.photoAlbums || []).filter((a) => a.enabled !== false && a.url);
    if (!albums.length) {
      this.runtime.cloudPhotos = [];
      this.runtime.cloudAlbumCounts = {};
      this.runtime.cloudAlbumErrors = {};
      return;
    }

    const combined = [];
    const counts = {};
    const errors = {};

    await Promise.all(
      albums.map(async (alb) => {
        try {
          let data = null;
          if (this.storage.mode === 'gas') {
            data = await this.storage.gasCall('fetchPhotoAlbum', alb.provider || 'auto', alb.url);
          } else if (this.storage.mode === 'nas') {
            const base = this.storage.getNasBase(this.state);
            const res = await fetch(
              `${base}/api/photo-album?provider=${encodeURIComponent(alb.provider || 'auto')}&url=${encodeURIComponent(alb.url)}&refresh=${force ? '1' : '0'}`,
              { cache: 'no-store' }
            );
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
            data = json;
          } else {
            throw new Error('Requires NAS or Google Apps Script host to fetch cloud albums');
          }

          const list = (data?.photos || []).map((p) => ({
            url: p.url,
            caption: alb.name || p.caption || 'Family Photo',
            provider: data.provider || alb.provider
          }));
          counts[alb.id] = list.length;
          combined.push(...list);
        } catch (err) {
          errors[alb.id] = err?.message || 'Failed to load album';
          counts[alb.id] = 0;
        }
      })
    );

    this.runtime.cloudPhotos = combined;
    this.runtime.cloudAlbumCounts = counts;
    this.runtime.cloudAlbumErrors = errors;
    this.renderDashboard();
  }

  async syncFromRemote(force = false) {
    // Avoid disrupting active typing or an open modal during background polls
    if (!force) {
      const activeTag = document.activeElement?.tagName;
      const modalOpen = !document.getElementById('modal-backdrop').classList.contains('hidden');
      if (modalOpen || activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
    }
    const updated = await this.storage.pullRemoteIfNewer(this.state);
    if (updated) {
      this.state = updated;
      this.applyTheme();
      this.renderProfiles();
      this.renderDashboard();
      this.refreshCalendars();
      this.refreshCloudPhotoAlbums(false);
      if (force) this.toast('Synced latest changes from NAS');
    } else if (force) {
      this.toast('Already up to date with NAS');
    }
  }

  // ---- Dashboard Renderer ----
  makeContext() {
    return {
      state: this.state,
      runtime: this.runtime,
      storage: this.storage,
      save: () => this.save(),
      saveAndRender: () => {
        this.save();
        this.renderDashboard();
      },
      renderDashboard: () => this.renderDashboard(),
      refreshWeather: () => this.refreshWeather(),
      refreshCalendars: () => this.refreshCalendars(),
      refreshCloudPhotoAlbums: (force) => this.refreshCloudPhotoAlbums(force),
      openModal: (t, fn, opts) => this.openModal(t, fn, opts),
      closeModal: () => this.closeModal(),
      openSettings: (tab) => this.openSettings(tab),
      toast: (msg) => this.toast(msg),
      registerCleanup: (fn) => this.cleanups.push(fn)
    };
  }

  renderDashboard() {
    this.cleanups.forEach((fn) => {
      try { fn(); } catch {}
    });
    this.cleanups = [];

    const grid = document.getElementById('dashboard-grid');
    grid.innerHTML = '';
    const ctx = this.makeContext();

    (this.state.cards || []).forEach((card, index) => {
      const meta = WIDGET_CATALOG.find((w) => w.type === card.type) || { icon: '🧩', name: card.type };
      const el = document.createElement('section');
      el.className = `card ${card.size || 'size-sm'} ${this.runtime.editMode ? 'editing' : ''}`;
      el.dataset.cardId = card.id;

      // Drag & Drop in Edit Mode
      if (this.runtime.editMode) {
        el.draggable = true;
        el.addEventListener('dragstart', () => {
          this.dragCardId = card.id;
          el.classList.add('dragging');
        });
        el.addEventListener('dragend', () => {
          el.classList.remove('dragging');
          document.querySelectorAll('.card.drag-over').forEach((c) => c.classList.remove('drag-over'));
        });
        el.addEventListener('dragover', (e) => {
          e.preventDefault();
          el.classList.add('drag-over');
        });
        el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          el.classList.remove('drag-over');
          if (!this.dragCardId || this.dragCardId === card.id) return;
          const fromIdx = this.state.cards.findIndex((c) => c.id === this.dragCardId);
          const toIdx = this.state.cards.findIndex((c) => c.id === card.id);
          if (fromIdx > -1 && toIdx > -1) {
            const [moved] = this.state.cards.splice(fromIdx, 1);
            this.state.cards.splice(toIdx, 0, moved);
            this.save();
            this.renderDashboard();
          }
        });
      }

      const header = document.createElement('div');
      header.className = 'card-header';
      header.innerHTML = `
        <div class="card-title-group">
          <span class="card-icon">${meta.icon}</span>
          <h3 class="card-title">${escapeHtml(card.title || meta.name)}</h3>
        </div>
        <div class="card-actions"></div>
      `;

      const body = document.createElement('div');
      body.className = 'card-body';

      el.append(header, body);

      // Widget content
      const renderer = WIDGET_RENDERERS[card.type];
      if (renderer) {
        renderer(card, body, header.querySelector('.card-actions'), ctx);
      }

      // Edit Layout Controls footer
      if (this.runtime.editMode) {
        const bar = document.createElement('div');
        bar.className = 'card-edit-overlay';

        const sizes = document.createElement('div');
        sizes.className = 'size-chips';
        CARD_SIZES.forEach((sz) => {
          const b = document.createElement('button');
          b.className = `size-chip ${card.size === sz.id ? 'active' : ''}`;
          b.textContent = sz.label;
          b.onclick = () => {
            card.size = sz.id;
            this.save();
            this.renderDashboard();
          };
          sizes.appendChild(b);
        });

        const moveWrap = document.createElement('div');
        moveWrap.className = 'size-chips';

        const leftBtn = document.createElement('button');
        leftBtn.className = 'size-chip';
        leftBtn.textContent = '←';
        leftBtn.title = 'Move earlier';
        leftBtn.onclick = () => {
          if (index === 0) return;
          const [m] = this.state.cards.splice(index, 1);
          this.state.cards.splice(index - 1, 0, m);
          this.save();
          this.renderDashboard();
        };

        const rightBtn = document.createElement('button');
        rightBtn.className = 'size-chip';
        rightBtn.textContent = '→';
        rightBtn.title = 'Move later';
        rightBtn.onclick = () => {
          if (index >= this.state.cards.length - 1) return;
          const [m] = this.state.cards.splice(index, 1);
          this.state.cards.splice(index + 1, 0, m);
          this.save();
          this.renderDashboard();
        };

        const renameBtn = document.createElement('button');
        renameBtn.className = 'size-chip';
        renameBtn.textContent = '✏️';
        renameBtn.title = 'Rename card';
        renameBtn.onclick = () => {
          const next = prompt('Card title:', card.title || meta.name);
          if (next !== null && next.trim()) {
            card.title = next.trim();
            this.save();
            this.renderDashboard();
          }
        };

        const delBtn = document.createElement('button');
        delBtn.className = 'size-chip danger-btn';
        delBtn.textContent = 'Remove';
        delBtn.onclick = () => {
          this.state.cards = this.state.cards.filter((c) => c.id !== card.id);
          this.save();
          this.renderDashboard();
          this.toast('Card removed');
        };

        moveWrap.append(leftBtn, rightBtn, renameBtn, delBtn);
        bar.append(sizes, moveWrap);
        el.appendChild(bar);
      }

      grid.appendChild(el);
    });
  }

  save() {
    this.storage.save(this.state);
  }

  // ---- Widget Catalog Picker ----
  openWidgetPicker() {
    this.openModal('Add Widget Card to Dashboard', (body) => {
      const cat = document.createElement('div');
      cat.className = 'widget-catalog';
      WIDGET_CATALOG.forEach((w) => {
        const btn = document.createElement('button');
        btn.className = 'catalog-item';
        btn.innerHTML = `
          <div class="catalog-emoji">${w.icon}</div>
          <div class="catalog-name">${escapeHtml(w.name)}</div>
          <div class="catalog-desc">${escapeHtml(w.desc)}</div>
        `;
        btn.onclick = () => {
          this.state.cards.unshift({
            id: uid('card'),
            type: w.type,
            title: w.name,
            size: w.defaultSize,
            config: {}
          });
          this.closeModal();
          this.save();
          this.renderDashboard();
          this.toast(`Added ${w.name}`);
        };
        cat.appendChild(btn);
      });
      body.appendChild(cat);
    });
  }

  // ---- Comprehensive Settings Modal ----
  openSettings(initialTab = 'general') {
    let activeTab = initialTab;
    this.openModal('DockyDroid Settings & Integrations', (body) => {
      const renderTab = () => {
        body.innerHTML = '';
        const tabs = document.createElement('div');
        tabs.className = 'tabs-row';
        [
          ['general', '🎨 General'],
          ['calendars', '📅 Calendars'],
          ['hosting', '☁️ NAS & Google Drive'],
          ['profiles', '👨‍👩‍👧‍👦 Profiles'],
          ['smarthome', '💡 Home Assistant']
        ].forEach(([id, label]) => {
          const b = document.createElement('button');
          b.className = `tab-btn ${activeTab === id ? 'active' : ''}`;
          b.textContent = label;
          b.onclick = () => {
            activeTab = id;
            renderTab();
          };
          tabs.appendChild(b);
        });
        body.appendChild(tabs);

        const content = document.createElement('div');
        content.style.display = 'flex';
        content.style.flexDirection = 'column';
        content.style.gap = '14px';
        body.appendChild(content);

        if (activeTab === 'general') this.renderGeneralSettings(content);
        else if (activeTab === 'calendars') this.renderCalendarSettings(content, renderTab);
        else if (activeTab === 'hosting') this.renderHostingSettings(content, renderTab);
        else if (activeTab === 'profiles') this.renderProfileSettings(content, renderTab);
        else if (activeTab === 'smarthome') this.renderSmartHomeSettings(content, renderTab);
      };
      renderTab();
    });
  }

  renderGeneralSettings(el) {
    const s = this.state.settings;
    const { digits, ampm } = this.formatClockParts(new Date(), !!s.clock24h);
    el.innerHTML = `
      <div class="clock-preview-box">
        <div class="clock-time">
          <span class="clock-digits" id="prev-digits">${digits}</span>
          <span class="clock-ampm ${ampm ? '' : 'hidden'}" id="prev-ampm">${ampm}</span>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group" style="flex:1">
          <label>Clock Size</label>
          <select class="input-field" id="set-clock-size">
            <option value="compact" ${(s.clockSize || 'large') === 'compact' ? 'selected' : ''}>Compact</option>
            <option value="medium" ${(s.clockSize || 'large') === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="large" ${(s.clockSize || 'large') === 'large' ? 'selected' : ''}>Large (Default)</option>
            <option value="jumbo" ${(s.clockSize || 'large') === 'jumbo' ? 'selected' : ''}>Jumbo Wall Display</option>
          </select>
        </div>
        <div class="form-group" style="flex:1">
          <label>Clock Font</label>
          <select class="input-field" id="set-clock-font">
            <option value="modern" ${(s.clockFont || 'modern') === 'modern' ? 'selected' : ''}>Modern Geometric Sans</option>
            <option value="rounded" ${(s.clockFont || 'modern') === 'rounded' ? 'selected' : ''}>Soft Rounded</option>
            <option value="editorial" ${(s.clockFont || 'modern') === 'editorial' ? 'selected' : ''}>Editorial Serif</option>
            <option value="mono" ${(s.clockFont || 'modern') === 'mono' ? 'selected' : ''}>Digital Monospace</option>
            <option value="thin" ${(s.clockFont || 'modern') === 'thin' ? 'selected' : ''}>Ultra-Light Minimal</option>
          </select>
        </div>
        <div class="form-group" style="flex:1">
          <label>Clock Style</label>
          <select class="input-field" id="set-clock-style">
            <option value="solid" ${(s.clockStyle || 'solid') === 'solid' ? 'selected' : ''}>Crisp Solid</option>
            <option value="gradient" ${(s.clockStyle || 'solid') === 'gradient' ? 'selected' : ''}>Luminous Gradient</option>
            <option value="tiles" ${(s.clockStyle || 'solid') === 'tiles' ? 'selected' : ''}>Elevated Flip Tile</option>
          </select>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group" style="flex:1">
          <label>Household Hub Name</label>
          <input class="input-field" id="set-hub-name" value="${escapeHtml(s.hubName)}" />
        </div>
        <div class="form-group" style="flex:1">
          <label>Color Theme</label>
          <select class="input-field" id="set-theme">
            <option value="warm" ${s.theme === 'warm' ? 'selected' : ''}>☀️ Warm Sand (Docky Classic)</option>
            <option value="oled" ${s.theme === 'oled' ? 'selected' : ''}>🌑 Midnight OLED (AMOLED Tablets)</option>
            <option value="slate" ${s.theme === 'slate' ? 'selected' : ''}>🐧 Linux Slate Dark</option>
            <option value="sage" ${s.theme === 'sage' ? 'selected' : ''}>🌿 Botanical Sage</option>
            <option value="sunset" ${s.theme === 'sunset' ? 'selected' : ''}>🌅 Sunset Clay</option>
          </select>
        </div>
      </div>

      <div class="form-row">
        <div class="form-group" style="flex:1">
          <label>Standby Screensaver Idle Timeout</label>
          <select class="input-field" id="set-idle">
            <option value="0" ${s.standbyIdleMinutes === 0 ? 'selected' : ''}>Off</option>
            <option value="2" ${s.standbyIdleMinutes === 2 ? 'selected' : ''}>2 minutes</option>
            <option value="5" ${s.standbyIdleMinutes === 5 ? 'selected' : ''}>5 minutes</option>
            <option value="15" ${s.standbyIdleMinutes === 15 ? 'selected' : ''}>15 minutes</option>
            <option value="30" ${s.standbyIdleMinutes === 30 ? 'selected' : ''}>30 minutes</option>
          </select>
        </div>
        <div class="form-group" style="flex:1">
          <label>Clock Format</label>
          <select class="input-field" id="set-24h">
            <option value="false" ${!s.clock24h ? 'selected' : ''}>12-hour (AM/PM)</option>
            <option value="true" ${s.clock24h ? 'selected' : ''}>24-hour</option>
          </select>
        </div>
      </div>
      <div class="form-row" style="justify-content:space-between;margin-top:6px">
        <button class="pill-btn danger-btn" id="set-reset">Reset Default Layout</button>
        <button class="pill-btn primary-btn" id="set-save-gen">Save Preferences</button>
      </div>
    `;

    // Instant live preview as user adjusts theme, clock size, font, style, or format
    const applyLivePreview = () => {
      s.theme = el.querySelector('#set-theme').value;
      s.clockSize = el.querySelector('#set-clock-size').value;
      s.clockFont = el.querySelector('#set-clock-font').value;
      s.clockStyle = el.querySelector('#set-clock-style').value;
      s.clock24h = el.querySelector('#set-24h').value === 'true';
      this.applyTheme();
      const parts = this.formatClockParts(new Date(), s.clock24h);
      const pd = el.querySelector('#prev-digits');
      const pa = el.querySelector('#prev-ampm');
      if (pd) pd.textContent = parts.digits;
      if (pa) {
        pa.textContent = parts.ampm;
        pa.classList.toggle('hidden', !parts.ampm);
      }
    };
    ['#set-theme', '#set-clock-size', '#set-clock-font', '#set-clock-style', '#set-24h'].forEach((sel) => {
      el.querySelector(sel).onchange = applyLivePreview;
    });

    el.querySelector('#set-save-gen').onclick = () => {
      s.hubName = el.querySelector('#set-hub-name').value.trim() || 'Family Hub';
      s.standbyIdleMinutes = Number(el.querySelector('#set-idle').value);
      applyLivePreview();
      this.resetIdleTimer();
      this.save();
      this.renderDashboard();
      this.toast('Preferences saved');
    };

    el.querySelector('#set-reset').onclick = () => {
      if (!confirm('Reset cards and sample data back to defaults?')) return;
      this.state = createDefaultState();
      this.applyTheme();
      this.renderProfiles();
      this.save();
      this.renderDashboard();
      this.refreshCalendars();
      this.refreshWeather();
      this.closeModal();
      this.toast('Dashboard reset to defaults');
    };
  }

  renderCalendarSettings(el, rerender) {
    const profileOpts = this.state.profiles
      .map((p) => `<option value="${p.id}">${p.emoji} ${escapeHtml(p.name)}</option>`)
      .join('');

    el.innerHTML = `
      <div class="info-box">
        <strong>Connect ANY Calendar App:</strong> Paste an <code>.ics</code> / <code>webcal://</code> link from
        <strong>Google Calendar</strong> (Settings → Secret address in iCal format), <strong>Apple iCloud</strong>,
        <strong>Outlook / Microsoft 365</strong>, <strong>Nextcloud / CalDAV</strong>, <strong>Proton Calendar</strong>,
        or upload a local <code>.ics</code> file. When hosted on your <strong>NAS</strong> or <strong>Google Apps Script</strong>,
        external feeds sync automatically with zero CORS issues!
      </div>

      <div class="checklist" id="cal-list"></div>

      <hr style="border:none;border-top:1px solid var(--border);margin:4px 0" />
      <div style="font-weight:750">Add External Calendar Feed (ICS / WebCal / Google)</div>
      <div class="form-row">
        <input class="input-field" id="cal-name" placeholder="Name (e.g. Work Outlook, Mom Google)" style="flex:1" />
        <input type="color" id="cal-color" value="#16a34a" style="width:42px;height:36px;border:none;background:none;cursor:pointer" />
        <select class="input-field" id="cal-prof" style="flex:0 0 130px">${profileOpts}</select>
      </div>
      <div class="form-row">
        <input class="input-field" id="cal-url" placeholder="https://...basic.ics or webcal://..." style="flex:1" />
        <button class="pill-btn primary-btn" id="cal-add-url">Add Feed</button>
      </div>
      <div class="form-row">
        <label class="pill-btn" style="cursor:pointer">
          📂 Import .ics File
          <input type="file" id="cal-file" accept=".ics,text/calendar" style="display:none" />
        </label>
        <button class="pill-btn" id="cal-add-google">📅 Add My Google Account Calendar</button>
        <button class="pill-btn" id="cal-sync-now">🔄 Sync Now</button>
      </div>
    `;

    const listEl = el.querySelector('#cal-list');
    this.state.calendars.forEach((cal) => {
      const row = document.createElement('div');
      row.className = 'check-item';
      row.innerHTML = `
        <span style="width:14px;height:14px;border-radius:50%;background:${cal.color || '#2563eb'};flex-shrink:0"></span>
        <div style="flex:1;min-width:0">
          <div style="font-weight:650">${escapeHtml(cal.name)}</div>
          <div style="font-size:0.75rem;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            ${cal.type.toUpperCase()} ${cal.url ? '• ' + escapeHtml(cal.url) : ''}
          </div>
        </div>
        <button class="card-mini-btn">${cal.enabled === false ? 'Off' : 'On'}</button>
      `;
      row.querySelector('.card-mini-btn').onclick = () => {
        cal.enabled = cal.enabled === false;
        this.save();
        this.refreshCalendars();
        rerender();
      };
      if (cal.type !== 'local') {
        const del = document.createElement('button');
        del.className = 'card-mini-btn';
        del.textContent = '✕';
        del.onclick = () => {
          this.state.calendars = this.state.calendars.filter((c) => c.id !== cal.id);
          this.save();
          this.refreshCalendars();
          rerender();
        };
        row.appendChild(del);
      }
      listEl.appendChild(row);
    });

    el.querySelector('#cal-add-url').onclick = () => {
      const name = el.querySelector('#cal-name').value.trim() || 'External Calendar';
      const url = el.querySelector('#cal-url').value.trim();
      if (!url) return this.toast('Please paste an .ics or webcal:// URL');
      this.state.calendars.push({
        id: uid('cal'),
        name,
        type: 'ics',
        color: el.querySelector('#cal-color').value,
        profileId: el.querySelector('#cal-prof').value,
        enabled: true,
        url
      });
      this.save();
      this.refreshCalendars();
      rerender();
      this.toast(`Added ${name}`);
    };

    el.querySelector('#cal-file').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      this.state.calendars.push({
        id: uid('cal'),
        name: file.name.replace(/\.ics$/i, ''),
        type: 'ics-inline',
        color: el.querySelector('#cal-color').value,
        profileId: el.querySelector('#cal-prof').value,
        enabled: true,
        icsContent: text
      });
      this.save();
      this.refreshCalendars();
      rerender();
      this.toast(`Imported ${file.name}`);
    };

    el.querySelector('#cal-add-google').onclick = () => {
      const type = this.storage.mode === 'gas' ? 'google-native' : 'google-oauth';
      this.state.calendars.push({
        id: uid('cal'),
        name: 'Google Calendar (Primary)',
        type,
        color: '#2563eb',
        profileId: el.querySelector('#cal-prof').value,
        enabled: true,
        url: 'primary'
      });
      this.save();
      this.refreshCalendars();
      rerender();
      this.toast(
        type === 'google-native'
          ? 'Connected native Google Account Calendar!'
          : 'Added Google Calendar — sign in under NAS & Google Drive tab to pull live events.'
      );
    };

    el.querySelector('#cal-sync-now').onclick = async () => {
      await this.refreshCalendars();
      this.toast('Calendars refreshed');
    };
  }

  renderHostingSettings(el, rerender) {
    const s = this.state.settings;
    const health = this.storage.healthInfo;
    const diagHtml = health
      ? `<br/>• <strong>Version:</strong> UI <code>v${APP_VERSION}</code> • Server <code>v${escapeHtml(health.version || '1.0.0')}</code><br/>• <strong>NAS Health:</strong> Data dir <code>${escapeHtml(health.dataDir || '')}</code> — Writable: <strong>${health.writable === false ? '❌ NO (' + escapeHtml(health.writeError || 'check permissions') + ')' : '✅ YES'}</strong>${health.stateExists ? ' • Saved state found on NAS' : ' • Waiting for first save'}`
      : `<br/>• <strong>Version:</strong> UI <code>v${APP_VERSION}</code>`;
    const errHtml = this.storage.lastError
      ? `<br/><span style="color:var(--danger)"><strong>Last Sync Error:</strong> ${escapeHtml(this.storage.lastError)}</span>`
      : '';

    el.innerHTML = `
      <div class="info-box">
        <strong>Current Storage Mode:</strong> <code>${this.storage.mode.toUpperCase()}</code>${diagHtml}${errHtml}<br/>
        • <strong>NAS / Linux Server:</strong> Run <code>docker compose up -d</code> or install the Synology <code>.spk</code>. All household tablets auto-sync via <code>/api/state</code> and get a CORS-free <code>.ics</code> + Home Assistant proxy + local <code>/photos</code> slideshow.<br/>
        • <strong>Google Account / Drive (Apps Script):</strong> Deploy <code>google-apps-script/Code.gs</code> + <code>Index.html</code> to your Google Account — saves directly to <code>DockyDroid-State.json</code> in your Google Drive with zero server!
      </div>

      <div class="form-row">
        <div class="form-group" style="flex:1">
          <label>Storage Mode Preference</label>
          <select class="input-field" id="host-mode">
            <option value="auto" ${s.storageMode === 'auto' ? 'selected' : ''}>Auto-Detect (Recommended)</option>
            <option value="nas" ${s.storageMode === 'nas' ? 'selected' : ''}>Self-Hosted Linux NAS</option>
            <option value="gas" ${s.storageMode === 'gas' ? 'selected' : ''}>Google Account Apps Script</option>
            <option value="gdrive" ${s.storageMode === 'gdrive' ? 'selected' : ''}>Google Drive OAuth (Static)</option>
            <option value="local" ${s.storageMode === 'local' ? 'selected' : ''}>Local Tablet Only</option>
          </select>
        </div>
        <div class="form-group" style="flex:1">
          <label>Custom NAS Server URL (blank = same host)</label>
          <input class="input-field" id="host-nas" placeholder="http://192.168.1.50:8088" value="${escapeHtml(s.nasUrl || '')}" />
        </div>
      </div>

      <div class="form-group">
        <label>Google OAuth 2.0 Web Client ID (optional, for static Drive/Calendar sync)</label>
        <div class="form-row">
          <input class="input-field" id="host-gid" placeholder="xxxxx.apps.googleusercontent.com" value="${escapeHtml(s.gdriveClientId || '')}" style="flex:1" />
          <button class="pill-btn" id="btn-gdrive-auth">Sign in with Google</button>
        </div>
      </div>

      <div class="form-row" style="justify-content:space-between">
        <div class="form-row">
          ${window.DockyAndroid ? '<button class="pill-btn" id="btn-android-server">📱 Switch APK Server URL</button>' : ''}
          ${this.storage.mode === 'nas' ? '<button class="pill-btn" id="btn-sync-now">🔄 Sync NAS Now</button>' : ''}
          <button class="pill-btn" id="btn-export-json">⬇️ Export Backup</button>
          <label class="pill-btn" style="cursor:pointer">
            ⬆️ Import Backup
            <input type="file" id="inp-import-json" accept="application/json" style="display:none" />
          </label>
        </div>
        <button class="pill-btn primary-btn" id="btn-host-save">Save & Reconnect</button>
      </div>
    `;

    const syncNowBtn = el.querySelector('#btn-sync-now');
    if (syncNowBtn) {
      syncNowBtn.onclick = async () => {
        await this.storage.flush();
        await this.storage.detectBackend(this.state);
        await this.syncFromRemote(true);
        rerender();
      };
    }

    el.querySelector('#btn-host-save').onclick = async () => {
      s.storageMode = el.querySelector('#host-mode').value;
      s.nasUrl = el.querySelector('#host-nas').value.trim();
      s.gdriveClientId = el.querySelector('#host-gid').value.trim();
      this.save();
      await this.storage.detectBackend(this.state);
      rerender();
      this.toast(`Storage mode: ${this.storage.mode.toUpperCase()}`);
    };

    el.querySelector('#btn-gdrive-auth').onclick = async () => {
      const cid = el.querySelector('#host-gid').value.trim();
      s.gdriveClientId = cid;
      try {
        await this.storage.connectGoogleDriveOAuth(cid);
        const remote = await this.storage.loadFromGoogleDriveApi();
        if (remote && remote.cards) {
          this.state = this.storage.mergeWithDefaults(remote);
          this.renderProfiles();
          this.renderDashboard();
          this.toast('Loaded dashboard from Google Drive!');
        } else {
          await this.storage.saveToGoogleDriveApi(this.state);
          this.toast('Connected & backed up to Google Drive!');
        }
        this.refreshCalendars();
        rerender();
      } catch (err) {
        this.toast(err.message || 'Google sign-in cancelled');
      }
    };

    const androidBtn = el.querySelector('#btn-android-server');
    if (androidBtn && window.DockyAndroid) {
      androidBtn.onclick = () => window.DockyAndroid.openServerPicker();
    }

    el.querySelector('#btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(this.state, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.download = `dockydroid-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.href = URL.createObjectURL(blob);
      a.click();
      this.toast('Exported JSON backup');
    };

    el.querySelector('#inp-import-json').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        this.state = this.storage.mergeWithDefaults(parsed);
        this.applyTheme();
        this.renderProfiles();
        this.save();
        this.renderDashboard();
        this.refreshCalendars();
        this.refreshWeather();
        this.toast('Backup restored!');
      } catch {
        this.toast('Invalid JSON backup file');
      }
    };
  }

  renderProfileSettings(el, rerender) {
    el.innerHTML = `
      <div class="checklist" id="prof-list"></div>
      <div class="form-row">
        <input class="input-field" id="prof-emoji" value="🌟" style="flex:0 0 60px;text-align:center" />
        <input class="input-field" id="prof-name" placeholder="Family member name" style="flex:1" />
        <input type="color" id="prof-color" value="#8b5cf6" style="width:42px;height:36px;border:none;background:none" />
        <button class="pill-btn primary-btn" id="prof-add">Add Member</button>
      </div>
    `;

    const list = el.querySelector('#prof-list');
    this.state.profiles.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'check-item';
      row.innerHTML = `
        <span style="font-size:1.2rem">${p.emoji}</span>
        <span class="check-text">${escapeHtml(p.name)}</span>
        <span style="width:14px;height:14px;border-radius:50%;background:${p.color}"></span>
      `;
      if (p.id !== 'all') {
        const del = document.createElement('button');
        del.className = 'card-mini-btn';
        del.textContent = '✕';
        del.onclick = () => {
          this.state.profiles = this.state.profiles.filter((x) => x.id !== p.id);
          if (this.state.activeProfileId === p.id) this.state.activeProfileId = 'all';
          this.save();
          this.renderProfiles();
          this.renderDashboard();
          rerender();
          this.toast(`Removed ${p.name}`);
        };
        row.appendChild(del);
      }
      list.appendChild(row);
    });

    const addMember = () => {
      const nameInput = el.querySelector('#prof-name');
      const name = nameInput.value.trim();
      if (!name) return this.toast('Enter a family member name');
      this.state.profiles.push({
        id: uid('p'),
        name,
        emoji: el.querySelector('#prof-emoji').value.trim() || '🙂',
        color: el.querySelector('#prof-color').value
      });
      this.save();
      this.renderProfiles();
      this.renderDashboard();
      rerender();
      this.toast(`Added ${name} to family profiles`);
    };

    el.querySelector('#prof-add').onclick = addMember;
    el.querySelector('#prof-name').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') addMember();
    });
  }

  renderSmartHomeSettings(el, rerender) {
    const ha = this.state.settings.homeAssistant;
    el.innerHTML = `
      <label class="form-row" style="cursor:pointer">
        <input type="checkbox" id="ha-demo" ${ha.demoMode ? 'checked' : ''} />
        <span><strong>Demo Mode</strong> (interactive simulated devices until you pair Home Assistant)</span>
      </label>
      <div class="form-row">
        <div class="form-group" style="flex:1">
          <label>Home Assistant Local URL</label>
          <input class="input-field" id="ha-url" placeholder="http://homeassistant.local:8123" value="${escapeHtml(ha.url || '')}" />
        </div>
        <div class="form-group" style="flex:1">
          <label>Long-Lived Access Token</label>
          <input class="input-field" id="ha-token" type="password" placeholder="eyJhbGci..." value="${escapeHtml(ha.token || '')}" />
        </div>
      </div>
      <div class="form-row" style="justify-content:flex-end">
        <button class="pill-btn primary-btn" id="ha-save">Save HA Connection</button>
      </div>
      <hr style="border:none;border-top:1px solid var(--border);margin:4px 0" />
      <div style="font-weight:750">Controlled Entities</div>
      <div class="checklist" id="ha-ent-list"></div>
      <div class="form-row">
        <input class="input-field" id="ha-e-id" placeholder="entity_id (e.g. light.office)" style="flex:1" />
        <input class="input-field" id="ha-e-name" placeholder="Label (e.g. Office Lamp)" style="flex:1" />
        <input class="input-field" id="ha-e-icon" value="💡" style="flex:0 0 56px;text-align:center" />
        <button class="pill-btn primary-btn" id="ha-e-add">Add</button>
      </div>
    `;

    const list = el.querySelector('#ha-ent-list');
    (ha.entities || []).forEach((ent) => {
      const row = document.createElement('div');
      row.className = 'check-item';
      row.innerHTML = `
        <span>${ent.icon || '💡'}</span>
        <span class="check-text">${escapeHtml(ent.name)} <small style="color:var(--text-muted)">(${escapeHtml(ent.id)})</small></span>
      `;
      const del = document.createElement('button');
      del.className = 'card-mini-btn';
      del.textContent = '✕';
      del.onclick = () => {
        ha.entities = ha.entities.filter((x) => x.id !== ent.id);
        this.save();
        this.renderDashboard();
        rerender();
      };
      row.appendChild(del);
      list.appendChild(row);
    });

    el.querySelector('#ha-save').onclick = () => {
      ha.demoMode = el.querySelector('#ha-demo').checked;
      ha.url = el.querySelector('#ha-url').value.trim();
      ha.token = el.querySelector('#ha-token').value.trim();
      this.save();
      this.renderDashboard();
      this.toast('Home Assistant settings saved');
    };

    el.querySelector('#ha-e-add').onclick = () => {
      const id = el.querySelector('#ha-e-id').value.trim();
      const name = el.querySelector('#ha-e-name').value.trim() || id;
      if (!id) return;
      ha.entities.push({
        id,
        name,
        icon: el.querySelector('#ha-e-icon').value.trim() || '💡',
        state: 'off',
        domain: id.split('.')[0] || 'switch'
      });
      this.save();
      this.renderDashboard();
      rerender();
    };
  }

  // ---- Modal & Toast Helpers ----
  openModal(title, builderFn, opts = {}) {
    const backdrop = document.getElementById('modal-backdrop');
    const sheet = document.getElementById('modal-sheet');
    document.getElementById('modal-title').textContent = title;
    const body = document.getElementById('modal-body');
    body.innerHTML = '';
    sheet.classList.toggle('fullscreen-sheet', !!opts.fullscreen);
    this.modalOnClose = opts.onClose || null;
    builderFn(body);
    backdrop.classList.remove('hidden');
  }

  closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
    if (this.modalOnClose) {
      const cb = this.modalOnClose;
      this.modalOnClose = null;
      cb();
    }
  }

  toast(message) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }
}

function escapeHtml(str = '') {
  return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const app = new DockyDroidApp();
app.init();
