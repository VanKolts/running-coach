// The screens for the run-extras added on 27 Dec 2026 (logic in ../ideas.js). Each sits
// inside a screen that already existed: the run summary, a saved route, the Effort tab,
// Today's session, the plan, the strength session, Journey and You.

import { get, update } from '../store.js';
import { h, row, list, section, seg, chips, sheet, toast, tile, icon, inputRow } from '../ui.js';
import { isOn } from '../features.js';
import { native, haptic } from '../native.js';
import { tone } from './extras.js';
import { ask, buildContext } from '../ai.js';
import { aiPreviewSheet } from './extras.js';
import { logChange } from './safety.js';
import { workoutSteps } from './workout.js';
import { SC, LEG_FRONT, LEG_BACK } from './pain.js';
import { FRONT, BACK, spotLabel, placeName } from '../pain.js';
import { runsOn, matchRoute } from '../routes.js';
import { ghostPack } from '../insights.js';
import { HARD_TYPES, findSession } from '../plan.js';
import { hrZones, zoneOf } from '../science.js';
import {
  flatPace, easyCheck, engineTank, tankWords, pastYou, coachNote, coachNoteQuestion, promiseOptions, promiseProgress,
  WORKS, PROTECTS, setsPerSpot, along, checkpointGaps, routesFor, isDark, trimRoute, patch, cellXY, distAt, timeAt,
  TUNE_UPS, tuneUps, safeTexts,
} from '../ideas.js';
import { ymd, fmtDate, fmtTime, fmtPace, addDays, mondayOf, daysBetween, MONTHS, uuid } from '../util.js';

const svgEl = (vb, label, inner) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', vb); s.setAttribute('class', 'chart'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', label);
  s.innerHTML = inner;
  return s;
};
const monthName = ym => `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+ym.slice(5, 7) - 1]}`;
const sign = s => (s <= 0 ? '−' : '+') + fmtTime(Math.abs(s));
const gapWords = s => (s == null ? '–' : s === 0 ? 'level' : s < 0 ? `${fmtTime(-s)} ahead` : `${fmtTime(s)} behind`);
const runIsHard = (r, st) => { const s = r.sessionId ? findSession(st.plan, r.sessionId)?.session : null; const z = hrZones(st.profile || {}); return r.kind === 'race' || r.kind === 'time trial' || (s && HARD_TYPES.has(s.type)) || !!(z && r.avgHR && zoneOf(r.avgHR, z) >= 4); };
const runsHere = (st, rt) => runsOn(st, rt).map(x => ({ ...x, hard: runIsHard(x, st) }));
const nextSession = (st, after) => (st.plan?.weeks || []).flatMap(w => w.sessions).filter(s => s.date > after && !s.done && !s.skipped).sort((a, b) => a.date.localeCompare(b.date))[0] || null;

// The navy hero card, the app's look for "the one thing on this screen".
const hero = (kicker, ...kids) => h('div', { class: 'hero idea-hero' }, h('div', { class: 'kicker' }, kicker), ...kids);

// ======================================================== 15 coach note after a run
const writing = new Set(); // runs the AI is already writing for, so a redraw doesn't ask twice
/** The coach note in the run summary: three lines, from the app's rules or the AI. */
export function coachNoteCard(r, st, session, sheetApi) {
  if (!isOn('coachnote', st)) return null;
  const useAI = st.prefs?.noteBy === 'ai' && !!st.ai?.key;
  const t = tone(st);
  const rules = coachNote(r, st, { session, next: nextSession(st, r.date), tone: t });
  const aiLines = r.aiNote?.text ? r.aiNote.text.split('\n').map(x => x.replace(/^[\s\-•*\d.)]+/, '').trim()).filter(Boolean) : null;
  const lines = useAI && aiLines ? aiLines : rules;
  const labelled = lines.length === 3;
  const body = labelled
    ? h('div', { class: 'cn-lines' }, ...['What happened', 'What it means', 'Next time'].map((k, i) => h('div', { class: 'cn-line' }, h('span', {}, k), h('p', {}, lines[i]))))
    : h('p', { class: 'cn-plain' }, lines.join(' '));
  const status = h('div', { class: 'cn-status' });
  const recent = daysBetween(r.date, ymd()) <= 3;
  const write = async () => {
    status.textContent = 'The AI coach is writing…';
    try {
      const text = await ask([{ role: 'user', text: coachNoteQuestion(r, t) }]);
      update(x => { const q = x.runs.find(y => y.id === r.id); if (q) q.aiNote = { text: text.slice(0, 600), at: new Date().toISOString() }; });
      sheetApi?.refresh?.();
    } catch (e) { status.textContent = 'The AI couldn\u2019t write it: ' + e.message + ' The app\u2019s own note is shown.'; }
  };
  if (useAI && !r.aiNote && recent && !writing.has(r.id)) { writing.add(r.id); setTimeout(write, 50); }
  return h('div', { class: 'section' }, hero(`Coach note · ${useAI && aiLines ? 'AI coach' : 'the app\u2019s own rules'}`, body, status,
    h('div', { class: 'actions' },
      useAI && !r.aiNote && !recent ? h('button', { class: 'btn small', type: 'button', onclick: write }, 'Write it with the AI') : null,
      useAI && r.aiNote ? h('button', { class: 'btn small secondary', type: 'button', onclick: () => { update(x => { const q = x.runs.find(y => y.id === r.id); if (q) delete q.aiNote; }); sheetApi?.refresh?.(); } }, 'Write it again') : null,
      h('button', { class: 'btn small secondary', type: 'button', onclick: () => coachNoteSettings(() => sheetApi?.refresh?.()) }, 'Who writes it'))));
}

export function coachNoteSettings(then) {
  sheet('Coach note', s => {
    const st = get(), hasKey = !!st.ai?.key;
    const by = st.prefs?.noteBy === 'ai' && hasKey ? 'ai' : 'rules';
    const set = (k, v) => { update(x => { x.prefs = { ...(x.prefs || {}), [k]: v }; }); s.refresh(); then?.(); };
    return h('div', {},
      section('Written by', seg([['rules', 'On the phone'], ['ai', 'AI coach']], by, v => { if (v === 'ai' && !hasKey) { toast('Add your Gemini key under You → AI coach first'); s.refresh(); return; } set('noteBy', v); }, 'written by'),
        h('div', { class: 'foot' }, by === 'ai' ? 'The AI writes it from this run, the week and the plan, the same summary the Coach tab sends. No map, no names.' : 'Written by the app\u2019s own rules: works offline, nothing leaves the phone.')),
      section('Tone', seg([['calm', 'Calm'], ['direct', 'Direct'], ['warm', 'Encouraging']], tone(st), v => set('tone', v), 'tone'),
        h('div', { class: 'foot' }, 'The same tone as the coach\u2019s verdicts everywhere else.')),
      hasKey ? list(row({ left: tile('info', 'indigo'), title: 'What the AI sees', meta: 'Exactly what is sent with each question', onclick: () => aiPreviewSheet(buildContext) })) : null);
  });
}

