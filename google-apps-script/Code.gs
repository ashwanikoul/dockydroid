/**
 * DockyDroid — Google Account & Google Drive Hosting Backend (Google Apps Script)
 *
 * Host DockyDroid 100% free on your own Google Account with ZERO NAS or server!
 * - Dashboard state & ink drawings save to: Google Drive -> DockyDroid/DockyDroid-State.json
 * - Pulls ALL your Google Calendars natively via CalendarApp
 * - Fetches ANY external .ics / webcal:// calendar (Outlook, iCloud, Nextcloud, Proton) without CORS!
 *
 * Setup:
 * 1. Go to https://script.google.com -> New Project ("DockyDroid")
 * 2. Paste this file into Code.gs
 * 3. Click "+" -> HTML -> name it "Index" -> paste google-apps-script/Index.html
 * 4. Click Deploy -> New deployment -> Web app
 *    - Execute as: Me
 *    - Who has access: Only myself (or Anyone with link for family tablets)
 * 5. Open the deployed URL on your Android tablet Chrome -> Menu -> "Add to Home screen"!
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
