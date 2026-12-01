// ============================================================================
// DockyDroid — State Schema, Defaults, and Widget Catalog
// ============================================================================

export const WIDGET_CATALOG = [
  {
    type: 'calendar',
    name: 'Calendar & Agenda',
    icon: '📅',
    desc: 'Multi-calendar feed (Google, Outlook, iCloud, Nextcloud, Proton, .ics, local) + Android app launchers.',
    defaultSize: 'size-lg'
  },
  {
    type: 'weather',
    name: 'Weather Forecast',
    icon: '⛅',
    desc: 'Live Open-Meteo conditions, feels-like, wind, and 5-day forecast (no API key needed).',
    defaultSize: 'size-md'
  },
  {
    type: 'whiteboard',
    name: 'Freeform Pen & Sketch',
    icon: '✍️',
    desc: 'Write or draw freeform with stylus (pressure + palm rejection) or finger. Add multiple pads!',
    defaultSize: 'size-lg'
  },
  {
    type: 'reminders',
    name: 'Reminders & Tasks',
    icon: '✅',
    desc: 'Quick household reminders assignable to any family member.',
    defaultSize: 'size-sm'
  },
  {
    type: 'chores',
    name: 'Chores Tracker',
    icon: '🧹',
    desc: 'Daily & weekly family chores with progress bar and member tags.',
    defaultSize: 'size-sm'
  },
  {
    type: 'groceries',
    name: 'Grocery List',
    icon: '🛒',
    desc: 'Shared family shopping list with check-off and one-tap clear.',
    defaultSize: 'size-sm'
  },
  {
    type: 'meals',
    name: 'Meal Planner',
    icon: '🍽️',
    desc: 'Weekly household meal plan (tap any day to edit meals).',
    defaultSize: 'size-md'
  },
  {
    type: 'notes',
    name: 'Family Sticky Notes',
    icon: '📝',
    desc: 'Colorful shared sticky notes for quick household messages.',
    defaultSize: 'size-md'
  },
  {
    type: 'countdown',
    name: 'Countdown',
    icon: '⏳',
    desc: 'Count down days, hours & minutes to birthdays, trips, or holidays.',
    defaultSize: 'size-sm'
  },
  {
    type: 'timer',
    name: 'Kitchen Timer',
    icon: '⏱️',
    desc: 'Glanceable kitchen/activity timer with quick presets and chime.',
    defaultSize: 'size-sm'
  },
  {
    type: 'smarthome',
    name: 'Smart Home (HA)',
    icon: '💡',
    desc: 'Control local Home Assistant lights, switches & fans (includes demo mode).',
    defaultSize: 'size-md'
  },
  {
    type: 'photos',
    name: 'Photo Slideshow',
    icon: '🖼️',
    desc: 'Digital photo frame supporting Google Photos, Amazon Photos, iCloud Shared Albums, NAS folder, or uploads.',
    defaultSize: 'size-sm'
  },
  {
    type: 'trivia',
    name: 'Daily Trivia',
    icon: '🧠',
    desc: 'Interactive family trivia questions with instant scoring.',
    defaultSize: 'size-sm'
  },
  {
    type: 'mirror',
    name: 'Front Mirror',
    icon: '🪞',
    desc: 'Uses tablet front camera for a quick mirror check & snapshot.',
    defaultSize: 'size-sm'
  }
];

