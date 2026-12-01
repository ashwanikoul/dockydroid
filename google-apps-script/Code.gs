/**
 * DockyDroid — Google Account & Google Drive Hosting Backend (Google Apps Script v1.0.4)
 *
 * Host DockyDroid 100% free on your own Google Account with ZERO NAS or server!
 * - Dashboard state & ink drawings save to: Google Drive -> DockyDroid/DockyDroid-State.json
 * - Pulls ALL your Google Calendars natively via CalendarApp
 * - Fetches ANY external .ics / webcal:// calendar (Outlook, iCloud, Nextcloud, Proton) without CORS!
 * - Resolves Google Photos, Apple iCloud Shared Albums, and Amazon Photos shared links server-side!
 */

const FOLDER_NAME = 'DockyDroid';
const STATE_FILENAME = 'DockyDroid-State.json';

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('DockyDroid — Tablet Family Hub')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getOrCreateFolder_() {
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(FOLDER_NAME);
}

function loadState() {
  const folder = getOrCreateFolder_();
  const files = folder.getFilesByName(STATE_FILENAME);
  if (!files.hasNext()) return null;
  const content = files.next().getBlob().getDataAsString('UTF-8');
  return JSON.parse(content);
}

function saveState(jsonString) {
  const folder = getOrCreateFolder_();
  const files = folder.getFilesByName(STATE_FILENAME);
  if (files.hasNext()) {
    files.next().setContent(jsonString);
  } else {
    folder.createFile(STATE_FILENAME, jsonString, MimeType.PLAIN_TEXT);
  }
  return { ok: true, savedAt: Date.now() };
}

/**
 * Fetches any external ICS/WebCal feed server-side (bypasses browser CORS!)
 */
