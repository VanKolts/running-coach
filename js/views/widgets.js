// Visual pieces shared by views: horizontal scrollers, the session card
// with its structure bar, the weekly track ring, race-bib milestones and the
// consistency map. All drawn from the user's own data.

import { h, countUp, scrubbable } from '../ui.js';
import { weekStreak } from '../analysis.js';
import { SESSION_INFO, HARD_TYPES } from '../plan.js';
import { ymd, fmtDate, fmtTime, addDays, daysBetween, mondayOf, parseYmd, DAY_NAMES, MONTHS } from '../util.js';
import { native, shareImage } from '../native.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); return e; };
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Cards in a scroller lean back and shrink a little as they slide off, so the row
// feels like it has depth while it moves.
function depth(track, items) {
  if (reduceMotion()) return;
  let raf = 0;
  const paint = () => {
    raf = 0;
    const r = track.getBoundingClientRect();
    if (!r.width) return;
    // Read every position first, then write: mixing the two forces a layout per card.
    const offs = items.map(it => { const b = it.getBoundingClientRect(); return (b.left + b.width / 2 - (r.left + r.width / 2)) / r.width; }); // -1 … 1
    items.forEach((it, i) => {
      const off = offs[i], a = Math.min(1, Math.abs(off));
      it.style.transform = `perspective(700px) rotateY(${(-off * 10).toFixed(2)}deg) scale(${(1 - a * 0.07).toFixed(3)})`;
      it.style.opacity = String(1 - a * 0.35);
    });
  };
  track.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(paint); }, { passive: true });
  let tries = 0;
  const first = () => { if (!track.isConnected || !track.clientWidth) { if (tries++ < 40) requestAnimationFrame(first); return; } paint(); };
  requestAnimationFrame(first);
}