// ======================================================== 5 effort on the flat
/** A line for "How it went": the pace with the hills taken out, and whether that was easy. */
export function flatLine(r, st) {
  if (!isOn('flat', st)) return null;
  const ec = easyCheck(r, st.profile?.vdot);
  const fp = flatPace(r);
  if (!fp && !ec) return null;
  const hillS = fp ? Math.round(fp.real - fp.flat) : 0;
  const parts = [];
  if (fp && Math.abs(hillS) >= 3) parts.push(`On the flat: ${fmtPace(fp.flat, false)} /km. The hills (${Math.round(fp.climb)} m up) cost about ${hillS} s a km.`);
  if (ec && !r.avgHR) parts.push(ec.verdict === 'easy' ? 'Inside your easy range.' : ec.verdict === 'fast' ? `Quicker than your easy range (${fmtPace(ec.fast, false)}–${fmtPace(ec.slow, false)}).` : 'Slower than your easy range, which is fine on an easy day.');
  if (!parts.length) return null;
  return h('div', { class: 'hw-flat' }, icon('gauge'), h('span', {}, parts.join(' ')));
}

/** Per-km bars with and without hills, when the splits carry their own climb. */
export function flatSplits(r, st) {
  if (!isOn('flat', st)) return null;
  const fp = flatPace(r);
  if (!fp?.per || fp.climb < 15) return null;
  const ps = fp.per.filter(p => p.km >= 0.99);
  if (ps.length < 2) return null;
  const xs = ps.flatMap(p => [p.real, p.flat]), lo = Math.min(...xs) - 10, hi = Math.max(...xs) + 10;
  const w = p => (8 + 92 * (hi - p) / (hi - lo)).toFixed(1) + '%';
  return section('Effort on the flat', h('div', { class: 'card' },
    h('div', { class: 'flat-rows' }, ...ps.map((p, i) => h('div', { class: 'flat-row' },
      h('span', { class: 'n' }, i + 1),
      h('div', { class: 'flat-bars' }, h('i', { class: 'real', style: { width: w(p.real) } }), h('i', { class: 'flat', style: { width: w(p.flat) } })),
      h('span', { class: 'n' }, fmtPace(p.flat, false)),
      h('span', { class: 'n muted' }, p.up >= 3 ? `+${p.up} m` : p.down >= 3 ? `−${p.down} m` : '')))),
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--z2)' } }), 'real pace'), h('span', {}, h('i', { style: { background: 'var(--navy)' } }), 'on the flat'))),
    h('div', { class: 'foot' }, 'Each metre up counts as about 8 m of flat running and each metre down saves about 3 (Minetti 2002). Effort points use the flat pace when there is no heart rate.'));
}

// ======================================================== 4 engine and tank
export function engineTankCard(st) {
  if (!isOn('engine', st)) return null;
  const et = engineTank(st);
  if (!et.past.some(x => x.engine > 0)) return null;
  let mode = 'past';
  const chart = h('div');
  const head = h('p', { class: 'small', style: { margin: '10px 2px 0' } });
  const draw = () => {
    const pts = mode === 'past' ? et.past : [...et.past.slice(-28), ...et.ahead];
    const today = ymd(), n = pts.length, W = 340, H = 150, top = 12, bot = 128;
    const maxE = Math.max(10, ...pts.map(p => p.engine)) * 1.1;
    const X = i => (4 + i * (W - 8) / Math.max(1, n - 1)).toFixed(1), Y = v => (bot - (bot - top) * v / maxE).toFixed(1), T = v => (bot - (bot - top) * v / 100).toFixed(1);
    const ti = pts.findIndex(p => p.date === today);
    const line = (from, to) => pts.slice(from, to).map((p, j) => `${j ? 'L' : 'M'}${X(from + j)},${Y(p.engine)}`).join('');
    const tank = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i)},${T(p.tank ?? 0)}`).join('') + `L${X(n - 1)},${bot}L${X(0)},${bot}Z`;
    let inner = `<path d="${tank}" fill="var(--z1)" opacity=".8"/>`;
    inner += `<path d="${line(0, ti + 1)}" fill="none" stroke="var(--navy)" stroke-width="2.5" stroke-linejoin="round"/>`;
    if (mode === 'race' && ti >= 0) inner += `<path d="${line(ti, n)}" fill="none" stroke="var(--navy)" stroke-width="2.5" stroke-dasharray="5 4"/>`;
    if (ti >= 0) inner += `<line x1="${X(ti)}" x2="${X(ti)}" y1="${top}" y2="${bot}" stroke="var(--accent)" stroke-width="1.5"/><text x="${+X(ti) > W - 40 ? +X(ti) - 4 : +X(ti) + 4}" y="${top + 8}" font-size="11" fill="var(--muted)" text-anchor="${+X(ti) > W - 40 ? 'end' : 'start'}">today</text>`;
    if (mode === 'race' && et.race) inner += `<text x="${W - 4}" y="${bot + 16}" font-size="11" fill="var(--muted)" text-anchor="end">race day</text>`;
    inner += `<text x="4" y="${bot + 16}" font-size="11" fill="var(--muted)">${fmtDate(pts[0].date)}</text>`;
    chart.replaceChildren(svgEl(`0 0 ${W} ${H}`, 'engine as a line, tank as the shaded area', inner));
    head.textContent = mode === 'past'
      ? (et.past[0].engine >= et.engine * 0.2 ? `Your engine is ${et.engine >= et.past[0].engine ? 'up' : 'down'} from ${et.past[0].engine} to ${et.engine} points a week since ${fmtDate(et.past[0].date)}.` : et.since ? `Your engine is ${et.engine} points a week, built since your first run here on ${fmtDate(et.since.date)}.` : `Your engine is ${et.engine} points a week.`) + ` ${et.change >= 0 ? `+${et.change}` : et.change} in the last 4 weeks.`
      : et.raceDay ? `Follow the plan and your engine reaches about ${et.peak.engine} before the taper; the last weeks fill the tank to ${et.raceDay.tank}% for race day.` : 'No race day in the plan to forecast to.';
  };
  draw();
  const tank = et.tank ?? 0;
  return section('Engine and tank',
    hero('From your effort points',
      h('div', { class: 'et-panels' },
        h('div', { class: 'et-panel' }, h('span', {}, 'Engine'), h('b', { class: 'num' }, String(et.engine)), h('em', {}, `points a week · ${et.change >= 0 ? '+' : ''}${et.change} in 4 wks`)),
        h('div', { class: 'et-panel' }, h('span', {}, 'Tank'), h('b', { class: 'num' }, et.tank == null ? '–' : et.tank + '%'),
          h('div', { class: 'et-batt', role: 'img', 'aria-label': `tank ${tank}% full` }, h('i', { style: { width: tank + '%' } })), h('em', {}, tankWords(et.tank))))),
    h('div', { class: 'card', style: { marginTop: '10px' } },
      et.ahead.length ? seg([['past', 'Last 16 weeks'], ['race', 'To race day']], mode, v => { mode = v; draw(); }, 'engine chart range') : null,
      chart, head),
    h('div', { class: 'foot' }, 'Engine: your effort points over about six weeks, as a week. It grows as you train. Tank: the last week against your engine; above 70% is fresh, below 25% means rest. The forecast runs the plan\u2019s sessions as written.'));
}

// ======================================================== 6 past you, same route
export function pastYouCard(rt, st) {
  if (!isOn('pastroute', st)) return null;
  const py = pastYou(runsHere(st, rt), rt.m);
  if (!py) return null;
  let pick = py.then[py.then.length - 1].ym; // the furthest back by default
  const body = h('div');
  const draw = () => {
    const m = py.then.find(x => x.ym === pick);
    const ahead = m.lead >= 0;
    const gapM = Math.min(Math.abs(m.metres), 600);
    const svg = svgEl('0 0 320 84', `today's you ${ahead ? 'ahead of' : 'behind'} ${monthName(m.ym)} you`,
      `<text x="10" y="14" font-size="12" font-weight="600" fill="#c9d6ea">You now</text>
       <text x="10" y="52" font-size="12" font-weight="600" fill="#c9d6ea">${monthName(m.ym)} you</text>
       <line x1="10" x2="310" y1="28" y2="28" stroke="rgba(255,255,255,.25)" stroke-width="10" stroke-linecap="round"/>
       <line x1="10" x2="310" y1="66" y2="66" stroke="rgba(255,255,255,.25)" stroke-width="10" stroke-linecap="round"/>
       <line x1="306" x2="306" y1="16" y2="80" stroke="#fff" stroke-width="2"/>
       <circle cx="${ahead ? 306 : 306 - gapM * 0.4}" cy="28" r="8" fill="var(--accent)"/>
       <circle cx="${ahead ? 306 - gapM * 0.4 : 306}" cy="66" r="7" fill="var(--z2)"/>`);
    body.replaceChildren(
      hero('Past you, same route',
        h('h3', {}, ahead ? `You\u2019d finish ${fmtTime(m.lead)} ahead of ${monthName(m.ym)} you` : `${monthName(m.ym)} you would win by ${fmtTime(-m.lead)}`),
        svg,
        h('div', { class: 'why' }, `${Math.abs(m.metres)} m ${ahead ? 'clear' : 'back'} at the finish, ${m.effort}. Easy runs only: ${py.now.n} this month, ${m.n} in ${monthName(m.ym)}.`)),
      h('div', { class: 'list', style: { marginTop: '10px' } },
        row({ title: `${monthName(py.now.ym)} (now)`, meta: [py.now.hr ? `${Math.round(py.now.hr)} bpm` : null, py.now.rpe ? `felt ${py.now.rpe}/10` : null].filter(Boolean).join(' · ') || null, val: fmtPace(py.now.pace, false) + ' /km' }),
        row({ title: monthName(m.ym), meta: [m.hr ? `${Math.round(m.hr)} bpm` : null, m.rpe ? `felt ${m.rpe}/10` : null].filter(Boolean).join(' · ') || null, val: fmtPace(m.pace, false) + ' /km' })));
  };
  draw();
  return section('Past you',
    py.then.length > 1 ? chips(py.then.map(x => [x.ym, monthName(x.ym)]), [pick], v => { pick = v; draw(); }, { multi: false }) : null,
    body,
    h('div', { class: 'foot' }, 'Your easy runs here each month, raced against each other. Runs logged by hand count when you pick this route.'));
}

