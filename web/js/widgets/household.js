// ============================================================================
// DockyDroid — Household Widgets: Reminders, Chores, Groceries, Meals, Notes
// ============================================================================

import { uid } from '../state.js';

function getProfileBadge(ctx, profileId) {
  const p = ctx.state.profiles.find((x) => x.id === profileId);
  return p ? `${p.emoji} ${p.name}` : '🏠 All';
}

// ---- 1. Reminders ----
export function renderRemindersWidget(card, bodyEl, headerActionsEl, ctx) {
  const activeProfile = ctx.state.activeProfileId;
  headerActionsEl.innerHTML = '';

  const clearBtn = document.createElement('button');
  clearBtn.className = 'card-mini-btn';
  clearBtn.textContent = 'Clear Done';
  clearBtn.onclick = () => {
    ctx.state.reminders = ctx.state.reminders.filter((r) => !r.done);
    ctx.saveAndRender();
  };
  headerActionsEl.appendChild(clearBtn);

  bodyEl.innerHTML = '';

  // Quick Add
  const addRow = document.createElement('form');
  addRow.className = 'quick-add-row';
  addRow.innerHTML = `
    <input class="input-field" placeholder="Add a reminder…" required />
    <button class="pill-btn primary-btn" type="submit" style="height:36px">+</button>
  `;
  addRow.onsubmit = (e) => {
    e.preventDefault();
    const input = addRow.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    ctx.state.reminders.unshift({
      id: uid('rem'),
      text,
      done: false,
      profileId: activeProfile,
      time: 'Today'
    });
    ctx.saveAndRender();
  };
  bodyEl.appendChild(addRow);

  const items = ctx.state.reminders.filter(
    (r) => activeProfile === 'all' || r.profileId === 'all' || r.profileId === activeProfile
  );

  const list = document.createElement('div');
  list.className = 'checklist';
  if (!items.length) {
    list.innerHTML = '<div class="empty-state">All caught up!</div>';
  } else {
    items.forEach((item) => {
      const row = document.createElement('div');
      row.className = `check-item ${item.done ? 'done' : ''}`;
      row.innerHTML = `
        <button class="check-box" aria-label="Toggle">${item.done ? '✓' : ''}</button>
        <span class="check-text">${escapeHtml(item.text)}</span>
        <span class="tag-pill">${escapeHtml(getProfileBadge(ctx, item.profileId))}</span>
      `;
      row.querySelector('.check-box').onclick = () => {
        item.done = !item.done;
        ctx.saveAndRender();
      };
      const del = document.createElement('button');
      del.className = 'card-mini-btn';
      del.textContent = '✕';
      del.onclick = () => {
        ctx.state.reminders = ctx.state.reminders.filter((x) => x.id !== item.id);
        ctx.saveAndRender();
      };
      row.appendChild(del);
      list.appendChild(row);
    });
  }
  bodyEl.appendChild(list);
}