// ---- horizontal scroller with snap and page dots ----
export function scroller(items, { label, cls = '', dots = true, startEnd = false } = {}) {
  const track = h('div', { class: 'scroller ' + cls, role: 'list', 'aria-label': label, tabindex: '0' }, ...items.map(it => { it.setAttribute('role', 'listitem'); return it; }));
  if (!dots || items.length < 3) {
    depth(track, items);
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
  let markRaf = 0;
  track.addEventListener('scroll', () => { if (!markRaf) markRaf = requestAnimationFrame(() => { markRaf = 0; mark(); }); }, { passive: true });
  depth(track, items);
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
export function trackRing(done, planned, { size = 148, complete = false } = {}) {
  const W = size, H = Math.round(size * 0.72), sw = 9;
  const x0 = sw, x1 = W - sw, y0 = sw, y1 = H - sw, r = (y1 - y0) / 2;
  // Start on the home straight, like a finish line, and run anticlockwise.
  const path = (inset) => {
    const a = x0 + r, b = x1 - r, t = y0 + inset, bo = y1 - inset, rr = r - inset;
    return `M${(a + b) / 2},${bo} H${a} A${rr},${rr} 0 0 1 ${a},${t} H${b} A${rr},${rr} 0 0 1 ${b},${bo} Z`;
  };
  const k = planned > 0 ? Math.min(1, done / planned) : 0;
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'track-ring' + (complete ? ' complete' : ''), role: 'img', 'aria-label': `${Math.round(done)} of ${Math.round(planned)} minutes this week` });
  el.append(svg('path', { d: path(0), class: 'tr-base', 'stroke-width': sw, fill: 'none' }));
  el.append(svg('path', { d: path(sw * 0.7), class: 'tr-infield', stroke: 'none' }));
  el.append(svg('path', { d: path(sw * 1.25), class: 'tr-lane', fill: 'none' }));
  const prog = svg('path', { d: path(0), class: 'tr-prog', 'stroke-width': sw, fill: 'none', pathLength: 100, 'stroke-dasharray': `${k * 100} 100`, 'stroke-linecap': 'round' });
  if (k > 0) el.append(prog);
  if (!reduceMotion() && k > 0) prog.animate([{ strokeDasharray: '0 100' }, { strokeDasharray: `${k * 100} 100` }], { duration: 1100, easing: 'cubic-bezier(.22,1,.36,1)' });
  // A runner on the track: a dot that runs round with the line and stops where the week is.
  if (k > 0) {
    const tip = svg('circle', { r: sw * 0.62, class: 'tr-tip' });
    el.append(tip);
    let tries = 0;
    const go = () => {
      if (!el.isConnected) { if (tries++ < 60) requestAnimationFrame(go); return; }
      const L = prog.getTotalLength(), t0 = performance.now(), ms = reduceMotion() ? 0 : 1100;
      const at = f => { const p = prog.getPointAtLength(L * f); tip.setAttribute('cx', p.x); tip.setAttribute('cy', p.y); };
      const step = now => { const q = ms ? Math.min(1, (now - t0) / ms) : 1; at(k * (1 - Math.pow(1 - q, 4))); if (q < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    };
    requestAnimationFrame(go);
  }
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
  { key: 'pb5', label: '5K', steps: [35, 30, 27.5, 25, 22.5, 20, 18], lower: true, value: st => { const f = st.runs.filter(r => r.distance >= 4950 && r.distance <= 5300).map(r => r.duration / r.distance * 5000 / 60); return f.length ? Math.min(...f) : null; }, fmt: v => fmtTime(v * 60), name: (v, earned) => earned ? '5K, beaten' : '5K time to beat' },
  { key: 'streak', label: 'weeks in a row', steps: [2, 4, 8, 12, 26, 52], value: st => weekStreak(st).best, fmt: v => String(v), name: () => 'weeks in a row on plan (a streak)' },
  { key: 'ticks', label: 'plan sessions done', steps: [5, 10, 25, 50, 100], value: st => (st.plan?.weeks || []).reduce((a, w) => a + w.sessions.filter(s => s.done && !s.noRun).length, 0), fmt: v => String(v) },
];

export function milestones(st) {
  const out = [];
  for (const L of LADDERS) {
    const v = L.value(st);
    if (v == null && L.lower) { out.push({ big: L.fmt(L.steps[0]), sub: L.name?.(L.steps[0], false) || L.label, earned: false, k: 0, hint: 'Log a 5K to start' }); continue; }
    const hit = L.steps.filter(s => L.lower ? v < s : v >= s);
    const next = L.steps.find(s => !(L.lower ? v < s : v >= s));
    if (hit.length) out.push({ big: L.fmt(hit[hit.length - 1]), sub: L.name?.(hit[hit.length - 1], true) || L.label, earned: true });
    if (next != null) {
      const prev = hit.length ? hit[hit.length - 1] : (L.lower ? next * 1.2 : 0);
      const k = L.lower ? Math.max(0, Math.min(1, (prev - v) / (prev - next))) : Math.max(0, Math.min(1, (v - prev) / (next - prev)));
      const togo = L.lower ? `${fmtTime((v - next) * 60)} to go` : L.key === 'km' ? `${Math.ceil(next - v)} km to go` : L.key === 'long' ? `${Math.ceil(next - v)} min longer` : L.key === 'dist' ? `${(next - v + 0.05).toFixed(1)} km further` : `${Math.ceil(next - v)} to go`;
      out.push({ big: L.fmt(next), sub: L.name?.(next, false) || L.label, earned: false, k, hint: togo });
    }
  }
  // The closest ones to earn first; the ones you've earned after them.
  return out.sort((a, b) => (a.earned - b.earned) || ((b.k || 0) - (a.k || 0)));
}

export function bib(m) {
  const fill = h('i', { style: { width: Math.round((m.k || 0) * 100) + '%' } });
  return h('div', { class: 'bib-card' + (m.earned ? ' earned' : '') },
    h('span', { class: 'pin tl' }), h('span', { class: 'pin tr' }), h('span', { class: 'pin bl' }), h('span', { class: 'pin br' }),
    // Long labels (5K times, "Half") get a smaller size so they always fit the bib.
    h('div', { class: 'bc-big' + (String(m.big).length > 4 ? ' long' : '') }, m.big),
    h('div', { class: 'bc-sub' }, m.sub),
    m.earned ? h('div', { class: 'bc-hint' }, 'Earned') : h('div', { class: 'bc-prog' }, h('div', { class: 'bc-track' }, fill), h('div', { class: 'bc-hint' }, m.hint)));
}

// ---- consistency: a year-long map ----

export function consistencyMap(runs, { weeks = 52, today = ymd(), cell } = {}) {
  const mins = new Map(), byDay = new Map();
  for (const r of runs) { mins.set(r.date, (mins.get(r.date) || 0) + r.duration / 60); byDay.set(r.date, [...(byDay.get(r.date) || []), r]); }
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
      const rs = byDay.get(date) || [];
      const km = rs.reduce((a, r) => a + (r.distance || 0), 0) / 1000;
      const tip = date > today ? '' : rs.length ? `${Math.round(m)} min${km ? ` · ${km.toFixed(1)} km` : ''}${rs.length > 1 ? ` · ${rs.length} runs` : ''}` : 'No run';
      grid.append(h('i', { class: 'l' + lv + (date === today ? ' now' : ''), style: { gridColumn: String(w + 1), gridRow: String(d + 1) }, 'data-date': date, 'data-tip': tip, title: m ? `${fmtDate(date, { day: true })}: ${Math.round(m)} min` : null }));
    }
  }
  const inner = h('div', { class: 'cmap-inner' }, months, grid);
  const wrap = h('div', { class: 'cmap-scroll', tabindex: '0', 'aria-label': 'consistency map, scroll for earlier weeks' }, inner);
  if (cell) wrap.style.setProperty('--cell', cell + 'px');
  const days = h('div', { class: 'cmap-days', 'aria-hidden': 'true', style: cell ? { gridTemplateRows: `15px repeat(7, ${cell}px)` } : null }, h('span'), ...['M', '', 'W', '', 'F', '', 'S'].map(d => h('span', { style: cell ? { lineHeight: cell + 'px' } : null }, d)));
  requestAnimationFrame(() => { wrap.scrollLeft = wrap.scrollWidth; });
  const host = h('div', { class: 'cmap-row' }, days, wrap);
  // Hold a day to see it (the map still scrolls sideways with a normal swipe).
  scrubbable(host, (cx, cy) => {
    const el = document.elementFromPoint(cx, cy);
    if (!el?.dataset?.date || !el.dataset.tip) return null;
    const r = el.getBoundingClientRect(), hr = host.getBoundingClientRect();
    return { key: el.dataset.date, x: r.left - hr.left + r.width / 2, lines: [fmtDate(el.dataset.date, { day: true, year: true }), el.dataset.tip], hl: el };
  });
  host.__noImmediate = true;
  return host;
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

export { trends } from '../analysis.js';

export function trendTile(t) {
  const ch = t.b ? t.a / t.b - 1 : 0;
  const flat = Math.abs(ch) < 0.03;
  const better = flat ? null : (ch > 0) === t.higher;
  const arrow = flat ? '→' : ch > 0 ? '↑' : '↓';
  return h('div', { class: 'htile trend' },
    h('div', { class: 'ht-k' }, t.k),
    h('div', { class: 'ht-v' }, h('b', {}, t.fmt(t.a)), t.unit ? h('small', {}, t.unit) : null),
    h('div', { class: 'ht-sub' }, h('span', { class: 'arrow ' + (better == null ? 'flat' : better ? 'up' : 'down') }, arrow), ` from ${t.fmt(t.b)}${t.unit === '/km' && !flat ? (ch < 0 ? ', faster' : ', slower') : ''}`));
}

// ---- a shareable image of a run (1080 × 1350, portrait for stories and feeds) ----
export async function runCardBlob(r, { zone, style = 'card', hideTimes = false } = {}) {
  if (style === 'postcard' || style === 'bib' || (style === 'lanes' && r.splits?.filter(x => x.km >= 0.99).length >= 2)) return styledCard(r, { style, hideTimes });
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const NUM = '"DIN Alternate", "DIN Condensed", "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';
  const SANS = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
  g.fillStyle = '#0b2545'; g.fillRect(0, 0, W, H);
  // Track lanes in the corner, the app's motif.
  g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 3;
  for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(W + 40, H + 40, 260 + i * 46, Math.PI, Math.PI * 1.5); g.stroke(); }
  const pad = 88;
  g.fillStyle = '#f0612e'; g.beginPath(); g.arc(pad + 9, pad + 14, 9, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#c9d6ea'; g.font = `600 34px ${SANS}`; g.textBaseline = 'middle';
  const d = parseYmd(r.date);
  const kind = r.kind && r.kind !== 'run' ? r.kind[0].toUpperCase() + r.kind.slice(1) : 'Run';
  g.fillText(`${kind} · ${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`, pad + 32, pad + 15);
  // Route, if there is one.
  const yNums = H - pad - 110, yBig = yNums - 150;
  let top = pad + 110;
  if (r.route?.length > 5) {
    const lats = r.route.map(p => p[0]), lons = r.route.map(p => p[1]);
    const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
    const k = Math.cos((la0 + la1) / 2 * Math.PI / 180);
    const bw = W - pad * 2, bh = yBig - 260 - top;
    const S = Math.min(bw / ((lo1 - lo0) * k || 1e-4), bh / ((la1 - la0) || 1e-4));
    const ox = pad + (bw - (lo1 - lo0) * k * S) / 2, oy = top + (bh - (la1 - la0) * S) / 2;
    const P = p => [ox + (p[1] - lo0) * k * S, oy + (la1 - p[0]) * S];
    g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 26; g.beginPath(); r.route.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = 9; g.stroke();
    const [sx, sy] = P(r.route[0]), [ex, ey] = P(r.route[r.route.length - 1]);
    g.fillStyle = '#5fd39a'; g.beginPath(); g.arc(sx, sy, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f0612e'; g.beginPath(); g.arc(ex, ey, 16, 0, Math.PI * 2); g.fill();
  } else {
    // No GPS: a 400 m track, lanes and all.
    const cx = W / 2, cy = top + (yBig - 260 - top) / 2, len = 300;
    for (let i = 0; i < 6; i++) {
      const rr = 110 + i * 22;
      g.strokeStyle = i === 0 ? '#ffffff' : 'rgba(255,255,255,' + (0.22 - i * 0.03) + ')'; g.lineWidth = i === 0 ? 9 : 3;
      g.beginPath(); g.moveTo(cx - len / 2, cy + rr); g.lineTo(cx + len / 2, cy + rr); g.arc(cx + len / 2, cy, rr, Math.PI / 2, -Math.PI / 2, true);
      g.lineTo(cx - len / 2, cy - rr); g.arc(cx - len / 2, cy, rr, -Math.PI / 2, Math.PI / 2, true); g.stroke();
    }
    g.fillStyle = '#f0612e'; g.fillRect(cx + 40, cy + 104, 6, 132);
  }
  // Headline distance.
  g.textBaseline = 'alphabetic'; g.fillStyle = '#ffffff';
  const big = r.distance ? (r.distance / 1000).toFixed(2) : fmtTime(r.duration);
  g.font = `700 260px ${NUM}`; g.fillText(big, pad - 8, yBig);
  const bigW = g.measureText(big).width;
  if (r.distance) { g.font = `600 64px ${SANS}`; g.fillStyle = '#c9d6ea'; g.fillText('km', pad + bigW + 14, yBig); }
  // Three numbers.
  const y = yNums;
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2; g.beginPath(); g.moveTo(pad, y - 90); g.lineTo(W - pad, y - 90); g.stroke();
  const pace = r.distance ? r.duration / (r.distance / 1000) : null;
  const cols = [r.distance && !hideTimes ? [fmtTime(r.duration), 'time'] : null, pace && !hideTimes ? [fmtTime(pace), 'per km'] : null, r.avgHR ? [String(r.avgHR), zone ? `bpm · zone ${zone}` : 'bpm'] : null].filter(Boolean);
  cols.forEach(([v, l], i) => {
    const x = pad + i * ((W - pad * 2) / 3);
    g.fillStyle = '#ffffff'; g.font = `700 84px ${NUM}`; g.fillText(v, x, y);
    g.fillStyle = '#c9d6ea'; g.font = `500 32px ${SANS}`; g.fillText(l, x, y + 48);
  });
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `600 30px ${SANS}`; g.fillText('Run Coach', pad, H - pad + 30);
  return new Promise(res => c.toBlob(res, 'image/png'));
}

// Three more looks for the shared picture: a postcard, a race bib, one lane per km.
function styledCard(r, { style, hideTimes }) {
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const NUM = '"DIN Alternate", "DIN Condensed", "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';
  const SANS = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
  const d = parseYmd(r.date), when = `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const km = r.distance ? (r.distance / 1000).toFixed(r.distance >= 10000 ? 1 : 2) : null;
  const pace = r.distance ? r.duration / (r.distance / 1000) : null;
  const facts = [km ? `${km} km` : null, hideTimes ? null : fmtTime(r.duration), pace && !hideTimes ? `${fmtTime(pace)} /km` : null].filter(Boolean).join('  ·  ');
  const drawRoute = (x0, y0, bw, bh, col, width) => {
    if (!(r.route?.length > 5)) return false;
    const lats = r.route.map(p => p[0]), lons = r.route.map(p => p[1]);
    const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
    const k = Math.cos((la0 + la1) / 2 * Math.PI / 180);
    const S = Math.min(bw / ((lo1 - lo0) * k || 1e-4), bh / ((la1 - la0) || 1e-4));
    const ox = x0 + (bw - (lo1 - lo0) * k * S) / 2, oy = y0 + (bh - (la1 - la0) * S) / 2;
    g.lineJoin = g.lineCap = 'round'; g.strokeStyle = col; g.lineWidth = width; g.beginPath();
    r.route.forEach((p, i) => { const x = ox + (p[1] - lo0) * k * S, y = oy + (la1 - p[0]) * S; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
    return true;
  };
  g.textBaseline = 'alphabetic';
  if (style === 'postcard') {
    g.fillStyle = '#f6efe2'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#0b2545'; g.lineWidth = 4; g.strokeRect(48, 48, W - 96, H - 96);
    // The postmark: the date in a double ring.
    g.save(); g.translate(W - 230, 220); g.rotate(-0.18);
    g.strokeStyle = '#b0400f'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 110, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, 0, 92, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#b0400f'; g.textAlign = 'center'; g.font = `700 30px ${SANS}`; g.fillText('RUN COACH', 0, -22); g.font = `700 54px ${NUM}`; g.fillText(`${d.getDate()} ${MONTHS[d.getMonth()].toUpperCase()}`, 0, 30); g.font = `600 26px ${SANS}`; g.fillText(String(d.getFullYear()), 0, 66);
    g.restore(); g.textAlign = 'left';
    g.fillStyle = '#0b2545'; g.font = `600 40px ${SANS}`; g.fillText('Greetings from', 110, 180); g.font = `700 92px ${SANS}`; g.fillText(km ? `a ${km} km run` : 'a run', 110, 280);
    if (!drawRoute(140, 400, W - 280, 600, '#1d4e89', 14)) { g.strokeStyle = '#1d4e89'; g.lineWidth = 12; g.beginPath(); g.ellipse(W / 2, 700, 330, 190, 0, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = '#586579'; g.font = `500 38px ${SANS}`; g.fillText(when, 110, H - 200);
    g.fillStyle = '#0b2545'; g.font = `700 48px ${NUM}`; g.fillText(facts, 110, H - 130);
  } else if (style === 'bib') {
    g.fillStyle = '#e8edf5'; g.fillRect(0, 0, W, H);
    const bx = 110, by = 250, bw = W - 220, bh = 760;
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(bx, by, bw, bh, 28); g.fill();
    g.fillStyle = '#f0612e'; g.fillRect(bx, by + 130, bw, 26);
    g.fillStyle = '#c9d0db'; for (const [x, y] of [[bx + 50, by + 50], [bx + bw - 50, by + 50], [bx + 50, by + bh - 50], [bx + bw - 50, by + bh - 50]]) { g.beginPath(); g.arc(x, y, 18, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#0b2545'; g.textAlign = 'center'; g.font = `700 40px ${SANS}`; g.fillText(`RUN COACH  ·  ${d.getDate()} ${MONTHS[d.getMonth()].toUpperCase()}`, W / 2, by + 100);
    const big = km || fmtTime(r.duration);
    let sz = 330; g.font = `700 ${sz}px ${NUM}`; while (g.measureText(big).width > bw - 120 && sz > 120) { sz -= 10; g.font = `700 ${sz}px ${NUM}`; }
    g.fillText(big, W / 2, by + 500);
    g.font = `600 52px ${SANS}`; g.fillStyle = '#586579'; g.fillText(km ? 'kilometres' : 'minutes', W / 2, by + 580);
    if (!hideTimes && km) { g.fillStyle = '#0b2545'; g.font = `700 60px ${NUM}`; g.fillText(`${fmtTime(r.duration)}${pace ? `  ·  ${fmtTime(pace)} /km` : ''}`, W / 2, by + 680); }
    g.textAlign = 'left'; g.fillStyle = '#586579'; g.font = `500 36px ${SANS}`; g.fillText(when, bx, H - 150);
  } else {
    g.fillStyle = '#0b2545'; g.fillRect(0, 0, W, H);
    const sp = r.splits.filter(x => x.km >= 0.99), secs = sp.map(x => x.sec / x.km), mn = Math.min(...secs), mx = Math.max(...secs);
    g.fillStyle = '#c9d6ea'; g.font = `600 36px ${SANS}`; g.fillText(when, 90, 130);
    g.fillStyle = '#ffffff'; g.font = `700 96px ${NUM}`; g.fillText(km ? `${km} km` : fmtTime(r.duration), 90, 240);
    const top = 320, rowH = Math.min(140, (H - top - 170) / sp.length), x0 = 170, bw = W - 170 - 200;
    sp.forEach((x, i) => {
      const y = top + i * rowH, f = mx > mn ? (mx - secs[i]) / (mx - mn) : 0.5;
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(90, y, W - 180, rowH - 8);
      g.fillStyle = secs[i] === mn ? '#f0612e' : f > 0.5 ? '#6e8fc4' : '#a9bedd'; g.fillRect(x0, y + 8, bw * (0.35 + 0.65 * f), rowH - 24);
      g.fillStyle = '#c9d6ea'; g.font = `600 ${Math.round(Math.min(56, rowH * 0.45))}px ${NUM}`; g.fillText(String(i + 1), 110, y + rowH * 0.62);
      if (!hideTimes) { g.fillStyle = '#ffffff'; g.textAlign = 'right'; g.fillText(fmtTime(secs[i]), W - 100, y + rowH * 0.62); g.textAlign = 'left'; }
    });
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `600 30px ${SANS}`; g.fillText('One lane per km  ·  Run Coach', 90, H - 80);
  }
  return new Promise(res => c.toBlob(res, 'image/png'));
}

export async function shareRun(r, opts) {
  const blob = await runCardBlob(r, opts);
  const name = `run-${r.date}.png`;
  if (native) {
    try { await shareImage(name, blob); return 'shared'; } catch (e) { return 'cancelled'; }
  }
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'saved';
}
