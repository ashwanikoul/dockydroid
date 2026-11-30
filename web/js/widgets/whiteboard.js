// ============================================================================
// DockyDroid — Freeform Pen & Touch Whiteboard Card
// Supports Samsung S Pen / USI Stylus Pressure, Palm Rejection (Pen-Only Mode),
// Finger Drawing, Highlighter, Eraser, Undo, Paper Backgrounds & Fullscreen.
// ============================================================================

const INK_COLORS = ['#111827', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea', '#ffffff'];
const PAPER_MODES = [
  { id: 'dots', label: 'Dot Grid' },
  { id: 'ruled', label: 'Ruled' },
  { id: 'blank', label: 'Blank' },
  { id: 'dark', label: 'Chalk' }
];
const STROKE_SIZES = [
  { label: 'Fine', px: 2.5 },
  { label: 'Med', px: 5 },
  { label: 'Bold', px: 10 }
];

export function renderWhiteboardWidget(card, bodyEl, headerActionsEl, ctx) {
  card.config = {
    paper: 'dots',
    penOnly: false,
    dataUrl: '',
    ...card.config
  };

  headerActionsEl.innerHTML = '';
  const expandBtn = document.createElement('button');
  expandBtn.className = 'card-mini-btn';
  expandBtn.textContent = '⛶ Full';
  expandBtn.title = 'Open fullscreen ink pad';
  expandBtn.onclick = () => openFullscreenWhiteboard(card, ctx);
  headerActionsEl.appendChild(expandBtn);

  bodyEl.innerHTML = '';
  mountInkPad(card, bodyEl, ctx, false);
}

function mountInkPad(card, container, ctx, isFullscreen) {
  const wrap = document.createElement('div');
  wrap.className = 'whiteboard-wrap';

  let tool = 'pen'; // pen | highlighter | eraser
  let color = card.config.paper === 'dark' ? '#ffffff' : '#111827';
  let sizeIdx = 1;
  let penOnly = !!card.config.penOnly;
  const undoStack = [];

  // Toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'ink-toolbar';

  const toolBtns = {};
  [
    ['pen', '✏️ Pen'],
    ['highlighter', '🖍️ Hi'],
    ['eraser', '🧽 Erase']
  ].forEach(([id, label]) => {
    const b = document.createElement('button');
    b.className = `card-mini-btn ${tool === id ? 'active' : ''}`;
    b.textContent = label;
    b.onclick = () => {
      tool = id;
      Object.entries(toolBtns).forEach(([k, el]) => el.classList.toggle('active', k === id));
    };
    toolBtns[id] = b;
    toolbar.appendChild(b);
  });

  // Swatches
  const swatches = document.createElement('div');
  swatches.className = 'ink-swatches';
  const swatchEls = [];
  INK_COLORS.forEach((hex) => {
    const sw = document.createElement('button');
    sw.className = `ink-swatch ${color === hex ? 'active' : ''}`;
    sw.style.background = hex;
    if (hex === '#ffffff') sw.style.boxShadow = 'inset 0 0 0 1px #cbd5e1';
    sw.title = hex;
    sw.onclick = () => {
      color = hex;
      if (tool === 'eraser') {
        tool = 'pen';
        Object.entries(toolBtns).forEach(([k, el]) => el.classList.toggle('active', k === 'pen'));
      }
      swatchEls.forEach((el) => el.classList.toggle('active', el === sw));
    };
    swatchEls.push(sw);
    swatches.appendChild(sw);
  });
  toolbar.appendChild(swatches);

  // Stroke size cycle
  const sizeBtn = document.createElement('button');
  sizeBtn.className = 'card-mini-btn';
  sizeBtn.textContent = STROKE_SIZES[sizeIdx].label;
  sizeBtn.title = 'Cycle brush thickness';
  sizeBtn.onclick = () => {
    sizeIdx = (sizeIdx + 1) % STROKE_SIZES.length;
    sizeBtn.textContent = STROKE_SIZES[sizeIdx].label;
  };
  toolbar.appendChild(sizeBtn);

  // Palm rejection / Pen-only toggle
  const palmBtn = document.createElement('button');
  palmBtn.className = `card-mini-btn ${penOnly ? 'active' : ''}`;
  palmBtn.textContent = penOnly ? '🖊️ Pen Only' : '👆 Pen+Touch';
  palmBtn.title = 'Toggle Palm Rejection (stylus-only input)';
  palmBtn.onclick = () => {
    penOnly = !penOnly;
    card.config.penOnly = penOnly;
    palmBtn.classList.toggle('active', penOnly);
    palmBtn.textContent = penOnly ? '🖊️ Pen Only' : '👆 Pen+Touch';
    badge.textContent = penOnly ? 'Palm Rejection ON (Stylus)' : 'Pen & Finger Ready';
    ctx.save();
  };
  toolbar.appendChild(palmBtn);

  // Paper style cycle
  const paperBtn = document.createElement('button');
  paperBtn.className = 'card-mini-btn';
  const currentPaperLabel = () => PAPER_MODES.find((p) => p.id === card.config.paper)?.label || 'Dots';
  paperBtn.textContent = `📄 ${currentPaperLabel()}`;
  paperBtn.onclick = () => {
    const idx = PAPER_MODES.findIndex((p) => p.id === card.config.paper);
    const next = PAPER_MODES[(idx + 1) % PAPER_MODES.length];
    card.config.paper = next.id;
    paperBtn.textContent = `📄 ${next.label}`;
    applyPaperClass();
    ctx.save();
  };
  toolbar.appendChild(paperBtn);

  // Undo
  const undoBtn = document.createElement('button');
  undoBtn.className = 'card-mini-btn';
  undoBtn.textContent = '↩️';
  undoBtn.title = 'Undo last stroke';
  toolbar.appendChild(undoBtn);

  // Export PNG
  const exportBtn = document.createElement('button');
  exportBtn.className = 'card-mini-btn';
  exportBtn.textContent = '💾';
  exportBtn.title = 'Save sketch as PNG';
  toolbar.appendChild(exportBtn);

  // Clear
  const clearBtn = document.createElement('button');
  clearBtn.className = 'card-mini-btn';
  clearBtn.textContent = '🗑️';
  clearBtn.title = 'Clear pad';
  toolbar.appendChild(clearBtn);

  // Canvas Container
  const box = document.createElement('div');
  box.className = 'ink-canvas-box';
  if (isFullscreen) box.style.minHeight = '65vh';

  const applyPaperClass = () => {
    box.classList.remove('paper-dots', 'paper-ruled', 'paper-dark');
    if (card.config.paper === 'dots') box.classList.add('paper-dots');
    else if (card.config.paper === 'ruled') box.classList.add('paper-ruled');
    else if (card.config.paper === 'dark') box.classList.add('paper-dark');
  };
  applyPaperClass();

  const canvas = document.createElement('canvas');
  canvas.className = 'ink-canvas';
  const badge = document.createElement('div');
  badge.className = 'ink-badge';
  badge.textContent = penOnly ? 'Palm Rejection ON (Stylus)' : 'Pen & Finger Ready';

  box.append(canvas, badge);
  wrap.append(toolbar, box);
  container.appendChild(wrap);

  // HiDPI canvas initialization
  const context = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  function initCanvasSize() {
    const rect = box.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || 500));
    const h = Math.max(180, Math.round(rect.height || 300));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.lineCap = 'round';
    context.lineJoin = 'round';

    if (card.config.dataUrl) {
      const img = new Image();
      img.onload = () => {
        context.drawImage(img, 0, 0, w, h);
      };
      img.src = card.config.dataUrl;
    }
  }

  requestAnimationFrame(initCanvasSize);

  let drawing = false;
  let activePointerId = null;
  let lastPt = null;
  let midPt = null;

  function pushUndo() {
    try {
      undoStack.push(canvas.toDataURL('image/png'));
      if (undoStack.length > 20) undoStack.shift();
    } catch {
      // Ignore if canvas empty
    }
  }

  function getPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      pressure: e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5
    };
  }

  function persistInk() {
    try {
      card.config.dataUrl = canvas.toDataURL('image/png');
      ctx.save();
    } catch (err) {
      console.warn('Could not save ink:', err);
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (penOnly && e.pointerType === 'touch') return;
    if (drawing) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    pushUndo();
    drawing = true;
    activePointerId = e.pointerId;
    const pt = getPoint(e);
    lastPt = pt;
    midPt = pt;

    // Draw initial dot for taps/periods
    const baseWidth = STROKE_SIZES[sizeIdx].px;
    context.save();
    if (tool === 'eraser') {
      context.globalCompositeOperation = 'destination-out';
      context.fillStyle = '#000';
      context.beginPath();
      context.arc(pt.x, pt.y, baseWidth * 2.2, 0, Math.PI * 2);
      context.fill();
    } else {
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = tool === 'highlighter' ? 0.32 : 1;
      context.fillStyle = color;
      const r = (tool === 'highlighter' ? baseWidth * 2.6 : baseWidth * (0.65 + pt.pressure * 0.85)) / 2;
      context.beginPath();
      context.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drawing || e.pointerId !== activePointerId) return;
    e.preventDefault();
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const baseWidth = STROKE_SIZES[sizeIdx].px;

    context.save();
    if (tool === 'eraser') {
      context.globalCompositeOperation = 'destination-out';
      context.strokeStyle = '#000';
    } else {
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = tool === 'highlighter' ? 0.28 : 1;
      context.strokeStyle = color;
    }

    for (const ev of events) {
      const pt = getPoint(ev);
      const newMid = { x: (lastPt.x + pt.x) / 2, y: (lastPt.y + pt.y) / 2 };
      const width =
        tool === 'eraser'
          ? baseWidth * 4.5
          : tool === 'highlighter'
            ? baseWidth * 3.4
            : Math.max(1.2, baseWidth * (0.55 + pt.pressure * 1.1));

      context.lineWidth = width;
      context.beginPath();
      context.moveTo(midPt.x, midPt.y);
      context.quadraticCurveTo(lastPt.x, lastPt.y, newMid.x, newMid.y);
      context.stroke();

      lastPt = pt;
      midPt = newMid;
    }
    context.restore();
  });

  function endStroke(e) {
    if (!drawing || e.pointerId !== activePointerId) return;
    drawing = false;
    activePointerId = null;
    persistInk();
  }

  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  undoBtn.onclick = () => {
    const prev = undoStack.pop();
    const rect = box.getBoundingClientRect();
    context.clearRect(0, 0, rect.width, rect.height);
    if (prev) {
      const img = new Image();
      img.onload = () => {
        context.drawImage(img, 0, 0, rect.width, rect.height);
        persistInk();
      };
      img.src = prev;
    } else {
      card.config.dataUrl = '';
      ctx.save();
    }
  };

  clearBtn.onclick = () => {
    pushUndo();
    const rect = box.getBoundingClientRect();
    context.clearRect(0, 0, rect.width, rect.height);
    card.config.dataUrl = '';
    ctx.save();
    ctx.toast('Sketch pad cleared');
  };

  exportBtn.onclick = () => {
    const a = document.createElement('a');
    a.download = `${(card.title || 'sketch').toLowerCase().replace(/\s+/g, '-')}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    ctx.toast('Saved PNG sketch');
  };
}

function openFullscreenWhiteboard(card, ctx) {
  ctx.openModal(
    `✍️ ${card.title || 'Freeform Ink Pad'}`,
    (body) => {
      mountInkPad(card, body, ctx, true);
    },
    { fullscreen: true, onClose: () => ctx.renderDashboard() }
  );
}
