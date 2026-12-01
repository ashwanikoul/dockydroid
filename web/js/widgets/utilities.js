// ============================================================================
// DockyDroid — Utility & Fun Widgets:
// Countdown, Kitchen Timer, Smart Home (Home Assistant), Photos, Trivia, Mirror
// ============================================================================

import { uid } from '../state.js';

// ---- 1. Countdown ----
export function renderCountdownWidget(card, bodyEl, headerActionsEl, ctx) {
  card.config = {
    label: 'Big Event 🎉',
    targetDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    ...card.config
  };

  headerActionsEl.innerHTML = '';
  const editBtn = document.createElement('button');
  editBtn.className = 'card-mini-btn';
  editBtn.textContent = 'Edit';
  editBtn.onclick = () => {
    ctx.openModal('Edit Countdown', (body) => {
      body.innerHTML = `
        <div class="form-group">
          <label>Event Label</label>
          <input class="input-field" id="cd-label" value="${escapeHtml(card.config.label)}" />
        </div>
        <div class="form-group">
          <label>Target Date</label>
          <input class="input-field" id="cd-date" type="date" value="${card.config.targetDate}" />
        </div>
        <div class="form-row" style="justify-content:flex-end">
          <button class="pill-btn primary-btn" id="cd-save">Save</button>
        </div>
      `;
      body.querySelector('#cd-save').onclick = () => {
        card.config.label = body.querySelector('#cd-label').value.trim() || 'Countdown';
        card.config.targetDate = body.querySelector('#cd-date').value || card.config.targetDate;
        ctx.closeModal();
        ctx.saveAndRender();
      };
    });
  };
  headerActionsEl.appendChild(editBtn);

  bodyEl.innerHTML = '';
  const hero = document.createElement('div');
  hero.className = 'countdown-hero';
  bodyEl.appendChild(hero);

  const update = () => {
    const target = new Date(`${card.config.targetDate}T00:00:00`).getTime();
    const diff = Math.max(0, target - Date.now());
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);

    hero.innerHTML = `
      <div style="font-weight:750;font-size:1.02rem">${escapeHtml(card.config.label)}</div>
      <div class="countdown-boxes">
        <div class="cd-box"><div class="cd-num">${days}</div><div class="cd-unit">Days</div></div>
        <div class="cd-box"><div class="cd-num">${hours}</div><div class="cd-unit">Hours</div></div>
        <div class="cd-box"><div class="cd-num">${mins}</div><div class="cd-unit">Mins</div></div>
      </div>
      <div style="font-size:0.78rem;color:var(--text-muted)">${card.config.targetDate}</div>
    `;
  };
  update();
  const id = setInterval(update, 30000);
  ctx.registerCleanup(() => clearInterval(id));
}

// ---- 2. Kitchen / Activity Timer ----
const timerStore = new Map();

function playChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ac = new AudioCtx();
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.18, ac.currentTime + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + i * 0.16 + 0.45);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(ac.currentTime + i * 0.16);
      osc.stop(ac.currentTime + i * 0.16 + 0.5);
    });
  } catch {
    // Ignore audio block
  }
}