export const ANDROID_CALENDAR_APPS = [
  { id: 'gcal', name: 'Google Calendar', icon: '📅', url: 'https://calendar.google.com', androidIntent: 'intent:#Intent;package=com.google.android.calendar;end' },
  { id: 'outlook', name: 'Outlook', icon: '📧', url: 'https://outlook.live.com/calendar/', androidIntent: 'intent:#Intent;package=com.microsoft.office.outlook;end' },
  { id: 'samsung', name: 'Samsung Calendar', icon: '🗓️', url: 'content://com.android.calendar/time/', androidIntent: 'intent:#Intent;package=com.samsung.android.calendar;end' },
  { id: 'proton', name: 'Proton Calendar', icon: '🛡️', url: 'https://calendar.proton.me', androidIntent: 'intent:#Intent;package=me.proton.android.calendar;end' },
  { id: 'fossify', name: 'Fossify / Simple Cal', icon: '🐧', url: 'content://com.android.calendar/time/', androidIntent: 'intent:#Intent;package=org.fossify.calendar;end' },
  { id: 'nextcloud', name: 'Nextcloud / CalDAV', icon: '☁️', url: 'https://nextcloud.com', androidIntent: 'intent:#Intent;package=at.bitfire.davdroid;end' }
];

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultState() {
  const today = new Date();
  const isoDate = (offsetDays) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  };
  const nextMonth = new Date(today);
  nextMonth.setDate(nextMonth.getDate() + 25);

  return {
    version: 2,
    updatedAt: 0,
    settings: {
      hubName: 'Family Hub',
      theme: 'warm',
      clock24h: false,
      clockSize: 'large',    // compact | medium | large | jumbo
      clockFont: 'modern',   // modern | rounded | editorial | mono | thin
      clockStyle: 'solid',   // solid | gradient | tiles
      standbyIdleMinutes: 5,
      autoWakeLock: true,
      storageMode: 'auto', // auto | local | nas | gas | gdrive
      nasUrl: '',
      gdriveClientId: '',
      weather: {
        city: 'San Francisco',
        lat: 37.7749,
        lon: -122.4194,
        unit: 'F'
      },
      homeAssistant: {
        url: '',
        token: '',
        demoMode: true,
        entities: [
          { id: 'light.living_room', name: 'Living Room', icon: '💡', state: 'on', domain: 'light' },
          { id: 'light.kitchen', name: 'Kitchen Island', icon: '🍳', state: 'on', domain: 'light' },
          { id: 'fan.bedroom', name: 'Bedroom Fan', icon: '🌀', state: 'off', domain: 'fan' },
          { id: 'switch.porch', name: 'Front Porch', icon: '🏡', state: 'off', domain: 'switch' }
        ]
      }
    },
    activeProfileId: 'all',
    profiles: [
      { id: 'all', name: 'Family', emoji: '🏠', color: '#2563eb' }
    ],
    calendars: [
      {
        id: 'cal_local',
        name: 'Household Schedule',
        type: 'local',
        color: '#2563eb',
        profileId: 'all',
        enabled: true,
        url: ''
      }
    ],
    localEvents: [
      {
        id: 'ev1',
        calendarId: 'cal_local',
        title: 'Family Dinner & Board Games',
        date: isoDate(0),
        startTime: '18:30',
        endTime: '20:30',
        allDay: false,
        location: 'Dining Room',
        profileId: 'all'
      },
      {
        id: 'ev2',
        calendarId: 'cal_local',
        title: 'Soccer Practice',
        date: isoDate(1),
        startTime: '16:00',
        endTime: '17:30',
        allDay: false,
        location: 'Community Park',
        profileId: 'all'
      },
      {
        id: 'ev3',
        calendarId: 'cal_local',
        title: 'Dentist Appointment',
        date: isoDate(2),
        startTime: '10:30',
        endTime: '11:30',
        allDay: false,
        location: 'Downtown Dental',
        profileId: 'all'
      }
    ],
    reminders: [
      { id: 'rem1', text: 'Sign school permission slip', done: false, profileId: 'all', time: '5:00 PM' },
      { id: 'rem2', text: 'Water patio plants', done: false, profileId: 'all', time: 'Today' },
      { id: 'rem3', text: 'Pick up dry cleaning', done: true, profileId: 'all', time: 'Done' }
    ],
    chores: [
      { id: 'ch1', text: 'Unload dishwasher', done: true, profileId: 'all', freq: 'Daily' },
      { id: 'ch2', text: 'Feed the dog', done: false, profileId: 'all', freq: 'Daily' },
      { id: 'ch3', text: 'Take out recycling', done: false, profileId: 'all', freq: 'Weekly' },
      { id: 'ch4', text: 'Tidy living room', done: false, profileId: 'all', freq: 'Daily' }
    ],
    groceries: [
      { id: 'gr1', text: 'Oat milk', done: false, aisle: 'Dairy' },
      { id: 'gr2', text: 'Fresh berries & bananas', done: false, aisle: 'Produce' },
      { id: 'gr3', text: 'Sourdough bread', done: false, aisle: 'Bakery' },
      { id: 'gr4', text: 'Coffee beans', done: true, aisle: 'Pantry' }
    ],
    meals: [
      { day: 'Mon', meal: 'Sheet-pan Lemon Chicken & Veggies' },
      { day: 'Tue', meal: 'Taco Tuesday (Black Bean & Avocado)' },
      { day: 'Wed', meal: 'Creamy Pesto Pasta + Salad' },
      { day: 'Thu', meal: 'Teriyaki Salmon Bowls' },
      { day: 'Fri', meal: 'Homemade Pizza Night 🍕' },
      { day: 'Sat', meal: 'Burgers on the Grill' },
      { day: 'Sun', meal: 'Slow-Cooker Chili & Cornbread' }
    ],
    notes: [
      { id: 'n1', text: 'Wi-Fi Guest Pass: SunnyHome2026', color: '#fef08a', author: 'Family' },
      { id: 'n2', text: 'Package arriving tomorrow — needs signature!', color: '#bfdbfe', author: 'Family' },
      { id: 'n3', text: 'Library books due Friday 📚', color: '#bbf7d0', author: 'Family' }
    ],
    photoAlbums: [],
    photos: [
      {
        id: 'ph1',
        placeholder: true,
        url: 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e3a8a"/><stop offset="55%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient></defs><rect width="800" height="500" fill="url(#g1)"/><circle cx="620" cy="130" r="64" fill="#fef08a" opacity="0.9"/><path d="M0 370 Q200 250 400 340 T800 310 L800 500 L0 500 Z" fill="#1e293b" opacity="0.85"/><path d="M0 420 Q260 330 520 410 T800 380 L800 500 L0 500 Z" fill="#0f172a"/></svg>`),
        caption: 'Connect Google Photos, Amazon Photos, iCloud, or NAS /photos!'
      },
      {
        id: 'ph2',
        placeholder: true,
        url: 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><defs><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#065f46"/><stop offset="60%" stop-color="#10b981"/><stop offset="100%" stop-color="#a7f3d0"/></linearGradient></defs><rect width="800" height="500" fill="url(#g2)"/><circle cx="200" cy="140" r="52" fill="#ecfdf5" opacity="0.85"/><path d="M0 380 Q180 280 390 360 T800 330 L800 500 L0 500 Z" fill="#064e3b" opacity="0.9"/></svg>`),
        caption: 'Morning Meadow — DockyDroid Frame'
      }
    ],
    cards: [
      { id: 'card_cal', type: 'calendar', title: 'Today & Upcoming', size: 'size-lg', config: { view: 'agenda', showQuickApps: true } },
      { id: 'card_weather', type: 'weather', title: 'Weather', size: 'size-md', config: {} },
      { id: 'card_ink', type: 'whiteboard', title: 'Freeform Sketch & Pen Pad', size: 'size-lg', config: { paper: 'dots', penOnly: false, dataUrl: '' } },
      { id: 'card_chores', type: 'chores', title: 'Chores', size: 'size-sm', config: {} },
      { id: 'card_groceries', type: 'groceries', title: 'Groceries', size: 'size-sm', config: {} },
      { id: 'card_reminders', type: 'reminders', title: 'Reminders', size: 'size-sm', config: {} },
      { id: 'card_meals', type: 'meals', title: 'Weekly Meal Plan', size: 'size-md', config: {} },
      { id: 'card_notes', type: 'notes', title: 'Sticky Notes', size: 'size-md', config: {} },
      { id: 'card_ha', type: 'smarthome', title: 'Smart Home', size: 'size-md', config: {} },
      { id: 'card_cd', type: 'countdown', title: 'Countdown', size: 'size-sm', config: { label: 'Winter Holiday 🎄', targetDate: nextMonth.toISOString().slice(0, 10) } },
      { id: 'card_timer', type: 'timer', title: 'Kitchen Timer', size: 'size-sm', config: {} },
      { id: 'card_photos', type: 'photos', title: 'Family Photos', size: 'size-sm', config: { intervalSec: 10 } },
      { id: 'card_trivia', type: 'trivia', title: 'Daily Trivia', size: 'size-sm', config: {} }
    ]
  };
}