// ======================================================== 1 route checkpoints
// The route drawn so a tap can be turned back into a place on it.
function tapRoute(pts, cps, onTap) {
  const lats = pts.map(p => p[0]), lons = pts.map(p => p[1]);
  const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
  const k = Math.cos((la0 + la1) / 2 * Math.PI / 180);
  const S = 300 / Math.max((lo1 - lo0) * k || 1e-4, (la1 - la0) || 1e-4);
  const W = (lo1 - lo0) * k * S + 40, H = (la1 - la0) * S + 40;
  const P = p => [20 + (p[1] - lo0) * k * S, 20 + (la1 - p[0]) * S];
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${P(p).map(v => v.toFixed(1)).join(',')}`).join('');
  const atM = m => { let cum = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; const seg = Math.hypot((b[0] - a[0]) * 111320, (b[1] - a[1]) * 111320 * k); if (cum + seg >= m) return P(b); cum += seg; } return P(pts[pts.length - 1]); };
  let inner = `<path d="${d}" fill="none" stroke="var(--z1)" stroke-width="12" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="var(--navy)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  cps.forEach((c, i) => { const [x, y] = atM(c.m); inner += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="11" fill="var(--accent)"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${i + 1}</text>`; });
  const svg = svgEl(`0 0 ${W.toFixed(0)} ${H.toFixed(0)}`, 'route: tap to add a checkpoint', inner);
  svg.style.maxHeight = '260px'; svg.style.cursor = onTap ? 'crosshair' : '';
  if (onTap) svg.addEventListener('click', e => {
    const b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W, y = (e.clientY - b.top) / b.height * H;
    onTap([la1 - (y - 20) / S, lo0 + (x - 20) / (k * S)]);
  });
  return svg;
}

export function checkpointsSection(rt, st, refresh) {
  if (!isOn('checkpoints', st)) return null;
  const cps = [...(rt.cps || [])].sort((a, b) => a.m - b.m);
  return section('Checkpoints',
    list(...cps.map((c, i) => row({ left: h('span', { class: 'cp-num' }, String(i + 1)), title: c.name, meta: `${(c.m / 1000).toFixed(2)} km in`, onclick: () => cpSheet(rt, c, refresh) })),
      row({ left: tile('pin', 'orange'), title: 'Add a checkpoint', meta: 'A bridge, a gate, a corner: tap it on the route', onclick: () => cpSheet(rt, null, refresh) })),
    h('div', { class: 'foot' }, 'On hard runs here, your ghosts report at each checkpoint as well as each km. Needs the Watch: a run logged by hand has no times along the way.'));
}

function cpSheet(rt, cp, refresh) {
  const f = { name: cp?.name || '', m: cp?.m ?? null };
  sheet(cp ? 'Checkpoint' : 'Add a checkpoint', s => {
    const shown = [...(rt.cps || []).filter(c => c.id !== cp?.id), ...(f.m != null ? [{ id: 'new', m: f.m }] : [])].sort((a, b) => a.m - b.m);
    const name = h('input', { type: 'text', maxlength: 30, value: f.name, placeholder: 'e.g. The bridge', 'aria-label': 'checkpoint name', oninput: e => { f.name = e.target.value; } });
    return h('div', {},
      h('div', { class: 'card', style: { padding: '8px' } }, tapRoute(rt.pts, shown, p => { f.m = along(rt.pts, p); s.refresh(); })),
      h('p', { class: 'small muted' }, f.m == null ? 'Tap the route where the checkpoint is.' : `${(f.m / 1000).toFixed(2)} km from the start. Tap again to move it.`),
      h('div', { class: 'list' }, inputRow('Name', name)),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', type: 'button', disabled: f.m == null, onclick: () => {
          update(x => { const q = x.routes.find(y => y.id === rt.id); if (!q) return; q.cps = (q.cps || []).filter(c => c.id !== cp?.id); q.cps.push({ id: cp?.id || uuid(), name: f.name.trim().slice(0, 30) || `Checkpoint ${q.cps.length + 1}`, m: f.m }); q.cps.sort((a, b) => a.m - b.m); });
          haptic('success'); s.close(); refresh?.();
        } }, 'Save'),
        cp ? h('button', { class: 'btn danger', type: 'button', onclick: () => { update(x => { const q = x.routes.find(y => y.id === rt.id); if (q) q.cps = (q.cps || []).filter(c => c.id !== cp.id); }); s.close(); refresh?.(); } }, 'Delete') : null));
  });
}

