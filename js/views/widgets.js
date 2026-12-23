// Visual pieces shared by views: horizontal scrollers, the session card
// with its structure bar, the weekly track ring, race-bib milestones and the
// consistency map. All drawn from the user's own data.

import { h, countUp } from '../ui.js';
import { SESSION_INFO, HARD_TYPES } from '../plan.js';
import { ymd, fmtDate, fmtTime, addDays, daysBetween, mondayOf, parseYmd, DAY_NAMES, MONTHS } from '../util.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); return e; };
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- horizontal scroller with snap and page dots ----
export function scroller(items, { label, cls = '', dots = true, startEnd = false } = {}) {
  const track = h('div', { class: 'scroller ' + cls, role: 'list', 'aria-label': label, tabindex: '0' }, ...items.map(it => { it.setAttribute('role', 'listitem'); return it; }));
  if (!dots || items.length < 3) {
    if (startEnd) requestAnimationFrame(() => { track.scrollLeft = track.scrollWidth; });
    return h('div', { class: 'scroller-wrap' }, track);
  }
  const pips = items.map(() => h('i'));
  const bar = h('div', { class: 'pips', 'aria-hidden': 'true' }, ...pips);
  const mark = () => {
    const max = track.scrollWidth - track.clientWidth;
    const k = max > 0 ? track.scrollLeft / max : 0;
    const i = Math.round(k * (items.length - 1));
    pips.forEach((p, j) => p.classList.toggle('on', j === i));
    track.classList.toggle('at-start', track.scrollLeft < 4);
    track.classList.toggle('at-end', track.scrollLeft > max - 4);
  };
  track.addEventListener('scroll', mark, { passive: true });
  requestAnimationFrame(() => { if (startEnd) track.scrollLeft = track.scrollWidth; mark(); });
  return h('div', { class: 'scroller-wrap' }, track, bar);
}

// ---- session colours ----
export function kindOf(s) {
  if (s.noRun) return 'other';
  if (s.type === 'tt' || s.type === 'race') return 'test';
  if (HARD_TYPES.has(s.type)) return 'quality';
  if (s.type === 'long') return 'long';
  return 'easy';
}
const PACE_CLASS = { E: 'p-e', M: 'p-m', HM: 'p-m', T: 'p-t', I: 'p-i', R: 'p-r', race: 'p-i' };

// A bar showing the shape of a session: warm-up, the reps, cool-down.
export function structureBar(s) {
  const parts = s.parts || [];
  const known = parts.reduce((a, p) => a + (p.mins || 0), 0);
  const unknown = parts.filter(p => !p.mins);
  const rest = Math.max(s.mins - known, unknown.length * 2);
  const bar = h('div', { class: 'sbar', 'aria-hidden': 'true' });
  for (const p of parts) {
    const w = p.mins || rest / Math.max(1, unknown.length);
    const cls = PACE_CLASS[p.pace] || 'p-e';
    if (p.reps && p.reps > 1) {
      const seg = h('div', { class: 'reps', style: { flex: String(w) } });
      for (let i = 0; i < Math.min(p.reps, 12); i++) seg.append(h('i', { class: cls }));
      bar.append(seg);
    } else bar.append(h('i', { class: cls, style: { flex: String(w) } }));
  }
  return bar;
}