export function renderTimerWidget(card, bodyEl, headerActionsEl, ctx) {
  headerActionsEl.innerHTML = '';
  bodyEl.innerHTML = '';

  if (!timerStore.has(card.id)) {
    timerStore.set(card.id, { remainingSec: 300, running: false, endAt: 0 });
  }
  const st = timerStore.get(card.id);

  const wrap = document.createElement('div');
  wrap.className = 'timer-wrap';

  const display = document.createElement('div');
  display.className = 'timer-display';

  const presets = document.createElement('div');
  presets.className = 'timer-presets';
  [1, 5, 10, 15, 30].forEach((mins) => {
    const b = document.createElement('button');
    b.className = 'card-mini-btn';
    b.textContent = `${mins}m`;
    b.onclick = () => {
      st.running = false;
      st.remainingSec = mins * 60;
      draw();
    };
    presets.appendChild(b);
  });

  const controls = document.createElement('div');
  controls.className = 'form-row';
  const startBtn = document.createElement('button');
  startBtn.className = 'pill-btn primary-btn';
  const resetBtn = document.createElement('button');
  resetBtn.className = 'pill-btn';
  resetBtn.textContent = 'Reset';

  controls.append(startBtn, resetBtn);
  wrap.append(display, presets, controls);
  bodyEl.appendChild(wrap);

  function fmt(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function draw() {
    if (st.running) {
      st.remainingSec = Math.max(0, (st.endAt - Date.now()) / 1000);
      if (st.remainingSec <= 0) {
        st.running = false;
        playChime();
        ctx.toast(`⏱️ ${card.title || 'Kitchen Timer'} finished!`);
      }
    }
    display.textContent = fmt(st.remainingSec);
    startBtn.textContent = st.running ? 'Pause' : 'Start';
  }

  startBtn.onclick = () => {
    if (st.running) {
      st.remainingSec = Math.max(0, (st.endAt - Date.now()) / 1000);
      st.running = false;
    } else {
      if (st.remainingSec <= 0) st.remainingSec = 300;
      st.endAt = Date.now() + st.remainingSec * 1000;
      st.running = true;
    }
    draw();
  };

  resetBtn.onclick = () => {
    st.running = false;
    st.remainingSec = 300;
    draw();
  };

  draw();
  const id = setInterval(() => {
    if (st.running) draw();
  }, 500);
  ctx.registerCleanup(() => clearInterval(id));
}

// ---- 3. Smart Home (Home Assistant) ----
export function renderSmartHomeWidget(card, bodyEl, headerActionsEl, ctx) {
  const ha = ctx.state.settings.homeAssistant;
  headerActionsEl.innerHTML = '';

  const cfgBtn = document.createElement('button');
  cfgBtn.className = 'card-mini-btn';
  cfgBtn.textContent = ha.demoMode ? 'Demo' : 'HA Live';
  cfgBtn.onclick = () => ctx.openSettings('smarthome');
  headerActionsEl.appendChild(cfgBtn);

  bodyEl.innerHTML = '';
  const grid = document.createElement('div');
  grid.className = 'ha-grid';

  (ha.entities || []).forEach((ent) => {
    const tile = document.createElement('button');
    tile.className = `ha-tile ${ent.state === 'on' ? 'on' : ''}`;
    tile.innerHTML = `
      <span class="ha-tile-icon">${ent.icon || '💡'}</span>
      <div>
        <div class="ha-tile-name">${escapeHtml(ent.name)}</div>
        <div class="ha-tile-state">${ent.state === 'on' ? 'On' : 'Off'}</div>
      </div>
    `;
    tile.onclick = async () => {
      const nextState = ent.state === 'on' ? 'off' : 'on';
      ent.state = nextState;
      ctx.saveAndRender();

      if (!ha.demoMode && ha.url && ha.token) {
        try {
          const domain = ent.domain || ent.id.split('.')[0] || 'homeassistant';
          const service = nextState === 'on' ? 'turn_on' : 'turn_off';
          if (ctx.storage.mode === 'nas') {
            await fetch(`${ctx.storage.getNasBase(ctx.state)}/api/ha-proxy`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                haUrl: ha.url,
                token: ha.token,
                path: `/api/services/${domain}/${service}`,
                payload: { entity_id: ent.id }
              })
            });
          } else {
            await fetch(`${ha.url.replace(/\/+$/, '')}/api/services/${domain}/${service}`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${ha.token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ entity_id: ent.id })
            });
          }
          ctx.toast(`${ent.name} turned ${nextState}`);
        } catch {
          ctx.toast(`Could not reach Home Assistant (check URL/CORS or use NAS proxy)`);
        }
      }
    };
    grid.appendChild(tile);
  });

  bodyEl.appendChild(grid);
}

// ---- 4. Photo Frame Slideshow (Google Photos, Amazon Photos, iCloud, NAS & Uploads) ----
const PHOTO_PROVIDERS = {
  google: {
    label: 'Google Photos',
    icon: '🌈',
    placeholder: 'https://photos.app.goo.gl/...',
    tip: 'In Google Photos: open an album → Share → Create link, then paste the shared URL here.'
  },
  amazon: {
    label: 'Amazon Photos',
    icon: '📦',
    placeholder: 'https://www.amazon.com/photos/shared/...',
    tip: 'In Amazon Photos: open an album → Share → Get Link (make sure sharing is active), then paste it here.'
  },
  icloud: {
    label: 'iCloud Photos',
    icon: '☁️',
    placeholder: 'https://www.icloud.com/sharedalbum/#...',
    tip: 'In Apple Photos: open a Shared Album → People → turn ON "Public Website" → copy the icloud.com/sharedalbum/#... link.'
  }
};

