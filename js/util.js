// Small helpers shared by every module: dates, ids, formatting, escaping.

// Local calendar date as YYYY-MM-DD. Never toISOString(): that is UTC and
// shifts runs done just after midnight to the previous day.
export function ymd(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// Parse YYYY-MM-DD at local noon, so adding days never crosses a DST edge.
export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

// Day number of a YYYY-MM-DD date (days since 1970, in UTC so clock changes don't matter).
// Called in tight loops over years of runs and health readings, so results are cached.
const DAY_CACHE = new Map();
export function dayNum(s) {
  let n = DAY_CACHE.get(s);
  if (n === undefined) {
    const [y, m, d] = s.split('-').map(Number);
    n = Math.round(Date.UTC(y, m - 1, d) / 86400000);
    if (DAY_CACHE.size > 20000) DAY_CACHE.clear();
    DAY_CACHE.set(s, n);
  }
  return n;
}

export function daysBetween(a, b) {
  return dayNum(b) - dayNum(a);
}

// Monday of the week containing date s.
export function mondayOf(s) {
  const d = parseYmd(s);
  const dow = (d.getDay() + 6) % 7; // Mon = 0
  return addDays(s, -dow);
}

export function nextMonday(s = ymd()) {
  const m = mondayOf(s);
  return m === s ? s : addDays(m, 7);
}

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dow(s) { return parseYmd(s).getDay(); }

export function fmtDate(s, opts = {}) {
  const d = parseYmd(s);
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const withDay = opts.day ? `${DAY_NAMES[d.getDay()]} ${base}` : base;
  return opts.year ? `${withDay} ${d.getFullYear()}` : withDay;
}

// Sleep per night from Apple Health's sleep pieces (the Watch writes one per sleep
// stage, a few minutes each). Pieces from one source are joined into sleeps: a gap of
// over an hour starts a new one, and overlapping pieces are counted once. A sleep is
// dated by the morning you woke up (one that ends after 18:00 counts for the next day),
// so a lie-in stays whole. A sleep wholly between 11:00 and 19:00 is a nap and doesn't
// count. If the phone and the Watch both recorded a night, the source with more wins.
// Takes [{ a, b, src }] in ms; returns Map 'YYYY-MM-DD' -> seconds asleep.
export function sleepByNight(pieces) {
  const bySrc = new Map();
  for (const p of pieces) { if (!(p.b > p.a)) continue; if (!bySrc.has(p.src)) bySrc.set(p.src, []); bySrc.get(p.src).push(p); }
  const out = new Map();
  for (const list of bySrc.values()) {
    list.sort((x, y) => x.a - y.a);
    const sleeps = [];
    let cur = null, reach = 0; // reach: the furthest end so far, so overlaps count once
    for (const { a, b } of list) {
      if (!cur || a - reach > 3600e3) { cur = { a, b, sec: 0 }; sleeps.push(cur); reach = a; }
      const from = Math.max(a, reach);
      if (b > from) cur.sec += (b - from) / 1000;
      reach = Math.max(reach, b); cur.b = reach;
    }
    const nights = new Map();
    for (const z of sleeps) {
      const s = new Date(z.a), e = new Date(z.b);
      if (ymd(s) === ymd(e) && s.getHours() >= 11 && e.getHours() + e.getMinutes() / 60 <= 19) continue; // a nap
      const night = ymd(new Date(z.b + 6 * 3600e3));
      nights.set(night, (nights.get(night) || 0) + z.sec);
    }
    for (const [d, sec] of nights) out.set(d, Math.max(out.get(d) || 0, sec));
  }
  return out;
}

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

// Seconds -> "m:ss" or "h:mm:ss".
export function fmtTime(sec) {
  if (sec == null || !isFinite(sec)) return '–';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

// Seconds per km -> "m:ss/km".
export function fmtPace(secPerKm, unit = true) {
  if (!secPerKm || !isFinite(secPerKm)) return '–';
  return fmtTime(secPerKm) + (unit ? '/km' : '');
}

export function fmtKm(m, dp = 1) {
  if (m == null) return '–';
  return (m / 1000).toFixed(dp) + ' km';
}

export function fmtMins(min) {
  if (min == null) return '–';
  min = Math.round(min);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// "24:50", "1:50:46" or "24.83" (minutes) -> seconds. Returns null if unreadable.
export function parseTime(str) {
  if (str == null) return null;
  str = String(str).trim();
  if (!str) return null;
  if (/^\d+(\.\d+)?$/.test(str)) return Math.round(parseFloat(str) * 60);
  const parts = str.split(':').map(p => p.trim());
  if (parts.some(p => !/^\d+(\.\d+)?$/.test(p))) return null;
  const n = parts.map(Number);
  if (n.length === 2) return n[0] * 60 + n[1];
  if (n.length === 3) return n[0] * 3600 + n[1] * 60 + n[2];
  return null;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
export function round(x, dp = 0) { const f = 10 ** dp; return Math.round(x * f) / f; }
export function sum(a) { return a.reduce((s, x) => s + (x || 0), 0); }
export function mean(a) { const v = a.filter(x => x != null && isFinite(x)); return v.length ? sum(v) / v.length : null; }
export function median(a) {
  const v = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y);
  if (!v.length) return null;
  const i = Math.floor(v.length / 2);
  return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2;
}