/** Under the ghost table on a hard run: the checkpoints, and the replay. */
export function ghostExtras(r, rt, g, st) {
  const out = [];
  if (isOn('checkpoints', st) && rt.cps?.length) {
    const rows = checkpointGaps(r, g.ghosts, rt.cps, rt.m);
    if (rows.length) out.push(h('table', { class: 't ghost-t', style: { marginTop: '10px' } },
      h('thead', {}, h('tr', {}, h('th', {}, 'Checkpoint'), h('th', { class: 'n' }, 'You'), ...g.ghosts.map(x => h('th', { class: 'n' }, x.name)))),
      h('tbody', {}, ...rows.map(c => h('tr', {}, h('td', {}, c.name), h('td', { class: 'n' }, fmtTime(c.t)), ...c.gaps.map(d => h('td', { class: 'n ' + (d == null ? '' : d <= 0 ? 'ahead' : 'behind') }, d == null ? '–' : sign(d))))))));
  }
  if (isOn('replay', st) && (r.samples || []).some(p => p.d != null)) out.push(h('button', { class: 'btn secondary block', type: 'button', style: { marginTop: '10px' }, onclick: () => replaySheet(r, rt, g) }, icon('play'), 'Replay against your ghosts'));
  return out;
}

// ======================================================== 13 ghost replay
// One lap of a running track stands for the whole run: each runner goes round once.
const TRACK = { cx1: 104, cx2: 236, cy: 112, len: 132 };
function trackPos(f, R) {
  const { cx1, cx2, cy, len } = TRACK, arc = Math.PI * R, per = 2 * len + 2 * arc;
  let s = ((f % 1) + 1) % 1 * per;
  if (s < len) return [cx1 + s, cy + R];
  s -= len; if (s < arc) { const a = Math.PI / 2 - s / R; return [cx2 + R * Math.cos(a), cy + R * Math.sin(a)]; }
  s -= arc; if (s < len) return [cx2 - s, cy - R];
  s -= len; const a = -Math.PI / 2 - s / R; return [cx1 + R * Math.cos(a), cy + R * Math.sin(a)];
}
const lanePath = R => `M${TRACK.cx1},${TRACK.cy + R}L${TRACK.cx2},${TRACK.cy + R}A${R},${R} 0 0 0 ${TRACK.cx2},${TRACK.cy - R}L${TRACK.cx1},${TRACK.cy - R}A${R},${R} 0 0 0 ${TRACK.cx1},${TRACK.cy + R}Z`;

export function replaySheet(r, rt, g) {
  const end = Math.max(r.duration, ...g.ghosts.map(x => x.run.duration));
  const runners = [{ name: 'You', run: r, R: 92, col: 'var(--accent)', rad: 9 }, ...g.ghosts.map((x, i) => ({ name: x.name, run: x.run, R: 76 - i * 15, col: ['var(--z2)', 'var(--z3)', 'var(--z1)'][i] || 'var(--z1)', rad: 7 }))];
  let t = 0, timer = null;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  sheet(`Replay on ${rt.name}`, s => {
    const svg = svgEl('0 0 340 224', 'your run and your ghosts going round a track', `<rect width="340" height="224" rx="16" fill="var(--solid)"/>` + runners.map(x => `<path d="${lanePath(x.R)}" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="12"/>`).join('') + `<line x1="${TRACK.cx1}" x2="${TRACK.cx1}" y1="${TRACK.cy + 100}" y2="${TRACK.cy + 50}" stroke="#fff" stroke-width="2"/>`);
    const dots = runners.map(x => { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('r', x.rad); c.setAttribute('fill', x.col); svg.append(c); return c; });
    const legend = h('div', { class: 'rp-legend' });
    const moment = h('p', { class: 'small', style: { margin: '8px 2px 0' } });
    const slider = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'time in the run', style: { width: '100%' }, oninput: e => { stop(); t = +e.target.value / 1000 * end; draw(); } });
    const play = h('button', { class: 'btn', type: 'button', onclick: () => (timer ? stop() : start()) }, icon('play'), 'Play');
    const draw = () => {
      const d = distAt(r, Math.min(t, r.duration));
      runners.forEach((x, i) => {
        const f = Math.min(1, distAt(x.run, Math.min(t, x.run.duration)) / (x.run.distance || 1));
        const [px, py] = trackPos(f, x.R);
        dots[i].setAttribute('cx', px.toFixed(1)); dots[i].setAttribute('cy', py.toFixed(1));
      });
      // Gap to each ghost where you are now: when they passed this distance.
      const gaps = g.ghosts.map(x => { const gt = timeAt(x.run, d / (r.distance || 1) * (x.run.distance || 1)); if (t >= r.duration) return g.finish[g.ghosts.indexOf(x)]; return gt == null ? null : Math.round(t - gt); });
      legend.replaceChildren(
        h('div', {}, h('i', { style: { background: 'var(--accent)' } }), h('b', {}, 'You'), h('span', { class: 'num' }, `${(d / 1000).toFixed(1)} km`)),
        ...g.ghosts.map((x, i) => h('div', {}, h('i', { style: { background: runners[i + 1].col } }), h('b', {}, x.name), h('span', { class: 'num' }, gapWords(gaps[i])))));
      const km = Math.max(1, Math.ceil(d / 1000));
      const best = gaps[gaps.length - 1];
      moment.textContent = t >= r.duration ? `Finished: ${g.finish.map((f, i) => `${g.ghosts[i].name.toLowerCase()} ${f <= 0 ? fmtTime(-f) + ' ahead' : fmtTime(f) + ' behind'}`).join(', ')}.`
        : best == null ? `Km ${km}.` : `Km ${km}: ${best <= 0 ? `${fmtTime(-best)} up on your best here` : `${fmtTime(best)} down on your best here`}.`;
      slider.value = String(Math.round(t / end * 1000));
    };
    const stop = () => { clearInterval(timer); timer = null; play.replaceChildren(icon('play'), 'Play'); };
    const start = () => {
      if (t >= end) t = 0;
      play.replaceChildren(icon('pause'), 'Pause');
      // About 12 seconds for the whole run; with reduced motion, a km at a time.
      const step = reduce ? end / Math.max(1, Math.round((r.distance || 5000) / 1000)) : end / 240;
      timer = setInterval(() => { t = Math.min(end, t + step); draw(); if (t >= end) stop(); }, reduce ? 700 : 50);
    };
    draw();
    return h('div', {}, h('div', { class: 'card', style: { padding: '8px' } }, svg), legend, moment, slider, h('div', { class: 'btn-row' }, play),
      h('p', { class: 'small muted' }, 'One lap stands for the whole run: whoever is further round has covered more of it at that moment.'));
  }, { onClose: () => clearInterval(timer) });
}