// ---- 2. Chores Tracker ----
export function renderChoresWidget(card, bodyEl, headerActionsEl, ctx) {
  const activeProfile = ctx.state.activeProfileId;
  headerActionsEl.innerHTML = '';

  const resetBtn = document.createElement('button');
  resetBtn.className = 'card-mini-btn';
  resetBtn.textContent = 'Reset';
  resetBtn.title = 'Uncheck all chores for a new day';
  resetBtn.onclick = () => {
    ctx.state.chores.forEach((c) => (c.done = false));
    ctx.saveAndRender();
    ctx.toast('Chores reset for a fresh start!');
  };
  headerActionsEl.appendChild(resetBtn);

  bodyEl.innerHTML = '';

  const items = ctx.state.chores.filter(
    (c) => activeProfile === 'all' || c.profileId === 'all' || c.profileId === activeProfile
  );
  const doneCount = items.filter((c) => c.done).length;
  const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;

  // Progress bar
  const progHeader = document.createElement('div');
  progHeader.className = 'agenda-day-label';
  progHeader.innerHTML = `<span>Progress</span><span>${doneCount}/${items.length} (${pct}%)</span>`;
  const track = document.createElement('div');
  track.className = 'progress-bar-track';
  track.innerHTML = `<div class="progress-bar-fill" style="width:${pct}%"></div>`;
  bodyEl.append(progHeader, track);

  // Add row
  const form = document.createElement('form');
  form.className = 'quick-add-row';
  const profOpts = ctx.state.profiles.map((p) => `<option value="${p.id}" ${p.id === activeProfile ? 'selected' : ''}>${p.emoji}</option>`).join('');
  form.innerHTML = `
    <input class="input-field" placeholder="Add chore…" required />
    <select class="input-field" style="flex:0 0 64px;padding:0 6px">${profOpts}</select>
    <button class="pill-btn primary-btn" type="submit" style="height:36px">+</button>
  `;
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = form.querySelector('input').value.trim();
    if (!text) return;
    ctx.state.chores.push({
      id: uid('ch'),
      text,
      done: false,
      profileId: form.querySelector('select').value,
      freq: 'Daily'
    });
    ctx.saveAndRender();
  };
  bodyEl.appendChild(form);

  const list = document.createElement('div');
  list.className = 'checklist';
  items.forEach((chore) => {
    const row = document.createElement('div');
    row.className = `check-item ${chore.done ? 'done' : ''}`;
    row.innerHTML = `
      <button class="check-box">${chore.done ? '✓' : ''}</button>
      <span class="check-text">${escapeHtml(chore.text)}</span>
      <span class="tag-pill">${escapeHtml(getProfileBadge(ctx, chore.profileId))}</span>
    `;
    row.querySelector('.check-box').onclick = () => {
      chore.done = !chore.done;
      ctx.saveAndRender();
    };
    const del = document.createElement('button');
    del.className = 'card-mini-btn';
    del.textContent = '✕';
    del.onclick = () => {
      ctx.state.chores = ctx.state.chores.filter((x) => x.id !== chore.id);
      ctx.saveAndRender();
    };
    row.appendChild(del);
    list.appendChild(row);
  });
  bodyEl.appendChild(list);
}

// ---- 3. Groceries List ----
export function renderGroceriesWidget(card, bodyEl, headerActionsEl, ctx) {
  headerActionsEl.innerHTML = '';
  const clearBtn = document.createElement('button');
  clearBtn.className = 'card-mini-btn';
  clearBtn.textContent = 'Clear Bought';
  clearBtn.onclick = () => {
    ctx.state.groceries = ctx.state.groceries.filter((g) => !g.done);
    ctx.saveAndRender();
  };
  headerActionsEl.appendChild(clearBtn);

  bodyEl.innerHTML = '';

  const form = document.createElement('form');
  form.className = 'quick-add-row';
  form.innerHTML = `
    <input class="input-field" placeholder="Add grocery item…" required />
    <button class="pill-btn primary-btn" type="submit" style="height:36px">+</button>
  `;
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = form.querySelector('input').value.trim();
    if (!text) return;
    ctx.state.groceries.unshift({ id: uid('gr'), text, done: false, aisle: 'General' });
    ctx.saveAndRender();
  };
  bodyEl.appendChild(form);

  const list = document.createElement('div');
  list.className = 'checklist';
  if (!ctx.state.groceries.length) {
    list.innerHTML = '<div class="empty-state">Shopping list is empty 🛒</div>';
  } else {
    ctx.state.groceries.forEach((item) => {
      const row = document.createElement('div');
      row.className = `check-item ${item.done ? 'done' : ''}`;
      row.innerHTML = `
        <button class="check-box">${item.done ? '✓' : ''}</button>
        <span class="check-text">${escapeHtml(item.text)}</span>
      `;
      row.querySelector('.check-box').onclick = () => {
        item.done = !item.done;
        ctx.saveAndRender();
      };
      const del = document.createElement('button');
      del.className = 'card-mini-btn';
      del.textContent = '✕';
      del.onclick = () => {
        ctx.state.groceries = ctx.state.groceries.filter((x) => x.id !== item.id);
        ctx.saveAndRender();
      };
      row.appendChild(del);
      list.appendChild(row);
    });
  }
  bodyEl.appendChild(list);
}

