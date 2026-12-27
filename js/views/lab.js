// The Lab: self-experiments, the weekly postcard, the growing landscape, journeys and
// badges, the street explorer, on this day, ask your data, the season recap and poster.
// Everything is computed on the phone and stays there.

import { get, update } from '../store.js';
import { h, row, list, section, sheet, toast, tile, seg, chips, icon } from '../ui.js';
import { isOn } from '../features.js';
import { estimateRpe, runEffort } from '../effort.js';
import { efficiencyFactor, hrZones, zoneSeconds } from '../science.js';
import { allSessions, HARD_TYPES } from '../plan.js';
import { weekStreak } from '../analysis.js';
import { bestEffort } from '../insights.js';
import { openRun } from './common.js';
import { ymd, fmtDate, fmtTime, fmtPace, addDays, daysBetween, mondayOf, parseYmd, mean, MONTHS, DAY_NAMES } from '../util.js';

const svgEl = (vb, label, inner) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('class', 'chart art'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', label); s.innerHTML = inner; return s; };

// ---------------- self-experiments ----------------
// Each run during an experiment is in arm A or B, decided by the date (so it can be shown
// on Today in advance), alternating in a shuffled order. The outcome is how much easier
// the run felt than heart rate says (rating minus estimate), and speed per heartbeat.
export const EXPERIMENTS = [
  { id: 'music', q: 'Do runs feel easier with music?', A: 'With music', B: 'No music' },
  { id: 'time', q: 'Do I run better in the morning?', A: 'Before school', B: 'After school', byTime: true },
  { id: 'warmup', q: 'Does a 5-minute warm-up help?', A: '5 min of drills and walking first', B: 'Straight out of the door' },
  { id: 'cadence', q: 'Does a slightly quicker step make easy runs easier?', A: 'About 5% quicker steps: shorter, lighter strides', B: 'Your normal step' },
  { id: 'route', q: 'Do I like trails more than roads?', A: 'Park or towpath', B: 'Pavement' },
];
const armOf = (exp, date) => { let x = 0; for (const c of exp.start + date) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 2 ? 'A' : 'B'; };
export const todaysArm = (st = get(), date = ymd()) => { const a = st.lab?.active; if (!a) return null; const e = EXPERIMENTS.find(x => x.id === a.id); return e && !e.byTime ? { exp: e, arm: armOf(a, date) } : e ? { exp: e, arm: null } : null; };

export function experimentResult(st, act = st.lab?.active) {
  if (!act) return null;
  const e = EXPERIMENTS.find(x => x.id === act.id);
  const runs = st.runs.filter(r => r.date >= act.start && (!act.end || r.date <= act.end) && r.rpe && r.avgHR && r.kind !== 'race' && r.kind !== 'time trial');
  const arm = r => e.byTime ? (r.start && new Date(r.start).getHours() < 12 ? 'A' : 'B') : (r.labArm || armOf(act, r.date));
  const score = r => { const est = estimateRpe(r, st.profile); return est == null ? null : r.rpe - est; };
  const A = runs.filter(r => arm(r) === 'A').map(score).filter(v => v != null), B = runs.filter(r => arm(r) === 'B').map(score).filter(v => v != null);
  if (A.length < 3 || B.length < 3) return { e, A, B, ready: false };
  const d = mean(A) - mean(B);
  // How sure: share of random relabellings with a difference at least this big.
  const all = [...A, ...B]; let more = 0; const N = 2000;
  for (let k = 0; k < N; k++) { const sh = [...all].sort(() => Math.random() - 0.5); const dd = mean(sh.slice(0, A.length)) - mean(sh.slice(A.length)); if (Math.abs(dd) >= Math.abs(d) - 1e-9) more++; }
  const p = more / N;
  return { e, A, B, ready: A.length >= 6 && B.length >= 6, d, p, sure: p < 0.05 ? 'fairly sure' : p < 0.2 ? 'a hint' : 'no clear difference' };
}

export function labSheet() {
  sheet('Self-experiments', s => {
    const st = get(), act = st.lab?.active, res = experimentResult(st);
    const past = st.lab?.done || [];
    return h('div', {},
      h('p', { class: 'small muted' }, 'A trial of one: the app decides which way to run each day, so you don\u2019t pick the good days for one side. After about 6 runs each way it compares how easy they felt against your heart rate.'),
      act ? section('Running now', h('div', { class: 'card' },
        h('b', {}, res.e.q), h('p', { class: 'small', style: { margin: '6px 0' } }, `${res.e.A} (A) against ${res.e.B} (B), since ${fmtDate(act.start, { day: true })}. ${res.A.length} runs A, ${res.B.length} runs B.`),
        res.d != null ? h('p', { style: { margin: '0 0 6px' } }, `${res.e.A}: runs felt ${Math.abs(res.d).toFixed(1)} points ${res.d < 0 ? 'easier' : 'harder'} for the same heart rate than ${res.e.B.toLowerCase()} (${res.sure}).`) : h('p', { class: 'small muted' }, 'Needs at least 3 rated runs each way.'),
        res.ready ? null : h('p', { class: 'small muted', style: { margin: 0 } }, 'Keep going: about 6 each way before trusting it.'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn secondary', type: 'button', onclick: () => { update(x => { x.lab.done = [...(x.lab.done || []), { ...act, end: ymd(), d: res.d ?? null, sure: res.sure || null, n: [res.A.length, res.B.length] }]; x.lab.active = null; }); s.refresh(); } }, 'Finish')))) : null,
      !act ? section('Start one', list(...EXPERIMENTS.map(e => row({ left: tile('bolt', 'indigo'), title: e.q, meta: `${e.A} or ${e.B.toLowerCase()}${e.byTime ? ' (whenever you happen to run)' : ', the app picks each day'}`, onclick: () => { update(x => { x.lab = { ...(x.lab || {}), active: { id: e.id, start: ymd() } }; }); s.refresh(); toast('Started: Today shows which way to run'); } })))) : null,
      past.length ? section('Finished', list(...[...past].reverse().map(p => { const e = EXPERIMENTS.find(x => x.id === p.id); return row({ title: e?.q || p.id, meta: p.d != null ? `${e.A}: ${Math.abs(p.d).toFixed(1)} points ${p.d < 0 ? 'easier' : 'harder'} (${p.sure}, ${p.n.join(' + ')} runs)` : 'Not enough runs to say', val: fmtDate(p.end) }); }))) : null,
      h('p', { class: 'small muted' }, 'Small samples often show differences that aren\u2019t real; "fairly sure" means a random split would rarely give a difference this big.'));
  }, { tall: true });
}

// ---------------- weekly postcard ----------------
/** One week drawn by hand (Dear Data style): a column per day, a shape per run. */
export function postcard(st, mon) {
  const z = hrZones(st.profile);
  let inner = `<rect x="1" y="1" width="318" height="158" rx="10" fill="var(--card)" stroke="var(--sep)"/>`;
  for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i), cx = 26 + i * 44;
    inner += `<text x="${cx}" y="150" text-anchor="middle" class="pc-day">${DAY_NAMES[parseYmd(d).getDay()][0]}</text>`;
    const runs = st.runs.filter(r => r.date === d);
    const str = allSessions(st.plan).find(s => s.date === d && s.type === 'strength' && s.done);
    const sl = st.metrics.find(m => m.kind === 'sleep' && m.date === d)?.value;
    if (sl) inner += `<path d="M${cx - 14},18 q7,${-Math.min(10, sl)} 14,0 t14,0" fill="none" stroke="var(--z3)" stroke-width="${(sl / 4).toFixed(1)}" stroke-linecap="round"><title>${sl.toFixed(1)} h sleep</title></path>`;
    if (!runs.length && !str) inner += `<circle cx="${cx}" cy="80" r="2.5" fill="var(--sep)"/>`;
    runs.forEach((r, k) => {
      const rr = 6 + Math.min(18, r.duration / 360);
      const zs = z ? zoneSeconds(r.samples, z) : null, tot = zs ? zs.reduce((a, b) => a + b, 0) || 1 : 1;
      const hard = zs ? (zs[3] + zs[4]) / tot : 0;
      const col = hard > 0.3 ? 'var(--accent)' : hard > 0.1 ? 'var(--z4)' : 'var(--z2)';
      const y = 78 + k * 30;
      // Petals: one per km.
      const km = Math.min(24, Math.round((r.distance || 0) / 1000));
      for (let p = 0; p < km; p++) { const a = p / km * Math.PI * 2; inner += `<line x1="${(cx + Math.cos(a) * rr).toFixed(1)}" y1="${(y + Math.sin(a) * rr).toFixed(1)}" x2="${(cx + Math.cos(a) * (rr + 4)).toFixed(1)}" y2="${(y + Math.sin(a) * (rr + 4)).toFixed(1)}" stroke="${col}" stroke-width="1.4" stroke-linecap="round"/>`; }
      inner += `<circle cx="${cx}" cy="${y}" r="${rr.toFixed(1)}" fill="${col}" opacity=".85"><title>${fmtDate(d, { day: true })}: ${((r.distance || 0) / 1000).toFixed(1)} km, ${fmtTime(r.duration)}</title></circle>`;
      if (r.mood === 'better') inner += `<path d="M${cx - 4},${y + 1} q4,4 8,0" stroke="var(--card)" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
    });
    if (str) inner += `<rect x="${cx - 6}" y="122" width="12" height="12" rx="2" fill="none" stroke="var(--navy)" stroke-width="1.6"><title>Strength</title></rect>`;
  }
  return svgEl('0 0 320 160', `Postcard for the week of ${fmtDate(mon)}: a circle per run, bigger for longer, orange for hard; petals are kilometres; waves on top are sleep; squares are strength.`, inner);
}
export function postcardSection(st, mon) {
  if (!isOn('postcard')) return null;
  return section(`Postcard: week of ${fmtDate(mon)}`, h('div', { class: 'card' }, postcard(st, mon),
    h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, 'A circle per run: bigger is longer, orange is hard. Petals are kilometres, waves on top are sleep, squares are strength, a smile is a run that lifted your mood.')));
}

// ---------------- the landscape that only grows ----------------
export function landscape(st, today = ymd()) {
  const runs = [...st.runs].sort((a, b) => a.date.localeCompare(b.date));
  if (!runs.length) return null;
  const first = mondayOf(runs[0].date), weeks = [];
  for (let m = first; m <= mondayOf(today); m = addDays(m, 7)) {
    const rs = runs.filter(r => r.date >= m && r.date <= addDays(m, 6));
    const ill = allSessions(st.plan).some(s => s.date >= m && s.date <= addDays(m, 6) && s.skipped === 'ill');
    weeks.push({ m, n: rs.length, km: rs.reduce((a, r) => a + (r.distance || 0), 0) / 1000, ill });
  }
  const W = 340, H = 130, last = weeks.slice(-26);
  let inner = `<rect width="${W}" height="${H}" fill="var(--z1)" opacity=".35"/><path d="M0,${H - 28} Q${W / 3},${H - 46} ${W / 2},${H - 34} T${W},${H - 30} V${H} H0Z" fill="color-mix(in srgb, var(--good) 35%, var(--card))"/>`;
  // The race is a mountain on the horizon that gets closer.
  if (st.goal?.date && st.goal.date > today) { const k = Math.max(0.25, 1 - daysBetween(today, st.goal.date) / 200); inner += `<path d="M${W - 14 - 60 * k},${H - 32} l${30 * k},${-50 * k} l${30 * k},${50 * k}z" fill="var(--z3)" opacity=".6"><title>Race day, ${daysBetween(today, st.goal.date)} days away</title></path>`; }
  last.forEach((w, i) => {
    const x = 14 + i * Math.min(22, (W - 120) / Math.max(1, last.length - 1)), base = H - 30 - Math.sin(i / 3) * 4;
    if (w.n) {
      const t = 10 + Math.min(34, w.km * 1.1);
      inner += `<line x1="${x.toFixed(1)}" y1="${base}" x2="${x.toFixed(1)}" y2="${(base - t * 0.45).toFixed(1)}" stroke="var(--warn)" stroke-width="2"/>`;
      inner += `<circle cx="${x.toFixed(1)}" cy="${(base - t * 0.6).toFixed(1)}" r="${(4 + t * 0.22).toFixed(1)}" fill="var(--good)" opacity="${0.55 + Math.min(0.4, w.n * 0.1)}"><title>Week of ${fmtDate(w.m)}: ${w.n} runs, ${w.km.toFixed(1)} km</title></circle>`;
      if (w.n >= 4) inner += `<circle cx="${(x + 3).toFixed(1)}" cy="${(base - t * 0.75).toFixed(1)}" r="2" fill="var(--accent)"/>`;
    } else inner += `<circle cx="${x.toFixed(1)}" cy="${base - 2}" r="1.6" fill="var(--good)"/>`;
    if (w.ill) inner += `<ellipse cx="${x.toFixed(1)}" cy="${base - 18}" rx="14" ry="7" fill="var(--card)" opacity=".75"><title>Ill that week: fog, not decay</title></ellipse>`;
  });
  return svgEl(`0 0 ${W} ${H}`, `Your landscape: a tree for every week you ran, ${weeks.filter(w => w.n).length} so far. It never shrinks; illness only brings fog.`, inner);
}

// ---------------- journeys and badges ----------------
const JOURNEY = [[0, 'London'], [85, 'Brighton'], [100, 'Cambridge'], [190, 'Birmingham'], [330, 'York'], [450, 'Newcastle'], [650, 'Edinburgh'], [1000, 'Inverness'], [1200, 'John o\u2019Groats'], [1600, 'Paris and back'], [2000, 'Amsterdam and back'], [5000, 'New York, as the gull flies'], [40075, 'Round the world']];
export function journey(st) {
  const km = st.runs.reduce((a, r) => a + (r.distance || 0), 0) / 1000;
  const i = JOURNEY.findIndex(([d]) => d > km);
  const prev = JOURNEY[Math.max(0, i - 1)], next = JOURNEY[i] || JOURNEY[JOURNEY.length - 1];
  return { km, prev, next, frac: next[0] > prev[0] ? (km - prev[0]) / (next[0] - prev[0]) : 1 };
}
export function badges(st) {
  const out = [];
  const add = (id, name, test, how) => out.push({ id, name, got: st.runs.find(test), how });
  const hour = r => r.start ? new Date(r.start).getHours() : null;
  add('early', 'Before 7 am', r => hour(r) != null && hour(r) < 7, 'A run that started before 7');
  add('dark', 'After dark', r => hour(r) != null && (hour(r) >= 20 || ([11, 0, 1].includes(new Date(r.start).getMonth()) && hour(r) >= 17)), 'A run in the dark');
  add('xmas', 'Christmas run', r => r.date.slice(5) === '12-25', 'A run on Christmas Day');
  add('newyear', 'New Year run', r => r.date.slice(5) === '01-01', 'A run on New Year\u2019s Day');
  add('cold', 'Below freezing', r => r.temp != null && r.temp <= 0, 'A run at 0 °C or colder');
  add('hot', 'Over 25 °C', r => r.temp != null && r.temp >= 25, 'A run at 25 °C or warmer');
  add('long', 'Two hours', r => r.duration >= 7200, 'A run of two hours or more');
  add('even', 'Metronome', r => r.splits?.length >= 5 && (() => { const s = r.splits.filter(x => x.km >= 0.99).map(x => x.sec); return s.length >= 5 && Math.max(...s) - Math.min(...s) <= 8; })(), 'Five or more km splits within 8 seconds of each other');
  add('negative', 'Negative split', r => r.splits?.length >= 6 && (() => { const s = r.splits.filter(x => x.km >= 0.99).map(x => x.sec), m = Math.floor(s.length / 2); return s.slice(m).reduce((a, x) => a + x, 0) < s.slice(0, m).reduce((a, x) => a + x, 0) - 5; })(), 'Second half faster than the first');
  return out;
}

// ---------------- the street explorer ----------------
// East London as a grid of squares about 250 m across. A square fills in once a run
// passes through it. Only the grid is drawn: no map, nothing leaves the phone.
const BOX = { la0: 51.49, la1: 51.58, lo0: -0.10, lo1: 0.08 }, CELL = 0.00225; // ~250 m north–south
export function explorerGrid(st) {
  const cols = Math.round((BOX.lo1 - BOX.lo0) / (CELL * 1.6)), rows = Math.round((BOX.la1 - BOX.la0) / CELL);
  const seen = new Map();
  for (const r of [...st.runs].sort((a, b) => a.date.localeCompare(b.date))) for (const p of r.route || []) {
    if (p[0] < BOX.la0 || p[0] > BOX.la1 || p[1] < BOX.lo0 || p[1] > BOX.lo1) continue;
    const k = Math.floor((BOX.la1 - p[0]) / CELL) * 1000 + Math.floor((p[1] - BOX.lo0) / (CELL * 1.6));
    if (!seen.has(k)) seen.set(k, r.date);
  }
  return { cols, rows, seen };
}
export function explorerSvg(st, today = ymd()) {
  const g = explorerGrid(st);
  if (!g.seen.size) return null;
  // Crop to where you have run, with a margin, so a few streets aren't lost in a huge grid.
  const ys = [...g.seen.keys()].map(k => Math.floor(k / 1000)), xs = [...g.seen.keys()].map(k => k % 1000);
  const pad = 6, x0 = Math.max(0, Math.min(...xs) - pad), y0 = Math.max(0, Math.min(...ys) - pad);
  const cols = Math.max(24, Math.min(g.cols, Math.max(...xs) + pad + 1) - x0), rows = Math.max(16, Math.min(g.rows, Math.max(...ys) + pad + 1) - y0);
  g.rows = rows;
  const c = 340 / cols;
  let inner = '';
  for (let x = 0; x <= cols; x++) inner += `<line x1="${(x * c).toFixed(1)}" x2="${(x * c).toFixed(1)}" y1="0" y2="${(rows * c).toFixed(1)}" stroke="var(--sep)" stroke-width=".3"/>`;
  for (let y = 0; y <= rows; y++) inner += `<line y1="${(y * c).toFixed(1)}" y2="${(y * c).toFixed(1)}" x1="0" x2="340" stroke="var(--sep)" stroke-width=".3"/>`;
  for (const [k0, d] of g.seen) { const y = Math.floor(k0 / 1000) - y0, x = k0 % 1000 - x0; inner += `<rect x="${(x * c).toFixed(1)}" y="${(y * c).toFixed(1)}" width="${(c - 0.6).toFixed(1)}" height="${(c - 0.6).toFixed(1)}" rx="1" fill="${daysBetween(d, today) < 31 ? 'var(--accent)' : 'var(--navy)'}"/>`; }
  return { svg: svgEl(`0 0 340 ${(g.rows * c).toFixed(0)}`, `${g.seen.size} squares of East London explored`, `<rect width="340" height="${(g.rows * c).toFixed(0)}" fill="var(--fill)" rx="6"/>` + inner), n: g.seen.size, total: g.cols * g.rows, month: [...g.seen.values()].filter(d => daysBetween(d, today) < 31).length };
}

// ---------------- the Lab section on Progress ----------------
export function labSection(el, st) {
  const today = ymd();
  const rows = [];
  if (isOn('experiments')) { const a = st.lab?.active; rows.push(row({ left: tile('bolt', 'indigo'), title: 'Self-experiments', meta: a ? `Running: ${EXPERIMENTS.find(e => e.id === a.id)?.q}` : 'Music or silence, morning or evening, warm-up or not', onclick: labSheet })); }
  if (isOn('journeys')) { const j = journey(st); rows.push(row({ left: tile('map', 'green'), title: `${j.km.toFixed(0)} km: past ${j.prev[1]}`, meta: `${(j.next[0] - j.km).toFixed(0)} km to ${j.next[1]}`, onclick: badgesSheet })); }
  if (isOn('recap')) rows.push(row({ left: tile('star', 'orange'), title: 'Your season', meta: 'The whole season in numbers, and a poster of every run', onclick: seasonSheet }));
  if (rows.length) el.append(section('Lab', list(...rows)));
  if (isOn('landscape')) { const l = landscape(st, today); if (l) el.append(section('Your landscape', h('div', { class: 'card art-card' }, l, h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, 'A tree for every week you ran; bigger for more kilometres, a fruit for four runs. It never shrinks. Weeks you were ill bring fog. The mountain is race day.')))); }
  if (isOn('explorer') && !isOn('patch')) { const e = explorerSvg(st, today); if (e) el.append(section('East London explored', h('div', { class: 'card' }, e.svg, h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, `${e.n} squares of about 250 m (${e.month} new or revisited in the last month, in orange). A quiet goal for easy days: run somewhere new. Only the grid is kept, on this phone.`)))); }
}

function badgesSheet() {
  sheet('Journeys and badges', () => {
    const st = get(), j = journey(st), b = badges(st);
    return h('div', {},
      h('div', { class: 'card' }, h('b', {}, `${j.km.toFixed(1)} km so far`), h('div', { class: 'journey-bar' }, h('i', { style: { width: Math.round(j.frac * 100) + '%' } })),
        h('div', { class: 'small muted' }, `${j.prev[1]} → ${j.next[1]} (${j.next[0]} km from London)`)),
      section('Badges', h('div', { class: 'badge-grid' }, ...b.map(x => h(x.got ? 'button' : 'div', { class: 'bdg' + (x.got ? ' got' : ''), type: x.got ? 'button' : null, onclick: x.got ? () => openRun(x.got.id) : null }, h('b', {}, x.name), h('span', {}, x.got ? fmtDate(x.got.date, { year: true }) : x.how))))),
      h('p', { class: 'small muted' }, 'Only you see these. None of them is worth running when you should be resting.'));
  });
}

// ---------------- the season recap and poster ----------------
export function seasonStats(st, from, to = ymd()) {
  const runs = st.runs.filter(r => r.date >= from && r.date <= to);
  const ss = allSessions(st.plan).filter(s => s.date >= from && s.date <= to);
  const weeks = {}; for (const r of runs) { const m = mondayOf(r.date); weeks[m] = (weeks[m] || 0) + runEffort(r, st.profile).pts; }
  const hardest = Object.entries(weeks).sort((a, b) => b[1] - a[1])[0];
  return { runs: runs.length, km: runs.reduce((a, r) => a + (r.distance || 0), 0) / 1000, hours: runs.reduce((a, r) => a + r.duration, 0) / 3600,
    strength: ss.filter(s => s.type === 'strength' && s.done).length, ill: new Set(ss.filter(s => s.skipped === 'ill').map(s => mondayOf(s.date))).size,
    longest: [...runs].sort((a, b) => (b.distance || 0) - (a.distance || 0))[0], hardest, tts: runs.filter(r => r.kind === 'time trial' || r.kind === 'race'), streak: weekStreak(st, to).best };
}
export function poster(st, from, to = ymd()) {
  const runs = st.runs.filter(r => r.date >= from && r.date <= to && r.distance).sort((a, b) => a.distance - b.distance);
  if (!runs.length) return null;
  const max = runs[runs.length - 1].distance;
  let inner = '<rect width="320" height="320" fill="var(--solid)" rx="14"/>';
  runs.forEach((r, i) => {
    const a = (i / runs.length) * Math.PI * 2 - Math.PI / 2, len = 30 + 120 * r.distance / max;
    const hard = r.kind === 'race' || r.kind === 'time trial';
    inner += `<line x1="160" y1="160" x2="${(160 + Math.cos(a) * len).toFixed(1)}" y2="${(160 + Math.sin(a) * len).toFixed(1)}" stroke="${hard ? 'var(--accent)' : '#9dbcf0'}" stroke-width="1.2" opacity=".85" stroke-linecap="round"/>`;
  });
  inner += `<circle cx="160" cy="160" r="22" fill="var(--solid)"/><text x="160" y="164" text-anchor="middle" fill="#fff" font-size="12" font-weight="700">${runs.length}</text>`;
  return svgEl('0 0 320 320', `Poster: ${runs.length} runs as lines from the centre, longer for longer runs, orange for races and time trials.`, inner);
}
export function seasonSheet() {
  sheet('Your season', () => {
    const st = get(), from = st.plan?.start || addDays(ymd(), -180);
    const s = seasonStats(st, from);
    const p = poster(st, from);
    return h('div', {},
      p ? h('div', { class: 'poster' }, p) : null,
      list(
        row({ title: 'Runs', val: String(s.runs) }), row({ title: 'Distance', val: `${s.km.toFixed(0)} km` }), row({ title: 'Time running', val: `${s.hours.toFixed(1)} h` }),
        row({ title: 'Strength sessions', val: String(s.strength) }), row({ title: 'Longest streak', val: `${s.streak} weeks` }),
        s.longest ? row({ title: 'Longest run', meta: fmtDate(s.longest.date, { year: true }), val: `${(s.longest.distance / 1000).toFixed(1)} km`, onclick: () => openRun(s.longest.id) }) : null,
        s.hardest ? row({ title: 'Hardest week survived', meta: `Week of ${fmtDate(s.hardest[0], { year: true })}`, val: `${Math.round(s.hardest[1])} pts` }) : null,
        s.ill ? row({ title: 'Weeks handled through illness', val: String(s.ill) }) : null,
        ...s.tts.map(r => row({ title: r.kind === 'race' ? 'Race' : 'Time trial', meta: fmtDate(r.date, { year: true }), val: `${(r.distance / 1000).toFixed(2)} km in ${fmtTime(r.duration)}`, onclick: () => openRun(r.id) }))),
      h('p', { class: 'small muted' }, `Since ${fmtDate(from, { year: true })}. Just for you: nothing here is shared unless you screenshot it.`));
  }, { tall: true });
}

// ---------------- on this day ----------------
export function onThisDay(st, today = ymd()) {
  if (!isOn('onthisday')) return null;
  const d1 = (() => { const d = parseYmd(today); d.setFullYear(d.getFullYear() - 1); return ymd(d); })();
  const d2 = (() => { const d = parseYmd(today); d.setMonth(d.getMonth() - 1); return ymd(d); })();
  const r = st.runs.find(x => x.date === d1) || (+today.slice(8) % 7 === 0 ? st.runs.find(x => x.date === d2) : null);
  if (!r) return null;
  return row({ left: tile('star', 'indigo'), title: `${r.date === d1 ? 'A year ago today' : 'A month ago today'}: ${r.distance ? (r.distance / 1000).toFixed(1) + ' km' : fmtTime(r.duration)}`, meta: `${r.distance ? fmtPace(r.duration / (r.distance / 1000)) : ''}${r.avgHR ? ` at ${r.avgHR} bpm` : ''}`, onclick: () => openRun(r.id) });
}

// ---------------- ask your data ----------------
const MONTH_RE = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i;
/** Plain questions answered from the log, no AI. Returns { text, run? } or null. */
// Words for the time range a question asked about ("since 1 October", "this year").
function scope(q, mo) {
  if (mo) return ` since 1 ${MONTHS_FULL[MONTHS.findIndex(x => x.toLowerCase() === mo[1].slice(0, 3).toLowerCase())]}`;
  if (/this year/.test(q)) return ' this year';
  if (/this month/.test(q)) return ' this month';
  if (/last (7|seven) days|this week/.test(q)) return ' in the last 7 days';
  return '';
}
const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function askData(q, st = get(), today = ymd()) {
  q = q.toLowerCase();
  let runs = st.runs;
  const m = q.match(/since\s+(\w+)/), mo = m && m[1].match(MONTH_RE);
  if (mo) { const i = MONTHS.findIndex(x => x.toLowerCase() === mo[1].slice(0, 3).toLowerCase()); let y = +today.slice(0, 4); if (i + 1 > +today.slice(5, 7)) y--; const from = `${y}-${String(i + 1).padStart(2, '0')}-01`; runs = runs.filter(r => r.date >= from); }
  if (/this year/.test(q)) runs = runs.filter(r => r.date.slice(0, 4) === today.slice(0, 4));
  if (/this month/.test(q)) runs = runs.filter(r => r.date.slice(0, 7) === today.slice(0, 7));
  if (/last (7|seven) days|this week/.test(q)) runs = runs.filter(r => daysBetween(r.date, today) < 7);
  const dist = q.match(/(\d+(?:\.\d+)?)\s*k(?:m)?\b/) || (/half/.test(q) ? [0, '21.0975'] : /\b5k\b/.test(q) ? [0, '5'] : /\b10k\b/.test(q) ? [0, '10'] : null);
  if (/best|fastest|quickest|pb/.test(q) && dist) {
    const d = +dist[1] * 1000; let best = null;
    for (const r of runs) { const t = bestEffort(r, d); if (t && (!best || t < best.t)) best = { t, r }; }
    return best ? { text: `${fmtTime(best.t)} for ${+dist[1]} km, on ${fmtDate(best.r.date, { year: true })} (${fmtPace(best.t / (d / 1000))}).`, run: best.r, big: fmtTime(best.t), sub: `${+dist[1]} km · ${fmtDate(best.r.date, { day: true, year: true })} · ${fmtPace(best.t / (d / 1000))}`, note: `Fastest ${+dist[1]} km${scope(q, mo)}, inside any run.` } : { text: `No run of ${dist[1]} km or more${mo ? ' in that time' : ''} yet.` };
  }
  if (/longest/.test(q)) { const r = [...runs].sort((a, b) => (b.distance || 0) - (a.distance || 0))[0]; return r ? { text: `${(r.distance / 1000).toFixed(2)} km in ${fmtTime(r.duration)} on ${fmtDate(r.date, { year: true })}.`, run: r, big: `${(r.distance / 1000).toFixed(1)} km`, sub: `${fmtTime(r.duration)} · ${fmtDate(r.date, { day: true, year: true })}`, note: `Longest run${scope(q, mo)}.` } : null; }
  if (/last.*(over|more than|longer than)/.test(q) && dist) { const r = runs.filter(x => (x.distance || 0) >= +dist[1] * 1000).sort((a, b) => b.date.localeCompare(a.date))[0]; return r ? { text: `${fmtDate(r.date, { day: true, year: true })}: ${(r.distance / 1000).toFixed(1)} km, ${(n => n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago')(daysBetween(r.date, today))}.`, run: r } : { text: `No run over ${dist[1]} km yet.` }; }
  if (/how (many|much|far)|total|distance/.test(q)) { const km = runs.reduce((a, r) => a + (r.distance || 0), 0) / 1000, hrs = (runs.reduce((a, r) => a + r.duration, 0) / 3600).toFixed(1); return { text: `${runs.length} runs, ${km.toFixed(1)} km, ${hrs} hours.`, big: /how far|distance/.test(q) ? `${km.toFixed(1)} km` : `${runs.length} run${runs.length === 1 ? '' : 's'}`, sub: /how far|distance/.test(q) ? `${runs.length} run${runs.length === 1 ? '' : 's'} · ${hrs} hours` : `${km.toFixed(1)} km · ${hrs} hours`, note: `Counted from your log${scope(q, mo)}.` }; }
  if (/sleep/.test(q)) { const xs = st.metrics.filter(x => x.kind === 'sleep' && daysBetween(x.date, today) < (/month/.test(q) ? 30 : 7)); return xs.length ? { text: `Average ${(mean(xs.map(x => x.value))).toFixed(1)} h over ${xs.length} night${xs.length === 1 ? '' : 's'}.`, big: `${(mean(xs.map(x => x.value))).toFixed(1)} h`, sub: `average over ${xs.length} night${xs.length === 1 ? '' : 's'}`, note: 'Sleep from Apple Health.' } : { text: 'No sleep data for that time.' }; }
  if (/last run|latest run/.test(q)) { const r = [...runs].sort((a, b) => b.date.localeCompare(a.date))[0]; return r ? { text: `${fmtDate(r.date, { day: true })}: ${(r.distance / 1000).toFixed(1)} km in ${fmtTime(r.duration)}.`, run: r, big: `${(r.distance / 1000).toFixed(1)} km`, sub: `${fmtTime(r.duration)} · ${fmtDate(r.date, { day: true })}`, note: 'Your latest run.' } : null; }
  return null;
}

export { DAY_NAMES, efficiencyFactor, HARD_TYPES, icon, seg, chips };