// ======================================================== 2 a route for this session
export function routeForSheet(se) {
  sheet('A route for this session', s => {
    const st = get();
    let dark = isDark(new Date().toISOString());
    const out = h('div');
    const draw = () => {
      const opts = routesFor(st, se.mins || 30, rt => runsHere(st, rt), { dark }).slice(0, 4);
      out.replaceChildren(list(...opts.map((o, i) => row({
        left: tile('map', i ? 'gray' : 'teal'),
        title: o.how.kind === 'out' ? `${o.route.name}: out and back` : o.how.kind === 'laps' ? `${o.route.name}, ${o.how.laps} laps` : o.route.name,
        meta: [o.how.kind === 'out' ? `Turn round at ${o.how.turn} min` : `Usually ${o.how.kind === 'laps' ? o.usual * o.how.laps : o.usual} min easy${o.timed ? '' : ' (from your easy pace)'}${extraWords((se.mins || 30) - (o.how.kind === 'laps' ? o.usual * o.how.laps : o.usual))}`, o.darkRuns && dark ? `run after dark ${o.darkRuns} time${o.darkRuns === 1 ? '' : 's'}` : null].filter(Boolean).join(' · '),
        right: se.routeId === o.route.id ? icon('check') : null,
        onclick: () => { update(x => { const q = findSession(x.plan, se.id)?.session; if (q) q.routeId = o.route.id; }); se.routeId = o.route.id; toast(`${o.route.name} for ${se.title}`); s.close(); },
      }))));
    };
    if (!(st.routes || []).length) return h('p', {}, 'Save a route from a run summary first: routes come from places you have already run, so nothing needs a map from the internet.');
    draw();
    return h('div', {},
      h('p', { class: 'small muted', style: { marginTop: 0 } }, `${se.title}: about ${se.mins || 30} min. Your saved routes, by how well they fit the time.`),
      out,
      section('', list(h('label', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Running after dark'), h('div', { class: 'meta' }, 'Prefer routes you have already run in the dark')),
        h('input', { type: 'checkbox', role: 'switch', checked: dark, onchange: e => { dark = e.target.checked; draw(); } })))),
      h('p', { class: 'small muted' }, 'Run Coach can\u2019t see street lights or new streets: it only knows routes you have run. Your patch (Progress → Journey) shows streets nearby you haven\u2019t.'));
  });
}

const extraWords = d => (d >= 5 ? `: add about ${Math.round(d)} min at the end` : d <= -5 ? `: about ${Math.round(-d)} min too long, cut a corner` : '');

// ======================================================== 3 your patch
export function patchSection(st) {
  if (!isOn('patch', st)) return null;
  const bubble = st.prefs?.bubble?.r ? st.prefs.bubble : null;
  const P = patch(st, { bubble });
  if (!P.cells.size) return null;
  let mode = 'often';
  const box = h('div');
  const note = h('p', { class: 'small muted', style: { margin: '8px 2px 0' } });
  const keys = [...P.cells.keys(), ...P.explore].map(cellXY);
  const ys = keys.map(k => k[0]), xs = keys.map(k => k[1]);
  // A margin of two squares, and squares no bigger than 16 px, so it reads as a place.
  const y1 = Math.max(...ys) + 2, y0 = Math.min(...ys) - 2, x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + 2;
  const cols = x1 - x0 + 1, rows = y1 - y0 + 1, c = Math.min(340 / cols, 16), W = cols * c, H = rows * c;
  const max = Math.max(...[...P.cells.values()].map(v => v.n));
  const month = ymd().slice(0, 7);
  const draw = () => {
    let inner = `<rect width="${W.toFixed(0)}" height="${H.toFixed(0)}" rx="6" fill="var(--fill)"/>`;
    for (const [k, v] of P.cells) {
      const [y, x] = cellXY(k);
      const f = Math.log(1 + v.n) / Math.log(1 + max);
      const col = mode === 'new' ? (v.first.startsWith(month) ? 'var(--accent)' : 'var(--z1)') : f > 0.75 ? 'var(--z5)' : f > 0.5 ? 'var(--z4)' : f > 0.25 ? 'var(--z3)' : 'var(--z2)';
      inner += `<rect x="${((x - x0) * c + 0.4).toFixed(1)}" y="${((y1 - y) * c + 0.4).toFixed(1)}" width="${(c - 0.8).toFixed(1)}" height="${(c - 0.8).toFixed(1)}" rx="2" fill="${col}"/>`;
    }
    if (mode === 'explore') for (const k of P.explore) {
      const [y, x] = cellXY(k);
      inner += `<rect x="${((x - x0) * c + 1.5).toFixed(1)}" y="${((y1 - y) * c + 1.5).toFixed(1)}" width="${(c - 3).toFixed(1)}" height="${(c - 3).toFixed(1)}" rx="2" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="3 2"/>`;
    }
    const svg = svgEl(`0 0 ${W.toFixed(0)} ${H.toFixed(0)}`, `${P.cells.size} squares run`, inner);
    svg.style.maxHeight = '320px';
    box.replaceChildren(svg);
    note.textContent = mode === 'often' ? `${P.cells.size} squares, about ${P.km2} km². Darker is run more often.` : mode === 'new' ? `${P.isNew} new square${P.isNew === 1 ? '' : 's'} this month, in orange.` : `${P.explore.length} squares next to ones you know that you have never run: a new way round for an easy day.`;
  };
  draw();
  return section('Your patch', h('div', { class: 'card' },
    seg([['often', 'How often'], ['new', 'New this month'], ['explore', 'To explore']], mode, v => { mode = v; draw(); }, 'patch view'),
    h('div', { style: { marginTop: '10px' } }, box), note),
    h('div', { class: 'foot' }, `Squares about 200 m across, wherever you run. No map is loaded and nothing leaves the phone.${bubble ? ' Your home bubble is left blank.' : ''}`));
}