export function renderPhotosWidget(card, bodyEl, headerActionsEl, ctx) {
  headerActionsEl.innerHTML = '';

  const addBtn = document.createElement('button');
  addBtn.className = 'card-mini-btn';
  addBtn.textContent = '+ Sources';
  addBtn.title = 'Connect Google Photos, Amazon Photos, iCloud Photos, or upload';
  addBtn.onclick = () => openPhotoSourcesModal(ctx);
  headerActionsEl.appendChild(addBtn);

  bodyEl.innerHTML = '';

  const cloud = ctx.runtime.cloudPhotos || [];
  const nas = ctx.runtime.nasPhotos || [];
  const manual = ctx.state.photos || [];
  const hasRealPhotos = cloud.length > 0 || nas.length > 0 || manual.some((p) => !p.placeholder && p.id !== 'ph1' && p.id !== 'ph2');
  const filteredManual = hasRealPhotos
    ? manual.filter((p) => !p.placeholder && p.id !== 'ph1' && p.id !== 'ph2')
    : manual;

  const photos = [...cloud, ...nas, ...filteredManual];
  if (!photos.length) {
    bodyEl.innerHTML = '<div class="empty-state">No photos yet. Tap <strong>+ Sources</strong> to connect Google Photos, Amazon Photos, iCloud Photos, or upload images.</div>';
    return;
  }

  let idx = 0;
  let paused = false;
  const frame = document.createElement('div');
  frame.className = 'photo-frame';
  const img = document.createElement('img');
  img.referrerPolicy = 'no-referrer';
  const cap = document.createElement('div');
  cap.className = 'photo-caption';

  const show = () => {
    const p = photos[idx % photos.length];
    img.src = p.url;
    img.alt = p.caption || 'Family Photo';
    const provIcon = p.provider && PHOTO_PROVIDERS[p.provider] ? `${PHOTO_PROVIDERS[p.provider].icon} ` : '';
    cap.innerHTML = `<span>${provIcon}${escapeHtml(p.caption || 'Family Memories')}</span><span>${paused ? '⏸ ' : ''}${(idx % photos.length) + 1}/${photos.length}</span>`;
  };

  img.onerror = () => {
    if (photos.length > 1) {
      idx = (idx + 1) % photos.length;
      show();
    }
  };

  frame.onclick = () => {
    idx = (idx + 1) % photos.length;
    show();
  };

  const pauseBtn = document.createElement('button');
  pauseBtn.className = 'card-mini-btn';
  pauseBtn.textContent = '⏸';
  pauseBtn.title = 'Pause / Resume slideshow';
  pauseBtn.onclick = () => {
    paused = !paused;
    pauseBtn.textContent = paused ? '▶' : '⏸';
    show();
  };
  headerActionsEl.prepend(pauseBtn);

  frame.append(img, cap);
  bodyEl.appendChild(frame);
  show();

  const sec = Math.max(4, card.config?.intervalSec || 10);
  const timer = setInterval(() => {
    if (paused) return;
    idx = (idx + 1) % photos.length;
    show();
  }, sec * 1000);
  ctx.registerCleanup(() => clearInterval(timer));
}

