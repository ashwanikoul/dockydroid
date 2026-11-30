// ============================================================================
// DockyDroid — Calendar & Agenda Widget (Universal Multi-Calendar)
// ============================================================================

import { ANDROID_CALENDAR_APPS, uid } from '../state.js';

function formatTime(date, clock24h) {
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: !clock24h
  });
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function relativeUntil(start) {
  const diffMin = Math.round((start.getTime() - Date.now()) / 60000);
  if (diffMin <= 0) return 'Happening now';
  if (diffMin < 60) return `in ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs < 24) return mins ? `in ${hrs}h ${mins}m` : `in ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? 'Tomorrow' : `in ${days} days`;
}

export function renderCalendarWidget(card, bodyEl, headerActionsEl, ctx) {
  const view = card.config?.view || 'agenda';
  const clock24h = !!ctx.state.settings.clock24h;
  const activeProfile = ctx.state.activeProfileId;

  // Header controls
  headerActionsEl.innerHTML = '';
  const viewBtn = document.createElement('button');
  viewBtn.className = 'card-mini-btn';
  viewBtn.textContent = view === 'agenda' ? 'Month' : 'Agenda';
  viewBtn.onclick = () => {
    card.config = { ...card.config, view: view === 'agenda' ? 'month' : 'agenda' };
    ctx.saveAndRender();
  };

  const addEvBtn = document.createElement('button');
  addEvBtn.className = 'card-mini-btn';
  addEvBtn.textContent = '+ Event';
  addEvBtn.onclick = () => openAddEventModal(ctx);

  const calBtn = document.createElement('button');
  calBtn.className = 'card-mini-btn';
  calBtn.textContent = 'Feeds';
  calBtn.title = 'Add any Calendar App or ICS feed';
  calBtn.onclick = () => ctx.openSettings('calendars');

  headerActionsEl.append(viewBtn, addEvBtn, calBtn);

  // Filter events by active profile
  const allEvents = (ctx.runtime.events || []).filter((ev) => {
    if (activeProfile === 'all') return true;
    return ev.profileId === 'all' || ev.profileId === activeProfile;
  });

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const upcoming = allEvents.filter((ev) => ev.end >= todayStart);

  bodyEl.innerHTML = '';

  // Next Event Highlight Banner
  const nextEv = upcoming.find((ev) => ev.end >= now);
  if (nextEv) {
    const banner = document.createElement('div');
    banner.className = 'next-event-banner';
    banner.style.borderLeftColor = nextEv.color || 'var(--accent)';
    banner.innerHTML = `
      <div>
        <div class="next-event-label">Next Up • ${escapeHtml(nextEv.calendarName || 'Calendar')}</div>
        <div class="next-event-title">${escapeHtml(nextEv.title)}</div>
      </div>
      <div class="next-event-time">
        ${nextEv.allDay ? 'All Day' : formatTime(nextEv.start, clock24h)}<br/>
        <small>${relativeUntil(nextEv.start)}</small>
      </div>
    `;
    bodyEl.appendChild(banner);
  }

  if (view === 'month') {
    renderMonthView(bodyEl, allEvents, now);
  } else {
    renderAgendaView(bodyEl, upcoming, now, clock24h, ctx);
  }

  // Quick Android Calendar App Launchers
  if (card.config?.showQuickApps !== false) {
    const isAndroid = /Android/i.test(navigator.userAgent);
    const bar = document.createElement('div');
    bar.className = 'cal-quick-apps';
    ANDROID_CALENDAR_APPS.slice(0, 5).forEach((app) => {
      const a = document.createElement('a');
      a.className = 'cal-app-pill';
      a.href = isAndroid ? app.androidIntent : app.url;
      if (!isAndroid) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      a.textContent = `${app.icon} ${app.name}`;
      bar.appendChild(a);
    });
    bodyEl.appendChild(bar);
  }
}

function renderAgendaView(container, events, now, clock24h, ctx) {
  const wrap = document.createElement('div');
  wrap.className = 'calendar-agenda';

  if (!events.length) {
    wrap.innerHTML = `<div class="empty-state">No upcoming events. Tap <strong>+ Event</strong> or connect your calendar feeds in <strong>Feeds</strong>.</div>`;
    container.appendChild(wrap);
    return;
  }

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);

  const grouped = new Map();
  for (const ev of events.slice(0, 30)) {
    const key = `${ev.start.getFullYear()}-${ev.start.getMonth()}-${ev.start.getDate()}`;
    if (!grouped.has(key)) grouped.set(key, { date: ev.start, items: [] });
    grouped.get(key).items.push(ev);
  }

  for (const { date, items } of grouped.values()) {
    const isToday = sameDay(date, now);
    const isTomorrow = sameDay(date, tomorrow);
    const dayLabel = isToday
      ? 'Today'
      : isTomorrow
        ? 'Tomorrow'
        : date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

    const section = document.createElement('div');
    const hdr = document.createElement('div');
    hdr.className = `agenda-day-label ${isToday ? 'today' : ''}`;
    hdr.innerHTML = `<span>${dayLabel}</span><span>${items.length}</span>`;
    section.appendChild(hdr);

    for (const ev of items) {
      const row = document.createElement('div');
      row.className = 'event-row';
      const timeLabel = ev.allDay ? 'All Day' : `${formatTime(ev.start, clock24h)} – ${formatTime(ev.end, clock24h)}`;
      row.innerHTML = `
        <div class="event-bar" style="background:${ev.color || '#2563eb'}"></div>
        <div class="event-main">
          <div class="event-title">${escapeHtml(ev.title)}</div>
          <div class="event-meta">
            <span>🕒 ${timeLabel}</span>
            ${ev.location ? `<span>📍 ${escapeHtml(ev.location)}</span>` : ''}
            <span>• ${escapeHtml(ev.calendarName || '')}</span>
          </div>
        </div>
      `;
      if (ev.isLocal) {
        const del = document.createElement('button');
        del.className = 'card-mini-btn';
        del.textContent = '✕';
        del.title = 'Delete event';
        del.onclick = () => {
          ctx.state.localEvents = ctx.state.localEvents.filter((e) => e.id !== ev.id);
          ctx.refreshCalendars();
          ctx.save();
        };
        row.appendChild(del);
      }
      section.appendChild(row);
    }

    wrap.appendChild(section);
  }

  container.appendChild(wrap);
}