// ---- 4. Weekly Meal Planner ----
export function renderMealsWidget(card, bodyEl, headerActionsEl, ctx) {
  headerActionsEl.innerHTML = '';
  bodyEl.innerHTML = '';

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todayShort = dayNames[new Date().getDay()];

  const grid = document.createElement('div');
  grid.className = 'meals-grid';

  ctx.state.meals.forEach((entry) => {
    const row = document.createElement('div');
    row.className = `meal-row ${entry.day === todayShort ? 'today' : ''}`;
    row.innerHTML = `
      <div class="meal-day">${entry.day}</div>
      <div class="meal-inputs">
        <div class="meal-slot" title="Tap to edit meal">${escapeHtml(entry.meal || 'Tap to plan meal…')}</div>
      </div>
    `;
    const slot = row.querySelector('.meal-slot');
    slot.onclick = () => {
      const inp = document.createElement('input');
      inp.className = 'input-field';
      inp.style.height = '30px';
      inp.value = entry.meal || '';
      slot.replaceWith(inp);
      inp.focus();
      const commit = () => {
        entry.meal = inp.value.trim();
        ctx.saveAndRender();
      };
      inp.onblur = commit;
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') commit();
      };
    };
    grid.appendChild(row);
  });

  bodyEl.appendChild(grid);
}

// ---- 5. Family Sticky Notes ----
const NOTE_COLORS = ['#fef08a', '#bfdbfe', '#bbf7d0', '#fbcfe8', '#fed7aa'];

export function renderNotesWidget(card, bodyEl, headerActionsEl, ctx) {
  headerActionsEl.innerHTML = '';
  const addBtn = document.createElement('button');
  addBtn.className = 'card-mini-btn';
  addBtn.textContent = '+ Note';
  addBtn.onclick = () => {
    const color = NOTE_COLORS[ctx.state.notes.length % NOTE_COLORS.length];
    const prof = ctx.state.profiles.find((p) => p.id === ctx.state.activeProfileId);
    ctx.state.notes.unshift({
      id: uid('note'),
      text: '',
      color,
      author: prof ? prof.name : 'Family'
    });
    ctx.saveAndRender();
  };
  headerActionsEl.appendChild(addBtn);

  bodyEl.innerHTML = '';
  const grid = document.createElement('div');
  grid.className = 'notes-grid';

  if (!ctx.state.notes.length) {
    grid.innerHTML = '<div class="empty-state">Tap + Note to leave a sticky note for the family.</div>';
  } else {
    ctx.state.notes.forEach((note) => {
      const el = document.createElement('div');
      el.className = 'sticky-note';
      el.style.background = note.color || '#fef08a';
      el.innerHTML = `
        <textarea placeholder="Write a note…">${escapeHtml(note.text)}</textarea>
        <div class="sticky-note-footer">
          <span>${escapeHtml(note.author || 'Family')}</span>
          <button style="border:none;background:transparent;cursor:pointer;font-weight:700" title="Delete note">✕</button>
        </div>
      `;
      const ta = el.querySelector('textarea');
      ta.oninput = () => {
        note.text = ta.value;
        ctx.save();
      };
      el.querySelector('button').onclick = () => {
        ctx.state.notes = ctx.state.notes.filter((n) => n.id !== note.id);
        ctx.saveAndRender();
      };
      grid.appendChild(el);
    });
  }

  bodyEl.appendChild(grid);
}

function escapeHtml(str = '') {
  return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
