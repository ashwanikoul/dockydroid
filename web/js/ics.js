// ============================================================================
// DockyDroid — Universal Calendar Engine (RFC 5545 ICS / iCal / WebCal + Google)
// Supports Google Calendar, Apple iCloud, Outlook/365, Nextcloud, Proton,
// Fastmail, CalDAV .ics exports, local .ics imports, and native GAS calendars.
// ============================================================================

function unfoldIcsLines(raw) {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

function unescapeIcsText(val = '') {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function parseIcsDate(value, params = '') {
  if (!value) return null;
  const clean = value.trim();
  const isDateOnly = params.includes('VALUE=DATE') || /^\d{8}$/.test(clean);

  if (isDateOnly) {
    const y = Number(clean.slice(0, 4));
    const m = Number(clean.slice(4, 6)) - 1;
    const d = Number(clean.slice(6, 8));
    return { date: new Date(y, m, d, 0, 0, 0), allDay: true };
  }

  const m = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  const [, yr, mo, dy, hr, mi, sc, z] = m;
  const date = z === 'Z'
    ? new Date(Date.UTC(+yr, +mo - 1, +dy, +hr, +mi, +sc))
    : new Date(+yr, +mo - 1, +dy, +hr, +mi, +sc);
  return { date, allDay: false };
}

function expandRrule(baseEvent, rruleStr, windowStart, windowEnd) {
  if (!rruleStr) return [baseEvent];
  const parts = {};
  rruleStr.split(';').forEach((kv) => {
    const [k, v] = kv.split('=');
    if (k && v) parts[k.toUpperCase()] = v;
  });

  const freq = parts.FREQ;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return [baseEvent];

  const interval = Math.max(1, parseInt(parts.INTERVAL || '1', 10));
  const maxCount = parts.COUNT ? parseInt(parts.COUNT, 10) : 200;
  const until = parts.UNTIL ? parseIcsDate(parts.UNTIL)?.date : null;
  const durationMs = baseEvent.end.getTime() - baseEvent.start.getTime();

  const instances = [];
  let cursor = new Date(baseEvent.start);
  let count = 0;

  while (count < maxCount && cursor <= windowEnd) {
    if (until && cursor > until) break;
    if (cursor >= windowStart || new Date(cursor.getTime() + durationMs) >= windowStart) {
      instances.push({
        ...baseEvent,
        id: `${baseEvent.id}_${cursor.getTime()}`,
        start: new Date(cursor),
        end: new Date(cursor.getTime() + durationMs)
      });
    }
    count++;
    if (freq === 'DAILY') cursor.setDate(cursor.getDate() + interval);
    else if (freq === 'WEEKLY') cursor.setDate(cursor.getDate() + 7 * interval);
    else if (freq === 'MONTHLY') cursor.setMonth(cursor.getMonth() + interval);
    else if (freq === 'YEARLY') cursor.setFullYear(cursor.getFullYear() + interval);
  }
  return instances;
}

export function parseIcs(icsText, calendarMeta = {}, horizonDays = 60) {
  const lines = unfoldIcsLines(icsText);
  const events = [];
  const now = new Date();
  const windowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
  const windowEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + horizonDays);

  let current = null;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      current = {};
      continue;
    }
    if (line === 'END:VEVENT') {
      if (current && current.start) {
        const end = current.end || new Date(current.start.getTime() + (current.allDay ? 86400000 : 3600000));
        const base = {
          id: current.uid || `${calendarMeta.id}_${current.start.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
          calendarId: calendarMeta.id || 'ics',
          calendarName: calendarMeta.name || 'External Calendar',
          color: calendarMeta.color || '#2563eb',
          profileId: calendarMeta.profileId || 'all',
          title: current.summary || '(Untitled Event)',
          location: current.location || '',
          description: current.description || '',
          start: current.start,
          end,
          allDay: !!current.allDay
        };
        const expanded = current.rrule
          ? expandRrule(base, current.rrule, windowStart, windowEnd)
          : [base];
        for (const ev of expanded) {
          if (ev.end >= windowStart && ev.start <= windowEnd) {
            events.push(ev);
          }
        }
      }
      current = null;
      continue;
    }

    if (!current) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const keyPart = line.slice(0, colonIdx);
    const valPart = line.slice(colonIdx + 1);
    const [propName, ...paramParts] = keyPart.split(';');
    const prop = propName.toUpperCase();
    const params = paramParts.join(';').toUpperCase();

    if (prop === 'UID') current.uid = valPart.trim();
    else if (prop === 'SUMMARY') current.summary = unescapeIcsText(valPart);
    else if (prop === 'LOCATION') current.location = unescapeIcsText(valPart);
    else if (prop === 'DESCRIPTION') current.description = unescapeIcsText(valPart);
    else if (prop === 'RRULE') current.rrule = valPart.trim();
    else if (prop === 'DTSTART') {
      const parsed = parseIcsDate(valPart, params);
      if (parsed) {
        current.start = parsed.date;
        current.allDay = parsed.allDay;
      }
    } else if (prop === 'DTEND') {
      const parsed = parseIcsDate(valPart, params);
      if (parsed) current.end = parsed.date;
    }
  }

  return events;
}

export async function fetchCalendarEvents(state, storageEngine) {
  const allEvents = [];
  const enabledCals = (state.calendars || []).filter((c) => c.enabled !== false);
  const calMap = new Map(enabledCals.map((c) => [c.id, c]));

  // 1. Built-in Local Household Events
  for (const ev of state.localEvents || []) {
    const cal = calMap.get(ev.calendarId) || enabledCals.find((c) => c.type === 'local');
    if (!cal) continue;
    const [y, m, d] = (ev.date || '').split('-').map(Number);
    if (!y || !m || !d) continue;
    let start, end;
    if (ev.allDay || !ev.startTime) {
      start = new Date(y, m - 1, d, 0, 0, 0);
      end = new Date(y, m - 1, d, 23, 59, 59);
    } else {
      const [sh, sm] = ev.startTime.split(':').map(Number);
      const [eh, em] = (ev.endTime || ev.startTime).split(':').map(Number);
      start = new Date(y, m - 1, d, sh || 0, sm || 0);
      end = new Date(y, m - 1, d, eh || sh + 1, em || 0);
    }
    allEvents.push({
      id: ev.id,
      calendarId: cal.id,
      calendarName: cal.name,
      color: cal.color || '#2563eb',
      profileId: ev.profileId || cal.profileId || 'all',
      title: ev.title,
      location: ev.location || '',
      start,
      end,
      allDay: !!ev.allDay,
      isLocal: true
    });
  }

  // 2. Imported static ICS calendars (stored inline)
  for (const cal of enabledCals.filter((c) => c.type === 'ics-inline' && c.icsContent)) {
    allEvents.push(...parseIcs(cal.icsContent, cal));
  }

  // 3. Remote ICS / WebCal / CalDAV feeds (Google, iCloud, Outlook, Nextcloud, Proton, etc.)
  const remoteCals = enabledCals.filter((c) => c.type === 'ics' && c.url);
  await Promise.all(
    remoteCals.map(async (cal) => {
      try {
        const normalizedUrl = cal.url.trim().replace(/^webcal:\/\//i, 'https://');
        let icsText = '';

        if (storageEngine.mode === 'gas') {
          icsText = await storageEngine.gasCall('fetchIcsFeed', normalizedUrl);
        } else if (storageEngine.mode === 'nas') {
          const base = storageEngine.getNasBase(state);
          const res = await fetch(`${base}/api/ics-proxy?url=${encodeURIComponent(normalizedUrl)}`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          icsText = await res.text();
        } else {
          const res = await fetch(normalizedUrl);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          icsText = await res.text();
        }

        if (icsText && icsText.includes('BEGIN:VCALENDAR')) {
          allEvents.push(...parseIcs(icsText, cal));
        }
      } catch (err) {
        console.warn(`Calendar fetch failed for ${cal.name}:`, err);
      }
    })
  );

  // 4. Native Google Account Calendars when running inside Google Apps Script
  if (storageEngine.mode === 'gas') {
    const gasCal = enabledCals.find((c) => c.type === 'google-native');
    if (gasCal) {
      try {
        const items = await storageEngine.gasCall('getGoogleCalendarEvents', 30);
        for (const item of items || []) {
          allEvents.push({
            id: item.id,
            calendarId: gasCal.id,
            calendarName: item.calendarName || 'Google Calendar',
            color: item.color || gasCal.color || '#2563eb',
            profileId: gasCal.profileId || 'all',
            title: item.title,
            location: item.location || '',
            start: new Date(item.start),
            end: new Date(item.end),
            allDay: !!item.allDay
          });
        }
      } catch (err) {
        console.warn('GAS native Google Calendar error:', err);
      }
    }
  }

  // 5. Client-Side Google Calendar API when OAuth token is connected
  if (storageEngine.gdriveToken) {
    const gApiCal = enabledCals.find((c) => c.type === 'google-oauth');
    if (gApiCal) {
      try {
        const timeMin = new Date().toISOString();
        const timeMax = new Date(Date.now() + 30 * 86400000).toISOString();
        const calId = encodeURIComponent(gApiCal.url || 'primary');
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calId}/events?singleEvents=true&orderBy=startTime&timeMin=${timeMin}&timeMax=${timeMax}`,
          { headers: { Authorization: `Bearer ${storageEngine.gdriveToken}` } }
        );
        if (res.ok) {
          const data = await res.json();
          for (const item of data.items || []) {
            const allDay = !!item.start?.date;
            allEvents.push({
              id: item.id,
              calendarId: gApiCal.id,
              calendarName: gApiCal.name,
              color: gApiCal.color || '#2563eb',
              profileId: gApiCal.profileId || 'all',
              title: item.summary || '(Busy)',
              location: item.location || '',
              start: new Date(item.start.dateTime || item.start.date + 'T00:00:00'),
              end: new Date(item.end?.dateTime || (item.end?.date || item.start.date) + 'T23:59:59'),
              allDay
            });
          }
        }
      } catch (err) {
        console.warn('Google Calendar OAuth fetch error:', err);
      }
    }
  }

  allEvents.sort((a, b) => a.start.getTime() - b.start.getTime());
  return allEvents;
}
