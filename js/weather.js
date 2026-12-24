// What to wear for today's run, from the Open-Meteo forecast.
//
// Privacy: the only thing sent is a fixed point in central London (no location, no
// account, no key). The answer is kept for an hour on this device.
//
// The rule of thumb runners use: dress for about 10 °C warmer than it feels outside,
// because you warm up within a few minutes. Hard sessions warm you more, so +12.

const URL_ = 'https://api.open-meteo.com/v1/forecast?latitude=51.51&longitude=-0.13'
  + '&hourly=temperature_2m,apparent_temperature,precipitation_probability,wind_speed_10m,weather_code'
  + '&daily=sunrise,sunset&timezone=Europe%2FLondon&forecast_days=7';
// Air quality from the same provider and the same fixed point (European AQI).
const AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=51.51&longitude=-0.13&hourly=european_aqi&timezone=Europe%2FLondon&forecast_days=3';
const KEY = 'rc-wx', TTL = 3600e3;
let sun = {};

export async function forecast() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && Date.now() - c.at < TTL && c.sun) { sun = c.sun; return c.data; }
  } catch {}
  const r = await fetch(URL_, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error('weather ' + r.status);
  const j = await r.json();
  const data = j.hourly.time.map((t, i) => ({ t, temp: j.hourly.temperature_2m[i], feels: j.hourly.apparent_temperature[i], rain: j.hourly.precipitation_probability[i], wind: j.hourly.wind_speed_10m[i], code: j.hourly.weather_code[i] }));
  sun = {};
  (j.daily?.time || []).forEach((d, i) => { sun[d] = { rise: j.daily.sunrise[i].slice(11, 16), set: j.daily.sunset[i].slice(11, 16) }; });
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data, sun })); } catch {}
  return data;
}

/** Sunrise and sunset ("HH:MM") for a date, once the forecast has been read. */
export const sunTimes = date => sun[date] || null;

/** European AQI by hour ({ 'YYYY-MM-DDTHH:00': aqi }), cached for an hour. */
export async function airQuality() {
  try { const c = JSON.parse(localStorage.getItem('rc-aq') || 'null'); if (c && Date.now() - c.at < TTL) return c.data; } catch {}
  const r = await fetch(AQ_URL, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error('air ' + r.status);
  const j = await r.json();
  const data = Object.fromEntries(j.hourly.time.map((t, i) => [t, j.hourly.european_aqi[i]]));
  try { localStorage.setItem('rc-aq', JSON.stringify({ at: Date.now(), data })); } catch {}
  return data;
}
export const aqiWord = v => v == null ? null : v <= 20 ? 'good' : v <= 40 ? 'fair' : v <= 60 ? 'moderate' : v <= 80 ? 'poor' : v <= 100 ? 'very poor' : 'extremely poor';

/** The week ahead: the driest morning for the long run. */
export function driestDay(data, dates) {
  const score = d => { const hrs = data.filter(x => x.t.slice(0, 10) === d && +x.t.slice(11, 13) >= 8 && +x.t.slice(11, 13) < 12); return hrs.length ? { d, rain: Math.max(...hrs.map(x => x.rain ?? 0)), wind: Math.max(...hrs.map(x => x.wind ?? 0)) } : null; };
  const xs = dates.map(score).filter(Boolean);
  return xs.length ? xs.sort((a, b) => a.rain - b.rain || a.wind - b.wind)[0] : null;
}

// The hours a run is likely: from now (today) or the morning (another day), 2 hours.
export function runWindow(data, date, now = new Date()) {
  const today = date === localYmd(now);
  const from = today ? Math.max(6, now.getHours()) : 8;
  const hrs = data.filter(x => x.t.slice(0, 10) === date && +x.t.slice(11, 13) >= from && +x.t.slice(11, 13) < from + 2);
  return hrs.length ? { hrs, from } : null;
}
const localYmd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function advice(hrs, type = 'easy') {
  const avg = k => hrs.reduce((a, x) => a + x[k], 0) / hrs.length;
  const temp = avg('temp'), feels = avg('feels');
  const rain = Math.max(...hrs.map(x => x.rain ?? 0)), wind = Math.max(...hrs.map(x => x.wind ?? 0));
  const hard = ['tempo', 'intervals', 'tt', 'race', 'hills', 'reps', 'fartlek'].includes(type);
  const e = feels + (hard ? 12 : 10);
  let top, legs, extra = [];
  if (e >= 24) { top = 'vest or light T-shirt'; legs = 'shorts'; }
  else if (e >= 19) { top = 'T-shirt'; legs = 'shorts'; }
  else if (e >= 15) { top = 'T-shirt (long sleeves if you feel the cold)'; legs = 'shorts'; }
  else if (e >= 10) { top = 'long-sleeve top'; legs = 'shorts or tights'; }
  else if (e >= 5) { top = 'long-sleeve top and a light jacket'; legs = 'tights'; extra.push('gloves'); }
  else { top = 'warm base layer and a jacket'; legs = 'tights'; extra.push('gloves', 'a hat'); }
  if (rain >= 50) extra.push(e >= 19 ? 'a cap for the rain' : 'a light rain jacket');
  else if (wind >= 25 && e < 19) extra.push('a windproof layer');
  const notes = [];
  if (temp <= 1) notes.push('Watch for ice.');
  if (wind >= 30) notes.push('Windy: start into the wind, finish with it behind you.');
  if (feels >= 22) notes.push('Warm: take water and run by effort, not pace.');
  if (hard && e < 15) notes.push('Warm up well before the fast part.');
  const icon = rain >= 50 ? 'rain' : temp <= 3 ? 'snow' : 'cloud';
  return {
    icon, temp: Math.round(temp), feels: Math.round(feels), rain, wind: Math.round(wind),
    wear: `${cap(top)}, ${legs}${extra.length ? `, ${extra.join(' and ')}` : ''}.`,
    note: notes.join(' '),
  };
}
const cap = s => s[0].toUpperCase() + s.slice(1);