// ======================================================== 12 home bubble
export function bubbleSheet() {
  sheet('Home bubble', s => {
    const st = get(), b = st.prefs?.bubble || {};
    const start = st.runs.find(r => r.route?.length > 5)?.route[0];
    const set = patchB => { update(x => { x.prefs = { ...(x.prefs || {}), bubble: { ...(x.prefs?.bubble || {}), ...patchB } }; }); s.refresh(); };
    return h('div', {},
      h('p', { class: 'small', style: { marginTop: 0 } }, 'Most runs start at your front door. The home bubble cuts the start and end out of every route before it leaves the phone, so a picture of your run never shows where you live.'),
      section('Size', seg([[0, 'Off'], [200, '200 m'], [400, '400 m'], [800, '800 m']], b.lat ? (b.r || 0) : 0, v => { if (v && !b.lat) { toast('Set where it is first'); s.refresh(); return; } set({ r: v }); }, 'bubble size')),
      section('Where', list(
        row({ left: tile('pin', 'red'), title: b.lat ? 'Set' : 'Not set yet', meta: b.lat ? 'Where you usually start. Kept on this phone only.' : 'Use the start of your last run with a route', val: null }),
        start ? row({ left: tile('run', 'gray'), title: b.lat ? 'Move it to where my last run started' : 'Use where my last run started', onclick: () => { set({ lat: +start[0].toFixed(4), lon: +start[1].toFixed(4), r: b.r || 400 }); toast('Home bubble set'); } }) : null,
        b.lat ? row({ left: tile('x', 'gray'), title: 'Remove it', onclick: () => { update(x => { const p = { ...(x.prefs || {}) }; delete p.bubble; x.prefs = p; }); s.refresh(); } }) : null)),
      section('Trimmed from', list(
        row({ left: tile('share', 'orange'), title: 'Run postcards', meta: 'The picture you share' }),
        row({ left: tile('map', 'teal'), title: 'Your patch', meta: 'Left blank' }),
        row({ left: tile('doc', 'gray'), title: 'Export for an AI', meta: 'Never has maps or places in it' })),
        h('div', { class: 'foot' }, 'Your own run maps on this phone stay whole.')));
  });
}

// ======================================================== 7 run postcard
export function postcardSheet(r, shareRun) {
  const st0 = get();
  const f = { style: st0.prefs?.cardStyle || 'card', times: true, bubble: !!st0.prefs?.bubble?.r };
  let url = null;
  sheet('Share this run', s => {
    const st = get();
    const img = h('img', { class: 'pc-preview', alt: 'preview of the picture' });
    const route = f.bubble ? trimRoute(r.route, st.prefs?.bubble) : r.route;
    const opts = { style: f.style, hideTimes: !f.times, route };
    import('./widgets.js').then(m => m.runCardBlob({ ...r, route }, opts)).then(b => { if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(b); img.src = url; });
    return h('div', {},
      seg([['card', 'Card'], ['postcard', 'Postcard'], ['bib', 'Race bib'], ['lanes', 'Lanes']], f.style, v => { f.style = v; update(x => { x.prefs = { ...(x.prefs || {}), cardStyle: v }; }); s.refresh(); }, 'style'),
      h('div', { class: 'pc-frame' }, img),
      list(
        h('label', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Show time and pace')), h('input', { type: 'checkbox', role: 'switch', checked: f.times, onchange: e => { f.times = e.target.checked; s.refresh(); } })),
        st.prefs?.bubble?.lat ? h('label', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Home bubble'), h('div', { class: 'meta' }, 'Cut the start and end of the route')), h('input', { type: 'checkbox', role: 'switch', checked: f.bubble, onchange: e => { f.bubble = e.target.checked; s.refresh(); } }))
          : row({ left: tile('pin', 'gray'), title: 'Set a home bubble', meta: 'So a shared route never shows where you live', onclick: bubbleSheet })),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: async () => { const res = await shareRun({ ...r, route }, opts); if (res === 'saved') toast('Image saved'); } }, icon('share'), 'Share or save')));
  }, { onClose: () => url && URL.revokeObjectURL(url) });
}

// ======================================================== 8 run journal (photos)
// Photos live in the phone's own database (IndexedDB), not in the backup file, which
// would grow too big. Each is redrawn at most 1280 px wide, which also drops its
// hidden location data (EXIF).
const DB = 'runcoach-photos';
const db = () => new Promise((res, rej) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('p', mode); const out = fn(t.objectStore('p')); t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); }); };
export const photoGet = id => tx('readonly', s => s.get(id)).catch(() => null);
const photoPut = (id, blob) => tx('readwrite', s => s.put(blob, id));
const photoDel = id => tx('readwrite', s => s.delete(id));
/** Every photo gone: for "Delete everything". */
export const clearPhotos = () => { try { indexedDB.deleteDatabase(DB); } catch { /* no database yet */ } };
// Photos whose run was deleted (kept until now so Undo could bring them back).
const prunePhotos = async ids => { try { const keys = await tx('readonly', s => s.getAllKeys()); for (const k of keys || []) if (!ids.has(k)) await photoDel(k); } catch { /* nothing stored */ } };

async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.82));
}

export function photoSection(r, st, refresh) {
  if (!isOn('journal', st)) return null;
  const box = h('div', { class: 'jr-photo' });
  const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async e => {
    const file = e.target.files?.[0]; if (!file) return;
    try { const b = await shrink(file); await photoPut(r.id, b); update(x => { const q = x.runs.find(y => y.id === r.id); if (q) q.photo = true; }); toast('Photo added'); refresh?.(); }
    catch { toast('Couldn\u2019t read that photo'); }
  } });
  if (r.photo) photoGet(r.id).then(b => { if (!b) return; const u = URL.createObjectURL(b); box.replaceChildren(h('img', { src: u, alt: 'photo from this run', onload: () => setTimeout(() => URL.revokeObjectURL(u), 1000) })); });
  return section('Photo', r.photo ? box : null, h('div', { class: 'btn-row' },
    h('button', { class: 'btn secondary', type: 'button', onclick: () => pick.click() }, icon('plus'), r.photo ? 'Change photo' : 'Add a photo'),
    r.photo ? h('button', { class: 'btn secondary', type: 'button', onclick: async () => { await photoDel(r.id).catch(() => {}); update(x => { const q = x.runs.find(y => y.id === r.id); if (q) delete q.photo; }); refresh?.(); } }, 'Remove') : null), pick,
    h('div', { class: 'foot' }, 'Kept on this phone, not in backups. Its location data is removed.'));
}

export function journalSheet(openRun, logLine) {
  sheet('Run journal', () => {
    const st = get();
    const runs = st.runs.slice(0, 60);
    prunePhotos(new Set(st.runs.map(r => r.id)));
    if (!runs.length) return h('p', {}, 'Your runs show up here with their photos, notes and mood.');
    const moodW = { worse: 'Felt worse after', same: 'Felt the same', better: 'Felt better after' };
    return h('div', { class: 'journal' }, ...runs.map(r => {
      const pic = h('div', { class: 'jr-thumb' });
      if (r.photo) photoGet(r.id).then(b => { if (b) { const u = URL.createObjectURL(b); pic.append(h('img', { src: u, alt: '', onload: () => setTimeout(() => URL.revokeObjectURL(u), 1000) })); } });
      return h('button', { class: 'jr-item', type: 'button', onclick: () => openRun(r.id) },
        r.photo ? pic : null,
        h('div', { class: 'jr-text' },
          h('b', {}, fmtDate(r.date, { day: true, year: true })),
          h('span', { class: 'small' }, logLine(r, st, r.sessionId ? findSession(st.plan, r.sessionId)?.session : null).replace(/^- [^·]*· /, '')),
          r.mood ? h('span', { class: 'small muted' }, moodW[r.mood]) : null));
    }));
  }, { tall: true });
}