// A card for one session, used in scrollers.
export function sessionCard(s, { today = ymd(), onclick } = {}) {
  const d = parseYmd(s.date);
  const n = daysBetween(today, s.date);
  const when = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${DAY_NAMES[d.getDay()]} ${d.getDate()}`;
  const kind = kindOf(s);
  const big = s.type === 'race' ? 'Race' : String(Math.round(s.mins));
  return h('button', { class: `scard k-${kind}${s.done ? ' done' : ''}`, type: 'button', onclick, 'aria-label': `${when}: ${s.title}${s.done ? ', done' : ''}` },
    h('div', { class: 'sc-top' }, h('span', {}, when), s.done ? h('span', { class: 'sc-done' }, 'Done') : kind === 'quality' || kind === 'test' ? h('span', { class: 'sc-tag' }, kind === 'test' ? 'Test' : 'Quality') : null),
    h('div', { class: 'sc-big' }, h('b', {}, big), s.type === 'race' ? null : h('small', {}, 'min')),
    h('div', { class: 'sc-name' }, SESSION_INFO[s.type]?.name || s.title),
    s.noRun ? h('div', { class: 'sbar empty' }) : structureBar(s));
}

// ---- weekly track ring: minutes done round a 400 m track ----
export function trackRing(done, planned, { size = 148 } = {}) {
  const W = size, H = Math.round(size * 0.72), sw = 9;
  const x0 = sw, x1 = W - sw, y0 = sw, y1 = H - sw, r = (y1 - y0) / 2;
  // Start on the home straight, like a finish line, and run anticlockwise.
  const path = (inset) => {
    const a = x0 + r, b = x1 - r, t = y0 + inset, bo = y1 - inset, rr = r - inset;
    return `M${(a + b) / 2},${bo} H${a} A${rr},${rr} 0 0 1 ${a},${t} H${b} A${rr},${rr} 0 0 1 ${b},${bo} Z`;
  };
  const k = planned > 0 ? Math.min(1, done / planned) : 0;
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'track-ring', role: 'img', 'aria-label': `${Math.round(done)} of ${Math.round(planned)} minutes this week` });
  el.append(svg('path', { d: path(0), class: 'tr-base', 'stroke-width': sw, fill: 'none' }));
  el.append(svg('path', { d: path(sw * 1.25), class: 'tr-lane', fill: 'none' }));
  const prog = svg('path', { d: path(0), class: 'tr-prog', 'stroke-width': sw, fill: 'none', pathLength: 100, 'stroke-dasharray': `${k * 100} 100`, 'stroke-linecap': 'round' });
  if (k > 0) el.append(prog);
  if (!reduceMotion() && k > 0) prog.animate([{ strokeDasharray: '0 100' }, { strokeDasharray: `${k * 100} 100` }], { duration: 1100, easing: 'cubic-bezier(.22,1,.36,1)' });
  const num = h('b', {}, '0');
  countUp(num, done, x => String(Math.round(x)), 900);
  return h('div', { class: 'ring-wrap', style: { width: W + 'px' } }, el,
    h('div', { class: 'ring-mid' }, num, h('small', {}, `of ${Math.round(planned)} min`)));
}

// ---- milestones as race bibs ----
const LADDERS = [
  { key: 'km', label: 'km run in total', steps: [25, 50, 100, 250, 500, 1000, 2000], value: st => st.runs.reduce((a, r) => a + (r.distance || 0), 0) / 1000, fmt: v => String(v) },
  { key: 'long', label: 'min in one run', steps: [30, 45, 60, 90, 120, 150, 180], value: st => Math.max(0, ...st.runs.map(r => r.duration / 60)), fmt: v => String(v) },
  { key: 'dist', label: 'in one run', steps: [5, 10, 21.1, 42.2], value: st => Math.max(0, ...st.runs.map(r => (r.distance || 0) / 1000)) + 0.05, fmt: v => v === 21.1 ? 'Half' : v === 42.2 ? 'Full' : v + 'K', name: v => v === 21.1 ? 'half marathon in one run' : v === 42.2 ? 'marathon in one run' : 'in one run' },
  { key: 'pb5', label: '5K', steps: [35, 30, 27.5, 25, 22.5, 20, 18], lower: true, value: st => { const f = st.runs.filter(r => r.distance >= 4950 && r.distance <= 5300).map(r => r.duration / r.distance * 5000 / 60); return f.length ? Math.min(...f) : null; }, fmt: v => 'Sub ' + fmtTime(v * 60).replace(/:00$/, ''), name: () => 'personal best' },
  { key: 'streak', label: 'weeks in a row', steps: [2, 4, 8, 12, 26, 52], value: st => weekStreak(st.runs).best, fmt: v => String(v), name: () => 'weeks in a row with 2+ runs' },
  { key: 'ticks', label: 'plan sessions done', steps: [5, 10, 25, 50, 100], value: st => (st.plan?.weeks || []).reduce((a, w) => a + w.sessions.filter(s => s.done && !s.noRun).length, 0), fmt: v => String(v) },
];

export function milestones(st) {
  const out = [];
  for (const L of LADDERS) {
    const v = L.value(st);
    if (v == null && L.lower) { out.push({ big: L.fmt(L.steps[0]), sub: L.name?.(L.steps[0]) || L.label, earned: false, k: 0, hint: 'Log a 5K to start' }); continue; }
    const hit = L.steps.filter(s => L.lower ? v < s : v >= s);
    const next = L.steps.find(s => !(L.lower ? v < s : v >= s));
    if (hit.length) out.push({ big: L.fmt(hit[hit.length - 1]), sub: L.name?.(hit[hit.length - 1]) || L.label, earned: true });
    if (next != null) {
      const prev = hit.length ? hit[hit.length - 1] : (L.lower ? next * 1.2 : 0);
      const k = L.lower ? Math.max(0, Math.min(1, (prev - v) / (prev - next))) : Math.max(0, Math.min(1, (v - prev) / (next - prev)));
      const togo = L.lower ? `${fmtTime((v - next) * 60)} to go` : L.key === 'km' ? `${Math.ceil(next - v)} km to go` : L.key === 'long' ? `${Math.ceil(next - v)} min longer` : L.key === 'dist' ? `${(next - v + 0.05).toFixed(1)} km further` : `${Math.ceil(next - v)} to go`;
      out.push({ big: L.fmt(next), sub: L.name?.(next) || L.label, earned: false, k, hint: togo });
    }
  }
  return out.sort((a, b) => (b.earned - a.earned) || ((b.k || 0) - (a.k || 0)));
}

export function bib(m) {
  const fill = h('i', { style: { width: Math.round((m.k || 0) * 100) + '%' } });
  return h('div', { class: 'bib-card' + (m.earned ? ' earned' : '') },
    h('span', { class: 'pin tl' }), h('span', { class: 'pin tr' }), h('span', { class: 'pin bl' }), h('span', { class: 'pin br' }),
    h('div', { class: 'bc-big' }, m.big),
    h('div', { class: 'bc-sub' }, m.sub),
    m.earned ? h('div', { class: 'bc-hint' }, 'Earned') : h('div', { class: 'bc-prog' }, h('div', { class: 'bc-track' }, fill), h('div', { class: 'bc-hint' }, m.hint)));
}

// ---- consistency: weeks in a row and a year-long map ----
export function weekStreak(runs, today = ymd()) {
  const per = new Map();
  for (const r of runs) { const m = mondayOf(r.date); per.set(m, (per.get(m) || 0) + 1); }
  let best = 0, run = 0, cur = 0;
  const weeks = [...per.keys()].sort();
  if (!weeks.length) return { best: 0, current: 0 };
  for (let m = weeks[0]; m <= mondayOf(today); m = addDays(m, 7)) {
    if ((per.get(m) || 0) >= 2) { run++; best = Math.max(best, run); } else if (m !== mondayOf(today)) run = 0;
  }
  // Current streak counts back from last week (this week may still be in progress).
  for (let m = mondayOf(today); ; m = addDays(m, -7)) {
    const n = per.get(m) || 0;
    if (n >= 2) cur++; else if (m !== mondayOf(today)) break;
    if (cur > 520) break;
  }
  return { best, current: cur };
}

export function consistencyMap(runs, { weeks = 52, today = ymd() } = {}) {
  const mins = new Map();
  for (const r of runs) mins.set(r.date, (mins.get(r.date) || 0) + r.duration / 60);
  const start = addDays(mondayOf(today), -7 * (weeks - 1));
  const grid = h('div', { class: 'cmap', style: { gridTemplateColumns: `repeat(${weeks}, var(--cell))` }, role: 'img', 'aria-label': `Runs by day, last ${weeks} weeks` });
  const months = h('div', { class: 'cmap-months', style: { gridTemplateColumns: `repeat(${weeks}, var(--cell))` }, 'aria-hidden': 'true' });
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const mon = addDays(start, 7 * w);
    const mo = parseYmd(mon).getMonth();
    months.append(h('span', {}, mo !== lastMonth ? MONTHS[mo] : ''));
    lastMonth = mo;
    for (let d = 0; d < 7; d++) {
      const date = addDays(mon, d);
      const m = mins.get(date) || 0;
      const lv = date > today ? 'f' : m === 0 ? 0 : m < 25 ? 1 : m < 40 ? 2 : m < 60 ? 3 : 4;
      grid.append(h('i', { class: 'l' + lv + (date === today ? ' now' : ''), style: { gridColumn: String(w + 1), gridRow: String(d + 1) }, title: m ? `${fmtDate(date, { day: true })}: ${Math.round(m)} min` : null }));
    }
  }
  const inner = h('div', { class: 'cmap-inner' }, months, grid);
  const wrap = h('div', { class: 'cmap-scroll', tabindex: '0', 'aria-label': 'consistency map, scroll for earlier weeks' }, inner);
  const days = h('div', { class: 'cmap-days', 'aria-hidden': 'true' }, h('span'), ...['M', '', 'W', '', 'F', '', 'S'].map(d => h('span', {}, d)));
  requestAnimationFrame(() => { wrap.scrollLeft = wrap.scrollWidth; });
  return h('div', { class: 'cmap-row' }, days, wrap);
}

// ---- a highlight tile with an animated number ----
export function tile({ k, v, fmt = x => String(Math.round(x)), unit, sub, onclick, accent = false }) {
  const num = h('b', {}, fmt(0));
  if (typeof v === 'number') countUp(num, v, fmt, 800); else num.textContent = v;
  return h(onclick ? 'button' : 'div', { class: 'htile' + (accent ? ' accent' : ''), type: onclick ? 'button' : null, onclick },
    h('div', { class: 'ht-k' }, k),
    h('div', { class: 'ht-v' }, num, unit ? h('small', {}, unit) : null),
    sub ? h('div', { class: 'ht-sub' }, sub) : null);
}

// ---- stages of a session, labelled (warm-up → main set → cool-down) ----
export function stageBar(s, partText) {
  const parts = s.parts || [];
  if (parts.length < 2) return null;
  return h('div', { class: 'stages' }, structureBar(s),
    h('div', { class: 'stage-labels' }, ...parts.map(p => h('span', {}, p.reps ? `${p.reps} × ${p.work}` : p.mins ? `${p.mins}′ ${p.label.toLowerCase()}` : p.label))));
}

// ---- trends: the last 4 weeks against the 12 before ----
export function trends(runs, today = ymd()) {
  const inWin = (r, a, b) => { const d = daysBetween(r.date, today); return d >= a && d < b; };
  const A = runs.filter(r => inWin(r, 0, 28)), B = runs.filter(r => inWin(r, 28, 112));
  if (B.length < 3 || !A.length) return null;
  const easy = rs => rs.filter(r => r.distance && r.kind !== 'race' && r.kind !== 'time trial').map(r => r.duration / (r.distance / 1000)).sort((a, b) => a - b);
  const med = xs => xs.length ? xs[Math.floor(xs.length / 2)] : null;
  const out = [
    { k: 'Runs a week', a: A.length / 4, b: B.length / 12, fmt: x => x.toFixed(1), higher: true },
    { k: 'Minutes a week', a: A.reduce((s, r) => s + r.duration, 0) / 60 / 4, b: B.reduce((s, r) => s + r.duration, 0) / 60 / 12, fmt: x => String(Math.round(x)), higher: true },
    { k: 'Longest run', a: Math.max(...A.map(r => r.duration)) / 60, b: Math.max(...B.map(r => r.duration)) / 60, fmt: x => String(Math.round(x)), unit: 'min', higher: true },
  ];
  const ea = med(easy(A)), eb = med(easy(B));
  if (ea && eb) out.push({ k: 'Typical pace', a: ea, b: eb, fmt: x => fmtTime(x), unit: '/km', higher: false });
  return out;
}

export function trendTile(t) {
  const ch = t.b ? t.a / t.b - 1 : 0;
  const flat = Math.abs(ch) < 0.03;
  const better = flat ? null : (ch > 0) === t.higher;
  const arrow = flat ? '→' : ch > 0 ? '↑' : '↓';
  return h('div', { class: 'htile trend' },
    h('div', { class: 'ht-k' }, t.k),
    h('div', { class: 'ht-v' }, h('b', {}, t.fmt(t.a)), t.unit ? h('small', {}, t.unit) : null),
    h('div', { class: 'ht-sub' }, h('span', { class: 'arrow ' + (better == null ? 'flat' : better ? 'up' : 'down') }, arrow), ` from ${t.fmt(t.b)}`));
}