function renderMonthView(container, events, now) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const gridStart = new Date(year, month, 1 - startOffset);

  const monthTitle = document.createElement('div');
  monthTitle.className = 'agenda-day-label today';
  monthTitle.textContent = firstDay.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  container.appendChild(monthTitle);

  const grid = document.createElement('div');
  grid.className = 'month-grid';
  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach((d) => {
    const el = document.createElement('div');
    el.className = 'month-dow';
    el.textContent = d;
    grid.appendChild(el);
  });

  for (let i = 0; i < 35; i++) {
    const cellDate = new Date(gridStart);
    cellDate.setDate(gridStart.getDate() + i);
    const cell = document.createElement('div');
    cell.className = 'month-cell';
    if (cellDate.getMonth() !== month) cell.classList.add('other-month');
    if (sameDay(cellDate, now)) cell.classList.add('today');

    const dayEvents = events.filter((ev) => sameDay(ev.start, cellDate));
    cell.innerHTML = `<span>${cellDate.getDate()}</span>`;
    if (dayEvents.length) {
      const dots = document.createElement('div');
      dots.className = 'month-dots';
      dayEvents.slice(0, 4).forEach((ev) => {
        const dot = document.createElement('span');
        dot.className = 'month-dot';
        dot.style.background = sameDay(cellDate, now) ? '#ffffff' : (ev.color || '#2563eb');
        dots.appendChild(dot);
      });
      cell.title = dayEvents.map((e) => e.title).join('\n');
      cell.appendChild(dots);
    }
    grid.appendChild(cell);
  }
  container.appendChild(grid);
}

function openAddEventModal(ctx) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const profileOpts = ctx.state.profiles
    .map((p) => `<option value="${p.id}">${p.emoji} ${escapeHtml(p.name)}</option>`)
    .join('');

  ctx.openModal('Add Household Event', (body) => {
    body.innerHTML = `
      <div class="form-group">
        <label>Event Title</label>
        <input class="input-field" id="ev-title" placeholder="e.g. Piano Lesson, Family Movie Night" />
      </div>
      <div class="form-row">
        <div class="form-group" style="flex:1">
          <label>Date</label>
          <input class="input-field" id="ev-date" type="date" value="${todayStr}" />
        </div>
        <div class="form-group" style="flex:1">
          <label>Start Time</label>
          <input class="input-field" id="ev-start" type="time" value="17:00" />
        </div>
        <div class="form-group" style="flex:1">
          <label>End Time</label>
          <input class="input-field" id="ev-end" type="time" value="18:00" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group" style="flex:1">
          <label>Location (optional)</label>
          <input class="input-field" id="ev-loc" placeholder="Home, School, etc." />
        </div>
        <div class="form-group" style="flex:1">
          <label>Family Member</label>
          <select class="input-field" id="ev-profile">${profileOpts}</select>
        </div>
      </div>
      <label class="form-row" style="cursor:pointer">
        <input type="checkbox" id="ev-allday" /> <span>All-day event</span>
      </label>
      <div class="form-row" style="justify-content:flex-end">
        <button class="pill-btn primary-btn" id="ev-save">Save Event</button>
      </div>
    `;

    body.querySelector('#ev-save').onclick = () => {
      const title = body.querySelector('#ev-title').value.trim();
      if (!title) return ctx.toast('Please enter an event title');
      const localCal = ctx.state.calendars.find((c) => c.type === 'local') || ctx.state.calendars[0];
      ctx.state.localEvents.push({
        id: uid('ev'),
        calendarId: localCal?.id || 'cal_local',
        title,
        date: body.querySelector('#ev-date').value || todayStr,
        startTime: body.querySelector('#ev-start').value,
        endTime: body.querySelector('#ev-end').value,
        allDay: body.querySelector('#ev-allday').checked,
        location: body.querySelector('#ev-loc').value.trim(),
        profileId: body.querySelector('#ev-profile').value
      });
      ctx.closeModal();
      ctx.save();
      ctx.refreshCalendars();
      ctx.toast('Event added to schedule');
    };
  });
}

function escapeHtml(str = '') {
  return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