// ======================================================== 9 month promise
export function promiseCard(st, today = ymd()) {
  if (!isOn('promise', st) || !st.plan) return null;
  const ym = today.slice(0, 7);
  const p = (st.promises || []).find(x => x.ym === ym);
  if (!p) return list(row({ left: tile('star', 'orange'), title: `Make ${monthName(ym)}\u2019s promise`, meta: 'One small thing for the month, sized to your plan', onclick: () => promiseSheet(ym) }));
  const pr = promiseProgress(st, p, today);
  const label = promiseOptions(st, ym).find(o => o.kind === p.kind)?.title || p.title;
  const frac = Math.max(0, Math.min(1, pr.frac));
  const ring = svgEl('0 0 120 70', `${Math.round(frac * 100)}% of the promise`,
    `<path d="M35,62 L85,62 A27,27 0 0 0 85,8 L35,8 A27,27 0 0 0 35,62Z" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="9"/>
     <path d="M35,62 L85,62 A27,27 0 0 0 85,8 L35,8 A27,27 0 0 0 35,62Z" fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" pathLength="100" stroke-dasharray="${(frac * 100).toFixed(1)} 100"/>
     <text x="60" y="41" text-anchor="middle" font-size="17" font-weight="700" fill="#fff" class="num">${p.kind === 'easy' ? pr.pct + '%' : `${pr.done}/${pr.of}`}</text>`);
  ring.setAttribute('class', 'pr-ring');
  return h('button', { class: 'hero idea-hero pr-card', type: 'button', onclick: () => promiseSheet(ym) },
    h('div', { class: 'kicker' }, `${monthName(ym)}\u2019s promise`),
    h('div', { class: 'pr-row' }, ring, h('div', {}, h('h3', {}, label), h('div', { class: 'why' }, pr.alive ? 'On track. A skip with a reason (ill, injured, lighter) still counts.' : 'Missed one this month. Still worth keeping the rest; nothing carries over.'))));
}

export function promiseSheet(ym) {
  sheet(`${monthName(ym)}\u2019s promise`, s => {
    const st = get();
    const cur = (st.promises || []).find(x => x.ym === ym);
    const past = (st.promises || []).filter(x => x.ym < ym).sort((a, b) => b.ym.localeCompare(a.ym)).slice(0, 6);
    const opts = promiseOptions(st, ym);
    return h('div', {},
      h('p', { class: 'small', style: { marginTop: 0 } }, 'One small promise a month, made from your plan. It can\u2019t add runs, and there is no streak to lose: each month starts fresh.'),
      list(...opts.map(o => row({ left: tile(o.blocked ? 'x' : cur?.kind === o.kind ? 'check' : 'star', o.blocked ? 'gray' : 'orange'), title: o.title, meta: o.meta, cls: o.blocked ? 'blocked' : '',
        onclick: o.blocked ? () => toast('That would add runs: the plan decides how much you run') : () => { update(x => { x.promises = [...(x.promises || []).filter(y => y.ym !== ym), { ym, kind: o.kind, target: o.target, title: o.title, made: ymd() }].slice(-24); }); haptic('success'); toast('Promise made'); s.close(); } }))),
      past.length ? section('Past promises', list(...past.map(p => { const pr = promiseProgress(st, p); return row({ left: tile(pr.kept ? 'check' : 'minus', pr.kept ? 'green' : 'gray'), title: `${monthName(p.ym)}: ${p.title}`, meta: pr.kept ? 'Kept' : 'Not this time', val: p.kind === 'easy' ? pr.pct + '%' : `${pr.done}/${pr.of}` }); }))) : null);
  });
}

// ======================================================== 10 strength on the leg
function legSvg(view, sets, max) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '30 0 170 470'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'sl-leg');
  let inner = view === 'front' ? LEG_FRONT : LEG_BACK;
  for (const [k, , x, y] of view === 'front' ? FRONT : BACK) {
    const n = sets[k] || 0; if (!n) continue;
    const f = n / max;
    inner += `<ellipse cx="${x}" cy="${y}" rx="${18 + 10 * f}" ry="${26 + 14 * f}" fill="${f > 0.66 ? 'var(--z5)' : f > 0.33 ? 'var(--z4)' : 'var(--z3)'}" opacity=".85"/>`;
  }
  svg.innerHTML = inner;
  return svg;
}

export function strengthLegSection(session, st) {
  if (!isOn('strengthleg', st) || session.type !== 'strength') return null;
  let ex;
  try { ex = workoutSteps(session, st); } catch { return null; }
  const sets = setsPerSpot(ex);
  const spots = Object.keys(sets).filter(k => PROTECTS[k]);
  if (!spots.length) return null;
  const max = Math.max(...Object.values(sets));
  // The week's done strength sessions together.
  const mon = mondayOf(session.date);
  const week = (st.plan?.weeks || []).flatMap(w => w.sessions).filter(x => x.type === 'strength' && x.done && x.date >= mon && x.date <= addDays(mon, 6));
  const open = (st.niggles || []).filter(n => !n.resolved && n.spot);
  const near = open.filter(n => spots.some(sp => PROTECTS[sp][1].includes(n.spot)));
  const off = Object.keys(sets).filter(k => !FRONT.concat(BACK).some(s => s[0] === k)).map(k => (k === 'core' ? 'Core' : spotLabel(k) || k));
  return section(session.done ? 'What it worked' : 'What it works',
    h('div', { class: 'card sl-card' },
      h('div', { class: 'sl-legs' }, h('figure', {}, legSvg('front', sets, max), h('figcaption', {}, 'Front')), h('figure', {}, legSvg('back', sets, max), h('figcaption', {}, 'Back'))),
      off.length ? h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, `Off the leg: ${off.join(' · ')}`) : null),
    list(...spots.sort((a, b) => sets[b] - sets[a]).slice(0, 4).map(k => row({ title: `${spotLabel(k) || k}: ${sets[k]} set${sets[k] === 1 ? '' : 's'}`, meta: PROTECTS[k][0] }))),
    near.length ? h('div', { class: 'infobox', style: { marginTop: '10px' } }, `This works the area around your ${near.map(n => n.where).join(' and ')}. Slow and pain-free is the rule: stop an exercise if it hurts more than 3/10.`) : null,
    h('div', { class: 'foot' }, `The same leg as the pain log. ${week.length ? `${week.length} strength session${week.length === 1 ? '' : 's'} done this week.` : ''}`));
}

// ======================================================== 14 tune-up races
export function tuneUpRow(st) {
  if (!isOn('tuneup', st) || !st.plan) return null;
  if (!tuneUps(st, 5000).length && !tuneUps(st, 10000).length) return null;
  return list(row({ left: tile('trophy', 'red'), title: 'Tune-up races', meta: 'Weeks with room for a 5K, 10K or 10-mile race', onclick: tuneUpSheet }));
}