function openPhotoSourcesModal(ctx) {
  let activeTab = 'albums';
  if (!Array.isArray(ctx.state.photoAlbums)) ctx.state.photoAlbums = [];

  ctx.openModal('Photo Slideshow Sources', (body) => {
    const renderTab = () => {
      body.innerHTML = '';
      const tabs = document.createElement('div');
      tabs.className = 'tabs-row';
      [
        ['albums', '☁️ Google / Amazon / iCloud Albums'],
        ['manual', '🖼️ Upload / Image URL']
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

      if (activeTab === 'albums') {
        renderCloudAlbumsTab(body, ctx, renderTab);
      } else {
        renderManualPhotosTab(body, ctx, renderTab);
      }
    };
    renderTab();
  });
}

function renderCloudAlbumsTab(body, ctx, rerender) {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '12px';

  const modeNote =
    ctx.storage.mode === 'nas' || ctx.storage.mode === 'gas'
      ? ''
      : `<div class="info-box" style="border-color:var(--warning)">Note: Live cloud album fetching requires your <strong>Synology/Linux NAS</strong> or <strong>Google Apps Script</strong> backend to bypass browser CORS.</div>`;

  wrap.innerHTML = `
    ${modeNote}
    <div class="info-box" id="album-tip">${PHOTO_PROVIDERS.google.tip}</div>
    <div class="form-row">
      <div class="form-group" style="flex:0 0 180px">
        <label>Photo Service</label>
        <select class="input-field" id="alb-provider">
          <option value="google">🌈 Google Photos</option>
          <option value="amazon">📦 Amazon Photos</option>
          <option value="icloud">☁️ iCloud Photos</option>
        </select>
      </div>
      <div class="form-group" style="flex:1">
        <label>Album Label (optional)</label>
        <input class="input-field" id="alb-name" placeholder="e.g. Family Vacation, Kids 2026" />
      </div>
    </div>
    <div class="form-row">
      <input class="input-field" id="alb-url" placeholder="${PHOTO_PROVIDERS.google.placeholder}" style="flex:1" />
      <button class="pill-btn primary-btn" id="alb-add">Connect Album</button>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center">
      <strong>Connected Cloud Albums</strong>
      <button class="card-mini-btn" id="alb-refresh">🔄 Refresh All</button>
    </div>
    <div class="checklist" id="alb-list"></div>
  `;

  const provSel = wrap.querySelector('#alb-provider');
  const urlInp = wrap.querySelector('#alb-url');
  const tipBox = wrap.querySelector('#album-tip');

  provSel.onchange = () => {
    const info = PHOTO_PROVIDERS[provSel.value] || PHOTO_PROVIDERS.google;
    urlInp.placeholder = info.placeholder;
    tipBox.textContent = info.tip;
  };

  // Auto-detect provider when user pastes a link
  urlInp.addEventListener('input', () => {
    const v = urlInp.value.toLowerCase();
    if (v.includes('icloud.com')) provSel.value = 'icloud';
    else if (v.includes('amazon.')) provSel.value = 'amazon';
    else if (v.includes('photos.app.goo.gl') || v.includes('photos.google.com')) provSel.value = 'google';
    const info = PHOTO_PROVIDERS[provSel.value];
    if (info) tipBox.textContent = info.tip;
  });

  const listEl = wrap.querySelector('#alb-list');
  const albums = ctx.state.photoAlbums || [];
  if (!albums.length) {
    listEl.innerHTML = '<div class="empty-state">No cloud albums connected yet. Paste a shared link from Google Photos, Amazon Photos, or iCloud above!</div>';
  } else {
    albums.forEach((alb) => {
      const info = PHOTO_PROVIDERS[alb.provider] || PHOTO_PROVIDERS.google;
      const count = (ctx.runtime.cloudAlbumCounts && ctx.runtime.cloudAlbumCounts[alb.id]) || 0;
      const err = ctx.runtime.cloudAlbumErrors && ctx.runtime.cloudAlbumErrors[alb.id];
      const row = document.createElement('div');
      row.className = 'check-item';
      row.innerHTML = `
        <span style="font-size:1.15rem">${info.icon}</span>
        <div style="flex:1;min-width:0">
          <div style="font-weight:650">${escapeHtml(alb.name || info.label)} <span class="tag-pill">${count} photos</span></div>
          <div style="font-size:0.74rem;color:${err ? 'var(--danger)' : 'var(--text-muted)'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            ${err ? escapeHtml(err) : escapeHtml(alb.url)}
          </div>
        </div>
        <button class="card-mini-btn">${alb.enabled === false ? 'Off' : 'On'}</button>
      `;
      row.querySelector('.card-mini-btn').onclick = async () => {
        alb.enabled = alb.enabled === false;
        ctx.save();
        await ctx.refreshCloudPhotoAlbums(false);
        rerender();
      };
      const del = document.createElement('button');
      del.className = 'card-mini-btn';
      del.textContent = '✕';
      del.onclick = async () => {
        ctx.state.photoAlbums = ctx.state.photoAlbums.filter((x) => x.id !== alb.id);
        ctx.save();
        await ctx.refreshCloudPhotoAlbums(false);
        rerender();
        ctx.toast('Removed photo album');
      };
      row.appendChild(del);
      listEl.appendChild(row);
    });
  }

  wrap.querySelector('#alb-add').onclick = async () => {
    const provider = provSel.value;
    const url = urlInp.value.trim();
    const name = wrap.querySelector('#alb-name').value.trim() || PHOTO_PROVIDERS[provider].label;
    if (!url || !/^https?:\/\//i.test(url)) {
      return ctx.toast('Please paste a valid https:// shared album URL');
    }
    const newAlb = { id: uid('alb'), provider, name, url, enabled: true };
    ctx.state.photoAlbums.push(newAlb);
    ctx.save();
    ctx.toast(`Connecting ${name}…`);
    await ctx.refreshCloudPhotoAlbums(true);
    const err = ctx.runtime.cloudAlbumErrors?.[newAlb.id];
    const cnt = ctx.runtime.cloudAlbumCounts?.[newAlb.id] || 0;
    if (err) ctx.toast(`Album added (warning: ${err})`);
    else ctx.toast(`Connected ${name} (${cnt} photos)!`);
    rerender();
  };

  wrap.querySelector('#alb-refresh').onclick = async () => {
    ctx.toast('Refreshing cloud photo albums…');
    await ctx.refreshCloudPhotoAlbums(true);
    rerender();
  };

  body.appendChild(wrap);
}

function renderManualPhotosTab(body, ctx, rerender) {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '12px';

  wrap.innerHTML = `
    <div class="form-group">
      <label>Upload from Tablet / Computer (auto-resized for fast sync)</label>
      <input class="input-field" id="ph-file" type="file" accept="image/*" style="padding:6px" />
    </div>
    <div class="form-group">
      <label>Or paste a direct Image URL</label>
      <input class="input-field" id="ph-url" placeholder="https://example.com/family.jpg" />
    </div>
    <div class="form-group">
      <label>Caption</label>
      <input class="input-field" id="ph-cap" placeholder="Summer Vacation 2026" />
    </div>
    <div class="form-row" style="justify-content:flex-end">
      <button class="pill-btn primary-btn" id="ph-save">Add to Slideshow</button>
    </div>
    <div class="checklist" id="ph-manual-list"></div>
  `;

  const listEl = wrap.querySelector('#ph-manual-list');
  (ctx.state.photos || []).forEach((p) => {
    const row = document.createElement('div');
    row.className = 'check-item';
    row.innerHTML = `<span class="check-text">${escapeHtml(p.caption || 'Photo')}</span>`;
    const del = document.createElement('button');
    del.className = 'card-mini-btn';
    del.textContent = '✕';
    del.onclick = () => {
      ctx.state.photos = ctx.state.photos.filter((x) => x.id !== p.id);
      ctx.saveAndRender();
      rerender();
    };
    row.appendChild(del);
    listEl.appendChild(row);
  });

  wrap.querySelector('#ph-save').onclick = async () => {
    const file = wrap.querySelector('#ph-file').files?.[0];
    const urlVal = wrap.querySelector('#ph-url').value.trim();
    const caption = wrap.querySelector('#ph-cap').value.trim() || 'Family Photo';

    if (file) {
      const dataUrl = await compressImage(file, 900);
      ctx.state.photos.unshift({ id: uid('ph'), url: dataUrl, caption });
      ctx.saveAndRender();
      rerender();
      ctx.toast('Photo added!');
    } else if (urlVal) {
      ctx.state.photos.unshift({ id: uid('ph'), url: urlVal, caption });
      ctx.saveAndRender();
      rerender();
      ctx.toast('Photo URL added!');
    } else {
      ctx.toast('Choose a photo file or enter a URL');
    }
  };

  body.appendChild(wrap);
}

function compressImage(file, maxDim) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ---- 5. Daily Family Trivia ----
const TRIVIA_BANK = [
  { q: 'Which planet in our solar system has the most moons?', opts: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'], ans: 1 },
  { q: 'What is the only mammal capable of true sustained flight?', opts: ['Flying Squirrel', 'Sugar Glider', 'Bat', 'Colugo'], ans: 2 },
  { q: 'How many hearts does an octopus have?', opts: ['1', '2', '3', '4'], ans: 2 },
  { q: 'Which country invented paper?', opts: ['Egypt', 'Greece', 'China', 'India'], ans: 2 },
  { q: 'What is the hardest naturally occurring substance on Earth?', opts: ['Quartz', 'Diamond', 'Titanium', 'Obsidian'], ans: 1 },
  { q: 'Which ocean is the deepest on Earth?', opts: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], ans: 3 },
  { q: 'What gas do plants primarily absorb from the air for photosynthesis?', opts: ['Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Helium'], ans: 2 },
  { q: 'Which animal has fingerprints almost identical to humans?', opts: ['Koala', 'Dolphin', 'Panda', 'Otter'], ans: 0 },
  { q: 'In what year did the first Linux kernel release?', opts: ['1985', '1991', '1995', '2001'], ans: 1 },
  { q: 'What is the fastest land animal in the world?', opts: ['Pronghorn', 'Cheetah', 'Greyhound', 'Ostrich'], ans: 1 },
  { q: 'How many bones does an adult human body have?', opts: ['186', '206', '226', '256'], ans: 1 },
  { q: 'Which continent has the most countries?', opts: ['Asia', 'Europe', 'Africa', 'South America'], ans: 2 }
];

let triviaIndex = new Date().getDate() % TRIVIA_BANK.length;
let triviaScore = 0;

export function renderTriviaWidget(card, bodyEl, headerActionsEl, ctx) {
  headerActionsEl.innerHTML = '';
  const scoreBadge = document.createElement('span');
  scoreBadge.className = 'tag-pill';
  scoreBadge.textContent = `Score: ${triviaScore}`;

  const nextBtn = document.createElement('button');
  nextBtn.className = 'card-mini-btn';
  nextBtn.textContent = 'Next →';
  nextBtn.onclick = () => {
    triviaIndex = (triviaIndex + 1) % TRIVIA_BANK.length;
    renderTriviaWidget(card, bodyEl, headerActionsEl, ctx);
  };
  headerActionsEl.append(scoreBadge, nextBtn);

  const item = TRIVIA_BANK[triviaIndex];
  bodyEl.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'trivia-card-body';

  const qEl = document.createElement('div');
  qEl.className = 'trivia-q';
  qEl.textContent = item.q;

  const optsEl = document.createElement('div');
  optsEl.className = 'trivia-options';
  let answered = false;

  item.opts.forEach((opt, i) => {
    const b = document.createElement('button');
    b.className = 'trivia-opt';
    b.textContent = opt;
    b.onclick = () => {
      if (answered) return;
      answered = true;
      if (i === item.ans) {
        b.classList.add('correct');
        triviaScore++;
        scoreBadge.textContent = `Score: ${triviaScore}`;
        ctx.toast('🎉 Correct!');
      } else {
        b.classList.add('wrong');
        optsEl.children[item.ans]?.classList.add('correct');
      }
    };
    optsEl.appendChild(b);
  });

  wrap.append(qEl, optsEl);
  bodyEl.appendChild(wrap);
}

// ---- 6. Front Camera Mirror ----
export function renderMirrorWidget(card, bodyEl, headerActionsEl, ctx) {
  headerActionsEl.innerHTML = '';
  bodyEl.innerHTML = '';

  let stream = null;
  const box = document.createElement('div');
  box.className = 'mirror-box';

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  };
  ctx.registerCleanup(stopCamera);

  const showIdle = () => {
    stopCamera();
    headerActionsEl.innerHTML = '';
    box.innerHTML = `
      <div style="font-size:2rem">🪞</div>
      <div style="font-size:0.85rem;opacity:0.85">Camera stays off for privacy until you tap below.</div>
      <button class="pill-btn primary-btn" id="mirror-on">Turn On Mirror</button>
    `;
    box.querySelector('#mirror-on').onclick = startCamera;
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      ctx.toast('Camera requires HTTPS or localhost');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      box.innerHTML = '';
      const video = document.createElement('video');
      video.autoplay = true;
      video.playsInline = true;
      video.muted = true;
      video.srcObject = stream;
      box.appendChild(video);

      headerActionsEl.innerHTML = '';
      const snapBtn = document.createElement('button');
      snapBtn.className = 'card-mini-btn';
      snapBtn.textContent = '📸 Snap';
      snapBtn.onclick = () => {
        const c = document.createElement('canvas');
        c.width = video.videoWidth || 640;
        c.height = video.videoHeight || 480;
        const g = c.getContext('2d');
        g.translate(c.width, 0);
        g.scale(-1, 1);
        g.drawImage(video, 0, 0, c.width, c.height);
        const a = document.createElement('a');
        a.download = `dockydroid-selfie-${Date.now()}.png`;
        a.href = c.toDataURL('image/png');
        a.click();
        ctx.toast('Selfie saved!');
      };

      const offBtn = document.createElement('button');
      offBtn.className = 'card-mini-btn';
      offBtn.textContent = 'Off';
      offBtn.onclick = showIdle;

      headerActionsEl.append(snapBtn, offBtn);
    } catch {
      ctx.toast('Camera permission denied or unavailable');
    }
  };

  bodyEl.appendChild(box);
  showIdle();
}

function escapeHtml(str = '') {
  return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