function fetchIcsFeed(url) {
  const normalized = String(url || '').trim().replace(/^webcal:\/\//i, 'https://');
  if (!/^https?:\/\//i.test(normalized)) {
    throw new Error('Invalid calendar URL');
  }
  const resp = UrlFetchApp.fetch(normalized, {
    muteHttpExceptions: true,
    followRedirects: true
  });
  if (resp.getResponseCode() >= 400) {
    throw new Error('HTTP ' + resp.getResponseCode());
  }
  return resp.getContentText('UTF-8');
}

/**
 * Resolves shared albums from Google Photos, Apple iCloud Shared Albums, and Amazon Photos.
 */
function fetchPhotoAlbum(provider, url) {
  const cleanUrl = String(url || '').trim();
  if (!/^https?:\/\//i.test(cleanUrl)) throw new Error('Invalid album URL');
  const low = cleanUrl.toLowerCase();
  const p = (provider && provider !== 'auto')
    ? provider
    : (low.indexOf('icloud.com') !== -1 ? 'icloud' : (low.indexOf('amazon.') !== -1 ? 'amazon' : 'google'));

  if (p === 'google') {
    const resp = UrlFetchApp.fetch(cleanUrl, { followRedirects: true, muteHttpExceptions: true });
    const html = resp.getContentText('UTF-8');
    const matches = html.match(/https:\/\/lh3\.googleusercontent\.com\/pw\/[A-Za-z0-9_\-]+/g) || [];
    const seen = {};
    const photos = [];
    matches.forEach(function (base) {
      if (seen[base] || photos.length >= 100) return;
      seen[base] = true;
      photos.push({ url: base + '=w1600-no', caption: 'Google Photos', provider: 'google' });
    });
    if (!photos.length) throw new Error('No public photos found in Google Photos album link.');
    return { provider: 'google', count: photos.length, photos: photos };
  }

  if (p === 'icloud') {
    const token = cleanUrl.indexOf('#') !== -1
      ? cleanUrl.split('#')[1].split('/')[0].split('?')[0]
      : cleanUrl.replace(/\/+$/, '').split('/').pop();
    var host = 'p23-sharedstreams.icloud.com';
    var res = UrlFetchApp.fetch('https://' + host + '/' + token + '/sharedstreams/webstream', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ streamCtag: null }),
      muteHttpExceptions: true
    });
    if (res.getResponseCode() === 330) {
      var headers = res.getHeaders();
      host = headers['X-Apple-MMe-Host'] || headers['x-apple-mme-host'] || host;
      res = UrlFetchApp.fetch('https://' + host + '/' + token + '/sharedstreams/webstream', {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ streamCtag: null }),
        muteHttpExceptions: true
      });
    }
    var stream = JSON.parse(res.getContentText('UTF-8'));
    var streamName = stream.streamName || 'iCloud Photos';
    var guids = [];
    var metas = [];
    (stream.photos || []).slice(0, 100).forEach(function (ph) {
      var best = null;
      var bestW = -1;
      Object.keys(ph.derivatives || {}).forEach(function (k) {
        var d = ph.derivatives[k];
        var w = parseInt(d.width || '0', 10);
        if (w > bestW) { bestW = w; best = d; }
      });
      if (ph.photoGuid && best && best.checksum) {
        guids.push(ph.photoGuid);
        metas.push({ checksum: best.checksum, caption: ph.caption || streamName });
      }
    });
    var assetRes = UrlFetchApp.fetch('https://' + host + '/' + token + '/sharedstreams/webasseturls', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ photoGuids: guids }),
      muteHttpExceptions: true
    });
    var items = (JSON.parse(assetRes.getContentText('UTF-8')).items) || {};
    var out = [];
    metas.forEach(function (m) {
      var info = items[m.checksum];
      if (info && info.url_location && info.url_path) {
        out.push({ url: 'https://' + info.url_location + info.url_path, caption: m.caption, provider: 'icloud' });
      }
    });
    if (!out.length) throw new Error('No photos resolved from iCloud Shared Album.');
    return { provider: 'icloud', count: out.length, photos: out };
  }

  if (p === 'amazon') {
    var mHost = cleanUrl.match(/^https?:\/\/([^/]+)/i);
    var aHost = mHost ? mHost[1] : 'www.amazon.com';
    var mShare = cleanUrl.match(/\/photos\/shared\/([^/?#]+)/i);
    if (!mShare) throw new Error('Invalid Amazon Photos shared link.');
    var shareId = mShare[1];
    var sRes = UrlFetchApp.fetch('https://' + aHost + '/drive/v1/shares/' + encodeURIComponent(shareId) + '?resourceVersion=V2&ContentType=JSON&asset=ALL', { muteHttpExceptions: true });
    var sData = JSON.parse(sRes.getContentText('UTF-8'));
    var nodeInfo = sData.nodeInfo || {};
    var aPhotos = [];
    if (nodeInfo.kind === 'FILE' && nodeInfo.tempLink) {
      aPhotos.push({ url: nodeInfo.tempLink, caption: nodeInfo.name || 'Amazon Photos', provider: 'amazon' });
    } else if (nodeInfo.id) {
      var cRes = UrlFetchApp.fetch('https://' + aHost + '/drive/v1/nodes/' + encodeURIComponent(nodeInfo.id) + '/children?shareId=' + encodeURIComponent(shareId) + '&asset=ALL&tempLink=true&limit=100&resourceVersion=V2&ContentType=JSON', { muteHttpExceptions: true });
      var cData = JSON.parse(cRes.getContentText('UTF-8'));
      (cData.data || []).forEach(function (item) {
        if (item.tempLink && item.contentProperties && item.contentProperties.image) {
          aPhotos.push({ url: item.tempLink + '?viewBox=1600', caption: nodeInfo.name || 'Amazon Photos', provider: 'amazon' });
        }
      });
    }
    if (!aPhotos.length) throw new Error('No public photos found in Amazon Photos link.');
    return { provider: 'amazon', count: aPhotos.length, photos: aPhotos };
  }

  throw new Error('Unsupported photo provider');
}

/**
 * Reads upcoming events across all selected calendars in the user's Google Account.
 */
function getGoogleCalendarEvents(daysAhead) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const end = new Date(now.getTime() + (daysAhead || 30) * 86400000);
  const results = [];

  CalendarApp.getAllCalendars().forEach(function (cal) {
    if (!cal.isSelected()) return;
    const calName = cal.getName();
    const calColor = cal.getColor() || '#2563eb';
    cal.getEvents(start, end).forEach(function (ev) {
      results.push({
        id: ev.getId(),
        calendarName: calName,
        color: calColor,
        title: ev.getTitle() || '(Busy)',
        location: ev.getLocation() || '',
        start: ev.getStartTime().toISOString(),
        end: ev.getEndTime().toISOString(),
        allDay: ev.isAllDayEvent()
      });
    });
  });

  return results;
}
