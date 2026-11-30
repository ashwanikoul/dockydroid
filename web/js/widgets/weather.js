// ============================================================================
// DockyDroid — Live Weather Widget (Open-Meteo)
// ============================================================================

import { geocodeCity } from '../weather.js';

export function renderWeatherWidget(card, bodyEl, headerActionsEl, ctx) {
  const cfg = ctx.state.settings.weather;
  const w = ctx.runtime.weather;

  headerActionsEl.innerHTML = '';
  const unitBtn = document.createElement('button');
  unitBtn.className = 'card-mini-btn';
  unitBtn.textContent = `°${cfg.unit}`;
  unitBtn.title = 'Toggle °F / °C';
  unitBtn.onclick = () => {
    cfg.unit = cfg.unit === 'F' ? 'C' : 'F';
    ctx.save();
    ctx.refreshWeather();
  };

  const locBtn = document.createElement('button');
  locBtn.className = 'card-mini-btn';
  locBtn.textContent = '📍 City';
  locBtn.onclick = () => openLocationModal(ctx);

  headerActionsEl.append(unitBtn, locBtn);
  bodyEl.innerHTML = '';

  if (!w) {
    bodyEl.innerHTML = `<div class="empty-state">Loading live forecast for <strong>${escapeHtml(cfg.city)}</strong>…</div>`;
    return;
  }

  const hero = document.createElement('div');
  hero.className = 'weather-hero';
  hero.innerHTML = `
    <div class="weather-temp-wrap">
      <div class="weather-emoji">${w.emoji}</div>
      <div>
        <div class="weather-temp">${w.temp}${w.unit}</div>
        <div class="weather-desc">${escapeHtml(w.label)}</div>
        <div class="weather-loc">📍 ${escapeHtml(cfg.city)}</div>
      </div>
    </div>
    <div class="weather-stats">
      <span class="weather-stat-chip">Feels ${w.feelsLike}${w.unit}</span>
      <span class="weather-stat-chip">💧 ${w.humidity}%</span>
      <span class="weather-stat-chip">💨 ${w.wind} ${w.windUnit}</span>
    </div>
  `;
  bodyEl.appendChild(hero);

  if (w.days?.length) {
    const strip = document.createElement('div');
    strip.className = 'weather-forecast';
    w.days.slice(0, 5).forEach((d) => {
      const col = document.createElement('div');
      col.className = 'forecast-day';
      col.innerHTML = `
        <span>${d.dayName}</span>
        <span style="font-size:1.25rem">${d.emoji}</span>
        <span class="forecast-temps">${d.high}° <span class="forecast-low">${d.low}°</span></span>
      `;
      strip.appendChild(col);
    });
    bodyEl.appendChild(strip);
  }
}

function openLocationModal(ctx) {
  ctx.openModal('Weather Location', (body) => {
    body.innerHTML = `
      <div class="form-row">
        <input class="input-field" id="w-search" placeholder="Search city (e.g. Seattle, London, Tokyo)" value="${escapeHtml(ctx.state.settings.weather.city)}" />
        <button class="pill-btn primary-btn" id="w-go">Search</button>
        <button class="pill-btn" id="w-gps">📡 Use GPS</button>
      </div>
      <div id="w-results" class="checklist"></div>
    `;

    const resultsEl = body.querySelector('#w-results');

    const doSearch = async () => {
      const q = body.querySelector('#w-search').value.trim();
      if (!q) return;
      resultsEl.innerHTML = '<div class="empty-state">Searching…</div>';
      try {
        const places = await geocodeCity(q);
        resultsEl.innerHTML = '';
        if (!places.length) {
          resultsEl.innerHTML = '<div class="empty-state">No matching cities found.</div>';
          return;
        }
        places.forEach((p) => {
          const btn = document.createElement('button');
          btn.className = 'check-item';
          btn.style.cursor = 'pointer';
          btn.innerHTML = `<span>📍</span><span class="check-text">${escapeHtml(p.name)}</span><span class="tag-pill">${p.lat.toFixed(2)}, ${p.lon.toFixed(2)}</span>`;
          btn.onclick = () => {
            ctx.state.settings.weather.city = p.name;
            ctx.state.settings.weather.lat = p.lat;
            ctx.state.settings.weather.lon = p.lon;
            ctx.closeModal();
            ctx.save();
            ctx.refreshWeather();
            ctx.toast(`Weather set to ${p.name}`);
          };
          resultsEl.appendChild(btn);
        });
      } catch {
        resultsEl.innerHTML = '<div class="empty-state">Unable to reach Open-Meteo geocoding right now.</div>';
      }
    };

    body.querySelector('#w-go').onclick = doSearch;
    body.querySelector('#w-search').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doSearch();
    });

    body.querySelector('#w-gps').onclick = () => {
      if (!navigator.geolocation) return ctx.toast('Geolocation not supported');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          ctx.state.settings.weather.city = 'Current Location';
          ctx.state.settings.weather.lat = pos.coords.latitude;
          ctx.state.settings.weather.lon = pos.coords.longitude;
          ctx.closeModal();
          ctx.save();
          ctx.refreshWeather();
          ctx.toast('Weather updated using tablet GPS');
        },
        () => ctx.toast('Location permission denied')
      );
    };
  });
}

function escapeHtml(str = '') {
  return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
