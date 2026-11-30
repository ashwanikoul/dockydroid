// ============================================================================
// DockyDroid — Open-Meteo Weather Service (100% Free, No API Key Required)
// ============================================================================

const WMO_CODES = {
  0: ['☀️', 'Clear Sky'],
  1: ['🌤️', 'Mainly Clear'],
  2: ['⛅', 'Partly Cloudy'],
  3: ['☁️', 'Overcast'],
  45: ['🌫️', 'Foggy'],
  48: ['🌫️', 'Rime Fog'],
  51: ['🌦️', 'Light Drizzle'],
  53: ['🌦️', 'Drizzle'],
  55: ['🌧️', 'Heavy Drizzle'],
  61: ['🌦️', 'Light Rain'],
  63: ['🌧️', 'Rain'],
  65: ['🌧️', 'Heavy Rain'],
  66: ['🌨️', 'Freezing Rain'],
  67: ['🌨️', 'Heavy Freezing Rain'],
  71: ['❄️', 'Light Snow'],
  73: ['❄️', 'Snow'],
  75: ['❄️', 'Heavy Snow'],
  77: ['🌨️', 'Snow Grains'],
  80: ['🌦️', 'Rain Showers'],
  81: ['🌧️', 'Heavy Showers'],
  82: ['⛈️', 'Violent Showers'],
  85: ['🌨️', 'Snow Showers'],
  86: ['❄️', 'Heavy Snow Showers'],
  95: ['⛈️', 'Thunderstorm'],
  96: ['⛈️', 'Thunderstorm & Hail'],
  99: ['⛈️', 'Severe Thunderstorm']
};

export function describeWmo(code) {
  return WMO_CODES[code] || ['🌡️', 'Fair'];
}

export async function fetchWeather(lat, lon, unit = 'F') {
  const tempUnit = unit === 'C' ? 'celsius' : 'fahrenheit';
  const windUnit = unit === 'C' ? 'kmh' : 'mph';
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&temperature_unit=${tempUnit}&wind_speed_unit=${windUnit}&timezone=auto&forecast_days=5`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather HTTP ${res.status}`);
  const data = await res.json();

  const cur = data.current || {};
  const [emoji, label] = describeWmo(cur.weather_code);

  const days = (data.daily?.time || []).map((t, i) => {
    const [dEmoji, dLabel] = describeWmo(data.daily.weather_code[i]);
    const dateObj = new Date(t + 'T12:00:00');
    return {
      dayName: i === 0 ? 'Today' : dateObj.toLocaleDateString(undefined, { weekday: 'short' }),
      emoji: dEmoji,
      label: dLabel,
      high: Math.round(data.daily.temperature_2m_max[i]),
      low: Math.round(data.daily.temperature_2m_min[i]),
      precip: data.daily.precipitation_probability_max?.[i] ?? 0
    };
  });

  return {
    temp: Math.round(cur.temperature_2m ?? 0),
    feelsLike: Math.round(cur.apparent_temperature ?? 0),
    humidity: Math.round(cur.relative_humidity_2m ?? 0),
    wind: Math.round(cur.wind_speed_10m ?? 0),
    windUnit: unit === 'C' ? 'km/h' : 'mph',
    unit: `°${unit}`,
    emoji,
    label,
    days,
    fetchedAt: Date.now()
  };
}

export async function geocodeCity(query) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=5&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Geocoding failed');
  const data = await res.json();
  return (data.results || []).map((r) => ({
    name: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude
  }));
}