export function tuneUpSheet() {
  let dist = 5000, pick = null;
  sheet('Tune-up races', s => {
    const st = get();
    const opts = tuneUps(st, dist);
    if (pick && !opts.some(o => o.monday === pick)) pick = null;
    const o = opts.find(x => x.monday === pick) || opts.find(x => x.best) || opts[0];
    const label = TUNE_UPS.find(t => t[0] === dist)[1];
    return h('div', {},
      chips(TUNE_UPS.map(([d, l]) => [d, l]), [dist], v => { dist = v; pick = null; s.refresh(); }, { multi: false }),
      !opts.length ? h('p', {}, `No week has room for a ${label} race: it needs a hard session to replace, outside the taper, and ${dist > 12000 ? 'five' : 'three'} weeks before race day.`) : h('div', {},
        h('div', { class: 'tu-weeks', role: 'group', 'aria-label': 'weeks' }, ...opts.map(x => h('button', { type: 'button', class: 'chip' + (x.best ? ' best' : ''), 'aria-pressed': String(x === o), onclick: () => { pick = x.monday; s.refresh(); } }, `Wk ${x.week}`))),
        hero(`Week ${o.week} · ${fmtDate(o.date, { day: true })}`,
          h('h3', {}, `Race a ${label} here${o.best ? ', the best fit' : ''}`),
          h('ul', { class: 'parts' },
            h('li', {}, h('span', {}, 'Replaces'), h('span', {}, o.replaces.title)),
            h('li', {}, h('span', {}, 'Before it'), h('span', {}, o.before)),
            h('li', {}, h('span', {}, 'After it'), h('span', {}, o.after)),
            o.expect ? h('li', {}, h('span', {}, 'Your fitness says'), h('span', {}, `about ${o.expect}`)) : null,
            h('li', {}, h('span', {}, 'Tells you'), h('span', {}, 'Your half-marathon time, and new training paces'))),
          h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: () => { addTuneUp(o, dist, label); s.close(); } }, 'Put it in the plan'))),
        dist === 5000 ? h('p', { class: 'small muted' }, 'parkrun is a free, timed 5K every Saturday at 9:00, with parks all over London. Register once at parkrun.org.uk and bring the barcode.') : null));
  });
}

function addTuneUp(o, dist, label) {
  let snap = null;
  update(x => {
    const w = x.plan.weeks.find(q => q.monday === o.monday);
    if (!w) return;
    snap = JSON.parse(JSON.stringify(w.sessions));
    const hard = w.sessions.find(q => q.id === o.replaces.id);
    const sat = o.saturday && w.sessions.find(q => q.id === o.saturday.id);
    if (!hard) return;
    if (sat && sat.id !== hard.id) sat.date = hard.date; // Saturday's run takes the hard session's day
    const raceMin = Math.round((o.expect ? +o.expect.split(':').reduce((a, v) => a * 60 + +v, 0) : dist / 1000 * 330) / 60);
    Object.assign(hard, { type: 'tt', title: `Tune-up race: ${label}`, date: o.date, tuneUp: dist, parts: [{ label: 'Warm-up + strides', mins: 12, pace: 'E' }, { label: 'Race', dist, pace: 'TT' }, { label: 'Cool-down', mins: 8, pace: 'E' }], mins: raceMin + 20, hardMins: raceMin });
    const easy = (q, mins) => Object.assign(q, { type: 'easy', title: `Easy ${mins} min`, parts: [{ label: 'Easy', mins, pace: 'E' }], mins, hardMins: 0 });
    const fri = w.sessions.find(q => q.date === addDays(o.date, -1) && !q.noRun && !q.done && q.id !== hard.id);
    if (fri) easy(fri, 20);
    const sun = w.sessions.find(q => q.date === addDays(o.date, 1) && !q.noRun && !q.done);
    if (sun && (sun.type === 'long' || sun.type === 'long_rp')) easy(sun, 30);
    w.sessions.sort((a, b) => a.date.localeCompare(b.date));
    logChange(x, `Tune-up race: ${label} on ${fmtDate(o.date, { day: true })}, in place of ${o.replaces.title}`);
  });
  toast(`${label} race added to week ${o.week}`, { action: 'Undo', onAction: () => update(x => { const w = x.plan.weeks.find(q => q.monday === o.monday); if (w && snap) { w.sessions = snap; logChange(x, `Took out the ${label} tune-up race`); } }) });
}

// ======================================================== 11 safe home
export function safeHomeSheet(se) {
  sheet('Safe home', s => {
    const st = get();
    const rt = se.routeId ? st.routes?.find(r => r.id === se.routeId) : null;
    const out = st.prefs?.safe?.date === ymd() && st.prefs.safe.sessionId === se.id ? st.prefs.safe : null;
    const T = safeTexts(se, out ? new Date(out.left) : new Date(), { route: rt?.name });
    const run = st.runs.find(r => r.sessionId === se.id) || (out ? st.runs.find(r => r.start && r.start >= out.left) : null);
    const home = safeTexts(se, new Date(), { run }).home;
    const send = async (text, then) => {
      let ok = false;
      try { if (navigator.share) { await navigator.share({ text }); ok = true; } } catch (e) { if (e.name === 'AbortError') return; }
      if (!ok) { try { await navigator.clipboard.writeText(text); toast('Copied: paste it into a message'); ok = true; } catch { toast(text); } }
      then?.();
    };
    const msg = (title, text, btn, then, on = true) => h('div', { class: 'sh-msg' + (on ? '' : ' off') }, h('b', {}, title), h('p', {}, text), on ? h('button', { class: 'btn small', type: 'button', onclick: () => send(text, then) }, icon('send'), btn) : null);
    return h('div', {},
      h('p', { class: 'small', style: { marginTop: 0 } }, 'Ordinary texts to a parent, sent by you from Messages or WhatsApp. Nothing tracks you.'),
      msg('Leaving', T.start, out ? 'Send again' : 'Send', () => { update(x => { x.prefs = { ...(x.prefs || {}), safe: { date: ymd(), sessionId: se.id, left: new Date().toISOString(), back: T.back.toISOString() } }; }); s.refresh(); }),
      msg('Home', home, 'Send', () => { update(x => { if (x.prefs?.safe) x.prefs.safe.home = true; }); s.refresh(); }, !!out),
      msg('Running late', T.late, 'Send', null, !!out && !out.home),
      out ? h('p', { class: 'small muted' }, `Back by about ${new Date(out.back).toTimeString().slice(0, 5)}. If you're not back by then, Today will remind you to send the late text.`) : null,
      h('div', { class: 'infobox', style: { marginTop: '12px' } }, 'You come first: if something feels wrong on a run, stop and call. In an emergency, 999.'));
  });
}

/** Today: after the leaving text, a reminder to send the home one (or the late one). */
export function safeHomeCard(st, now = new Date()) {
  if (!isOn('safehome', st)) return null;
  const sf = st.prefs?.safe;
  if (!sf || sf.date !== ymd(now) || sf.home) return null;
  const se = findSession(st.plan, sf.sessionId)?.session;
  if (!se) return null;
  const ran = st.runs.some(r => r.start && r.start >= sf.left) || se.done;
  const late = !ran && now > new Date(sf.back);
  if (!ran && !late) return null;
  return list(row({ left: tile(late ? 'timer' : 'check', late ? 'orange' : 'green'), title: late ? 'Back yet? Send a quick text' : 'Home? Tell them you\u2019re back', meta: late ? `You said back by ${new Date(sf.back).toTimeString().slice(0, 5)}` : 'One tap sends the home-safe text', onclick: () => safeHomeSheet(se) }));
}

export { matchRoute, ghostPack, runsHere };
