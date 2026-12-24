import { get, update, metricSeries, trustRun, dropDoubtful } from '../store.js';
import { h, row, section, list, seg, barChart, lineChart, zoneBar, toast, sheet, inputRow, emptyState, expandable, tile } from '../ui.js';
import { hrZones, intensitySplit, efficiencyFactor, predictTime, vdotFromRace } from '../science.js';
import { projection, potential, byDate, raceGoals, zoneCheck, LEVELS, SCENARIOS, highlights, weekStreak, monthRecap } from '../analysis.js';
import { effortTab } from './effort.js';
import { guardSection, nigglePatterns, calm } from './safety.js';
import { isOn } from '../features.js';
import { labSection, postcardSection } from './lab.js';
import { effortCharts, fitnessCharts, sleepCards, timelineSheet } from './charts.js';
import { normalBand, sleepHeadline, trendHeadline } from '../insights.js';
import { streakBadge } from './today.js';
import { GOALS } from '../plan.js';
import { openRun, importSheet, logRunSheet, syncHealth } from './common.js';
import { native } from '../native.js';
import * as runsView from './log.js';
import { icon } from '../ui.js';
import { swipeParts } from '../motion.js';
import { weekReview, journeyNews } from './today.js';
import { haptic } from '../native.js';
import { scroller, milestones, bib, consistencyMap, trends, trendTile } from './widgets.js';
import { ymd, fmtDate, fmtTime, fmtPace, fmtKm, mondayOf, addDays, daysBetween, parseTime, parseYmd, MONTHS, mean, uuid } from '../util.js';

let tab = 'runs';
// Old addresses still work: #progress/predict, #progress/zones, #progress/training, #progress/race.
const OLD = { predict: 'fitness', zones: 'health', training: 'runs', race: 'fitness' };
// A section title with an ⓘ that opens the explanation, instead of grey text under it.
const isec = (title, info, ...kids) => {
  const el = section(title, ...kids);
  if (info) el.querySelector('h2')?.append(h('button', { class: 'info-i', type: 'button', 'aria-label': 'About ' + title, onclick: () => sheet(title, () => h('div', { class: 'prose' }, ...[].concat(info).map(t => h('p', {}, t)))) }, icon('info')));
  return el;
};
// Less-used detail, folded away at the end of a tab.
const more = (...kids) => h('details', { class: 'more-detail' }, h('summary', {}, 'More detail'), ...kids.filter(Boolean));
const dateX = s => parseYmd(s).getTime() / 864e5; // days since epoch, as chart x
const fmtX = x => { const d = new Date(x * 864e5); return `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; };
const fmtDay = x => { const d = new Date(x * 864e5); return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const fmtXd = x => { const d = new Date(x * 864e5); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };

export function render(root, params) {
  if (params[0]) { tab = OLD[params[0]] || params[0]; if (OLD[params[0]]) history.replaceState(null, '', '#progress/' + tab); }
  if (!['runs', 'effort', 'fitness', 'health', 'journey'].includes(tab)) tab = 'runs';
  const st = get();
  root.append(h('div', { class: 'nav' }, h('div', {}, h('h1', {}, 'Progress'), h('div', { class: 'sub' }, st.runs.length ? `${st.runs.length} run${st.runs.length === 1 ? '' : 's'} logged` : 'Nothing logged yet')),
    h('div', { class: 'nav-actions' },
      native ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Sync with Apple Health', onclick: () => syncHealth() }, icon('sync'))
        : h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Import from Apple Health', onclick: () => importSheet() }, icon('import')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Log a run', onclick: () => logRunSheet() }, icon('plus')))));
  // The two or three things worth knowing, above the tabs; each opens its tab.
  const hl = highlights(st);
  if (hl.length) root.append((hl.length > 1 ? (items => scroller(items, { label: 'Highlights, swipe for more', cls: 'hl-scroll' })) : (items => h('div', { class: 'highlights' }, ...items)))(hl.map(x => h('button', { class: 'hl', type: 'button', onclick: () => { segEl.querySelector(`[data-v="${x.tab}"]`)?.click(); holder.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); } },
    tile(x.icon, x.tone), h('div', {}, h('b', {}, x.title), h('span', {}, x.meta))))));
  const segEl = seg([['runs', 'Runs'], ['effort', 'Effort'], ['fitness', 'Fitness'], ['health', 'Health'], ['journey', journeyNews(st).any ? h('span', { class: 'has-dot' }, 'Journey') : 'Journey']], tab, v => { tab = v; history.replaceState(null, '', '#progress/' + v); draw(); }, 'progress section');
  root.append(segEl);
  const holder = h('div', { class: 'tab-body' });
  root.append(holder);
  const draw = () => {
    holder.replaceChildren();
    if (tab === 'runs') { training(holder, st); if (st.runs.length) runsList(holder, params[0] === 'runs' && params[1] ? [params[1]] : []); }
    else ({ effort: effortTabFull, fitness: predict, health, journey })[tab]?.(holder, st);
    params = [];
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) holder.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  };
  draw();
  // Swipe sideways on the content to move between Runs, Effort, Fitness, Health and Journey.
  swipeParts(holder, ['runs', 'effort', 'fitness', 'health', 'journey'], () => tab, v => { haptic('selection'); segEl.querySelector(`[data-v="${v}"]`)?.click(); });
}

// ---------- Training ----------
function training(el, st) {
  const today = ymd();
  if (!st.runs.length) { el.append(emptyState({ title: 'Your training shows up here', text: `A year of run days, trends, this month against last, and milestones. ${native ? 'They fill in as runs arrive from Apple Health.' : 'They fill in as you log or import runs.'}`, actions: native ? [['Sync with Apple Health', () => syncHealth()]] : [['Import Apple Watch runs', () => importSheet()], ['Log a run', () => logRunSheet()]] })); return; }
  const z = hrZones(st.profile);

  // Consistency: a year of run days, and the weekly streak.
  const streak = weekStreak(st, today);
  const yearRuns = st.runs.filter(r => daysBetween(r.date, today) < 364 && r.date <= today);
  el.append(section('Consistency', h('div', { class: 'cmap-card' },
    h('div', { class: 'cmap-head' },
      streakBadge(streak) || h('div', { class: 'big-num' }, h('b', {}, '0'), h('span', {}, ' weeks'), h('div', { class: 'small muted' }, 'streak')),
      h('div', { class: 'big-num' }, h('b', {}, String(yearRuns.length)), h('span', {}, ' runs'), h('div', { class: 'small muted' }, 'in the last year'))),
    expandable('Consistency', o => consistencyMap(st.runs, { today, cell: o.full ? 22 : undefined }), { note: 'Hold a day to see it. Swipe sideways for earlier weeks.' }),
    h('div', { class: 'cmap-key', 'aria-hidden': 'true' }, 'less ', ...['', 'l1', 'l2', 'l3', 'l4'].map(c => h('i', { class: 'cmap-keyi ' + c, style: { background: { '': 'var(--fill)', l1: 'var(--z1)', l2: 'var(--z2)', l3: 'var(--z3)', l4: 'var(--navy)' }[c] } })), ' more')),
    streak.best >= 2 && streak.best > streak.weeks ? h('div', { class: 'foot' }, `Best streak: ${streak.best} weeks.`) : null));


  // Trends: the last 4 weeks against the 12 before.
  const tr = trends(st.runs, today);
  if (tr) el.append(isec('Last 4 weeks', `Each number is the last 4 weeks; the arrow compares it with the ${tr.weeksB} weeks before (the longest run with the 4 weeks before).`, scroller(tr.map(trendTile), { label: 'Trends, last 4 weeks against the weeks before', dots: false })));

  // This month against last month, distance added up day by day.
  const mStart = today.slice(0, 8) + '01';
  const pmD = parseYmd(mStart); pmD.setMonth(pmD.getMonth() - 1);
  const pmStart = ymd(pmD);
  const cum = (from, toDay) => { const pts = []; let tot = 0; for (let d = 1; d <= toDay; d++) { const date = addDays(from, d - 1); if (date.slice(0, 7) !== from.slice(0, 7)) break; tot += st.runs.filter(r => r.date === date).reduce((a, r) => a + (r.distance || 0), 0) / 1000; pts.push({ x: d, y: tot }); } return pts; };
  const thisM = cum(mStart, parseYmd(today).getDate()), lastM = cum(pmStart, 31);
  if (lastM.length && (thisM[thisM.length - 1]?.y || lastM[lastM.length - 1].y)) {
    const a = thisM[thisM.length - 1]?.y || 0, b = lastM[Math.min(lastM.length, thisM.length) - 1]?.y || 0;
    el.append(section('This month', h('div', { class: 'card' },
      h('button', { class: 'btn plain small recap-link', type: 'button', onclick: () => recapSheet(today.slice(0, 7)) }, 'Month recap'),
      h('div', { class: 'big-num' }, h('b', {}, a.toFixed(1)), h('span', {}, ' km'), h('div', { class: 'small muted' }, b ? `${a >= b ? (a - b).toFixed(1) + ' km ahead of' : (b - a).toFixed(1) + ' km behind'} last month by this date` : 'Nothing logged last month')),
      lastM[lastM.length - 1].y > 0 && thisM.length > 1 ? expandable('This month against last', o => lineChart([{ points: lastM, color: 'var(--z2)', dash: '4 4', width: 1.8, name: MONTHS[pmD.getMonth()] }, { points: thisM, color: 'var(--accent)', width: 2.6, name: MONTHS[parseYmd(mStart).getMonth()] }], { xFmt: v => String(Math.round(v)), tipX: v => 'Day ' + Math.round(v), yFmt: v => v.toFixed(1) + ' km', yMin: 0, label: 'distance this month against last month', ...o })) : null,
      lastM[lastM.length - 1].y > 0 && thisM.length > 1 ? h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--accent)' } }), MONTHS[parseYmd(mStart).getMonth()]), h('span', {}, h('i', { style: { background: 'var(--z2)' } }), MONTHS[pmD.getMonth()])) : null)));
  }

  // Milestones, as race bibs.
  el.append(section('Milestones', scroller(milestones(st).map(bib), { label: 'Milestones: the closest first, swipe for more' })));

  // Weekly distance, last 16 weeks
  const m0 = mondayOf(today);
  const weeks = [];
  for (let i = 15; i >= 0; i--) {
    const mon = addDays(m0, -7 * i), sun = addDays(mon, 6);
    const rs = st.runs.filter(r => r.date >= mon && r.date <= sun);
    weeks.push({ mon, km: rs.reduce((a, r) => a + (r.distance || 0), 0) / 1000, n: rs.length, mins: rs.reduce((a, r) => a + r.duration, 0) / 60 });
  }
  const kmTot = weeks.slice(-4).reduce((a, w) => a + w.km, 0);
  el.append(section('Distance per week', h('div', { class: 'card' },
    expandable('Distance per week', o => barChart(weeks.map(w => ({ label: String(parseYmd(w.mon).getDate()), value: w.km, title: `Week of ${fmtDate(w.mon)}: ${w.km.toFixed(1)} km, ${w.n} run${w.n === 1 ? '' : 's'}` })), { fmt: v => v.toFixed(0) + ' km', label: 'km per week, last 16 weeks', ...o })),
    h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, `Last 4 weeks: ${kmTot.toFixed(1)} km in ${(n => `${n} run${n === 1 ? '' : 's'}`)(weeks.slice(-4).reduce((a, w) => a + w.n, 0))}.`))));

}


// Easy against hard, and the long-run limit: detail behind the Effort tab.
function effortDetail(st) {
  const today = ymd(), z = hrZones(st.profile);
  const el = h('div');
  // Intensity split, last 28 days
  const recent = st.runs.filter(r => daysBetween(r.date, today) <= 28);
  const sp = z ? intensitySplit(recent, z) : null;
  if (sp && (recent.length < 3 || sp.seconds < 3600)) {
    el.append(isec('Easy vs hard, last 4 weeks', null, h('div', { class: 'card small' }, `Not enough runs with heart rate yet to judge (${recent.length}).`)));
  } else if (sp) {
    const ok = sp.easy >= 0.75;
    el.append(isec('Easy vs hard, last 4 weeks', 'About 80% of running time easy (zones 1–2) is what research on endurance athletes supports (Stöggl & Sperlich 2015).', h('div', { class: 'card' },
      zoneBar([sp.easy, 0, sp.moderate, sp.hard, 0].map(v => v * 1000)),
      h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'z1' }), `Easy ${Math.round(sp.easy * 100)}%`), h('span', {}, h('i', { class: 'z3' }), `Moderate ${Math.round(sp.moderate * 100)}%`), h('span', {}, h('i', { class: 'z4' }), `Hard ${Math.round(sp.hard * 100)}%`)),
      h('p', { style: { margin: '10px 0 0' } }, h('span', { class: 'badge ' + (ok ? 'good' : 'warn') }, ok ? '✓' : '!'), ' ',
        ok ? 'On target.' : `Too much hard running: keep easy runs under ${z[1].hi} bpm.`))));
  }

  // Longest run and the 30-day cap
  const last30 = st.runs.filter(r => daysBetween(r.date, today) <= 30 && daysBetween(r.date, today) >= 0);
  const longest = last30.sort((a, b) => (b.distance || 0) - (a.distance || 0))[0];
  if (longest?.distance) {
    el.append(isec('Long run limit', 'In a 2025 study of 5,205 runners, single runs more than 10% longer than the longest of the last 30 days raised injury rates by about half (Frandsen et al.).', list(row({ title: `Next long run under ${fmtKm(longest.distance * 1.1)}`, meta: `Your longest in 30 days: ${fmtKm(longest.distance)}`, onclick: () => openRun(longest.id) }))));
  }

  return el.children.length ? el : null;
}

// Speed per heartbeat on easy runs.
function aerobic(el, st) {
  const z = hrZones(st.profile);
  // Efficiency trend: easy runs with HR
  const efRuns = st.runs.filter(r => r.avgHR && r.distance && r.duration >= 15 * 60 && r.kind !== 'race' && r.kind !== 'time trial' && (!z || r.avgHR <= z[2].hi)).slice(0, 60).reverse();
  if (efRuns.length >= 4) {
    const pts = efRuns.map(r => ({ x: dateX(r.date), y: efficiencyFactor(r), title: `${fmtDate(r.date, { year: true })}: ${efficiencyFactor(r).toFixed(2)}` }));
    const k = Math.max(3, Math.round(pts.length / 6));
    const smooth = pts.map((p, i) => ({ x: p.x, y: mean(pts.slice(Math.max(0, i - k + 1), i + 1).map(q => q.y)) }));
    const first = mean(pts.slice(0, k).map(p => p.y)), last = mean(pts.slice(-k).map(p => p.y));
    const ch = last / first - 1;
    el.append(isec('Aerobic fitness', 'Efficiency factor: speed divided by heart rate on easy and steady runs. When it rises, you run faster for the same heartbeat, which is what aerobic training does.', h('div', { class: 'card' },
      expandable('Aerobic fitness', o => lineChart([{ points: pts, dotsOnly: true, color: 'var(--z2)', r: 2.5, name: 'That run' }, { points: smooth, color: 'var(--navy)', name: 'Trend' }], { xFmt: fmtX, tipX: fmtDay, yFmt: v => v.toFixed(2), label: 'efficiency factor trend', ...o })),
      h('p', { class: 'small', style: { margin: '6px 0 0' } }, Math.abs(ch) < 0.02 ? 'Flat so far.' : ch > 0 ? `Up ${Math.round(ch * 100)}%: faster at the same heart rate.` : `Down ${Math.round(-ch * 100)}%: heat, fatigue or a break can do this.`))));
  }

}

function effortTabFull(el, st) {
  effortTab(el, st);
  effortCharts(el, st);
  const g = guardSection(st);
  if (g) el.append(g);
  const d = effortDetail(st);
  if (d) el.append(more(d));
}

function runsList(el, params) {
  const box = h('div', { class: 'section' }, h('h2', {}, 'All runs'));
  runsView.render(box, params);
  el.append(box);
  const odd = (get().doubtful || []).filter(r => !r.dropped);
  if (odd.length) el.append(section('', list(row({ left: tile('x', 'gray'), title: `${odd.length} workout${odd.length === 1 ? '' : 's'} set aside`, meta: 'Saved as runs, but the numbers can\u2019t be right. Not counted anywhere.', onclick: doubtfulSheet }))));
}

function doubtfulSheet() {
  sheet('Set aside', s => {
    const odd = (get().doubtful || []).filter(r => !r.dropped).sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date));
    if (!odd.length) return h('p', { class: 'muted' }, 'Nothing set aside.');
    return h('div', {},
      h('p', { class: 'small muted' }, 'These came from Apple Health as runs, but their numbers can\u2019t be right, so they are left out of every chart, total, best effort and the timeline. If one really was a run, put it back.'),
      list(...odd.map(r => h('div', { class: 'row stack' },
        h('div', { class: 'title' }, `${fmtDate(r.date, { day: true, year: true })}: ${r.distance ? (r.distance / 1000).toFixed(1) + ' km in ' : ''}${fmtTime(r.duration)}`),
        h('div', { class: 'meta' }, r.doubt),
        h('div', { class: 'btn-row', style: { marginTop: '6px' } },
          h('button', { class: 'btn small secondary', type: 'button', onclick: () => { trustRun(r.id); s.refresh(); toast('Back in your runs'); } }, 'It was a run'),
          h('button', { class: 'btn small plain', type: 'button', onclick: () => { dropDoubtful(r.id); s.refresh(); toast('Deleted from Run Coach (Apple Health keeps its copy)'); } }, 'Delete'))))));
  }, { tall: true });
}

export function shoesSection(el, st) {
  const kmSince = s => st.runs.filter(r => r.date >= s.added && (!s.retired || r.date <= s.retired)).reduce((a, r) => a + (r.distance || 0), 0) / 1000 + (s.startKm || 0);
  const rows = st.shoes.filter(s => !s.retired).map(s => {
    const km = kmSince(s);
    return row({ title: s.name, meta: km > 600 ? 'Past 600 km: check the midsole. Replace if it feels flat or you get new aches.' : `Since ${fmtDate(s.added, { year: true })}`, val: `${Math.round(km)} km`, onclick: () => update(x => { const y = x.shoes.find(q => q.id === s.id); y.retired = ymd(); }) });
  });
  el.append(section('Shoes', list(...rows, row({ title: 'Add shoes', onclick: () => {
    const f = { name: '', km: 0, added: ymd() };
    sheet('Add shoes', s => h('div', {}, h('div', { class: 'list' },
      inputRow('Name', h('input', { type: 'text', placeholder: 'e.g. Pegasus 41', oninput: e => { f.name = e.target.value; } })),
      inputRow('Already run', h('input', { type: 'number', value: 0, oninput: e => { f.km = +e.target.value; } }), 'km before today'),
      inputRow('Started', h('input', { type: 'date', value: f.added, onchange: e => { f.added = e.target.value; } }))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => { if (!f.name.trim()) return; update(x => x.shoes.push({ id: uuid(), name: f.name.trim(), startKm: f.km, added: f.added, retired: null })); s.close(); } }, 'Add'))));
  } })), rows.length ? h('div', { class: 'foot' }, 'Tap a pair to retire it.') : null));
}

// ---------- Health ----------
function health(el, st) {
  const today = ymd();
  const any = ['rhr', 'hrv', 'vo2', 'sleep', 'weight'].some(k => metricSeries(k).length);
  if (!any) el.append(native
    ? emptyState({ title: 'No health data yet', text: 'Resting heart rate, HRV, VO₂max and sleep come from your Apple Watch. If they stay empty after a sync, allow them in the Settings app → Health → Data Access & Devices → Run Coach.', actions: [['Sync now', () => syncHealth()]] })
    : emptyState({ title: 'No health data yet', text: 'Resting heart rate, HRV, VO₂max and sleep come from your Apple Health export. Readiness on Today uses resting heart rate.', actions: [['Import from Apple Health', () => importSheet()]] }));
  const chart = (kind, title, unit, note, days = 120, dp = 0) => {
    const s = metricSeries(kind).filter(m => daysBetween(m.date, today) <= days).sort((a, b) => a.date.localeCompare(b.date));
    if (s.length < 3) return;
    const last = s[s.length - 1], recent = s.filter(m => daysBetween(m.date, last.date) < 28), avg = mean(recent.map(m => m.value));
    const fmtV = kind === 'sleep' ? hm : v => v.toFixed(dp) + ' ' + unit;
    let graph;
    if (kind === 'sleep') {
      // One bar per night, so each night is its own number; gaps are nights with no data.
      const nights = 30, byDate = new Map(s.map(m => [m.date, m.value]));
      const data = Array.from({ length: nights }, (_, i) => {
        const d = addDays(today, i - nights + 1), v = byDate.get(d);
        return { label: String(parseYmd(d).getDate()), value: v || 0, color: v != null && v < 7 ? 'var(--warn)' : null, title: `${fmtDate(d, { day: true })}: ${v != null ? hm(v) : 'no data'}` };
      });
      const avg30 = mean(data.filter(d => d.value).map(d => d.value));
      const tb = isOn('sleepband') ? { lo: 8, hi: 10, label: '8–10 h for teenagers' } : null;
      graph = expandable(title, o => barChart(data, { fmt: v => Math.round(v) + ' h', label: 'Hours asleep each night', labelEvery: o.width ? 3 : 5, ref: avg30 ? { value: avg30, label: 'average ' + hm(avg30) } : null, band: tb, ...o }),
        { note: `Each bar is one night. Orange: under 7 hours. Dashed line: your average over these nights.${tb ? ' Green band: the 8–10 hours advised at your age.' : ''}` });
    } else {
      // Each day's reading is the main line; the 7-day average (days, not readings, so
      // missing days don't stretch it) is the thin dashed one.
      const pts = s.map(m => ({ x: dateX(m.date), y: m.value }));
      const smooth = s.map((m, i) => ({ x: pts[i].x, y: mean(s.filter(q => q.date <= m.date && daysBetween(q.date, m.date) < 7).map(q => q.value)) }));
      const nb = isOn('band') && (kind === 'rhr' || kind === 'hrv') ? normalBand(metricSeries(kind)).filter(b => daysBetween(b.date, today) <= days).map(b => ({ x: dateX(b.date), lo: b.lo, hi: b.hi })) : [];
      graph = expandable(title, o => lineChart([
        ...(nb.length ? [{ points: [], band: nb, bandColor: 'var(--z1)', noTip: true }] : []),
        { points: pts, color: 'var(--navy)', dots: s.length <= 60, r: 2.5, width: 1.8, name: 'That day' },
        { points: smooth, color: 'var(--muted)', dash: '4 4', width: 1.5, name: '7-day average' }], { xFmt: fmtXd, tipX: fmtDay, yFmt: fmtV, label: title, ...o }),
        { note: `Solid line: each day. Dashed: the average of the 7 days up to it.${nb.length ? ' Shaded: your usual range over the 4 weeks before each day.' : ''}` });
    }
    const hl = isOn('headlines') ? (kind === 'sleep' ? sleepHeadline(s, today) : kind === 'rhr' || kind === 'hrv' ? trendHeadline(s, unit, today) : null) : null;
    if (calm(st) && (kind === 'sleep' || kind === 'hrv' || kind === 'rhr')) { el.append(isec(title, note, h('div', { class: 'card small muted' }, `Numbers hidden until ${fmtDate(st.prefs.calmUntil, { day: true })}. ${kind === 'sleep' ? 'Aim for a regular bedtime; one short night doesn\u2019t matter.' : 'Your body is doing its thing.'}`))); return; }
    el.append(isec(title, note, h('div', { class: 'card' },
      h('div', { class: 'big-num' }, h('b', {}, kind === 'sleep' ? hm(last.value) : last.value.toFixed(dp)), kind === 'sleep' ? '' : ` ${unit}`,
        h('span', { class: 'small muted' }, `  ${fmtDate(last.date)} · 4-week average ${kind === 'sleep' ? hm(avg) : avg.toFixed(dp)}`)),
      hl ? h('p', { class: 'chart-headline' }, hl) : null,
      graph)));
    if (kind === 'sleep') sleepCards(el, st);
  };
  const hm = v => { const m = Math.round(v * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
  chart('rhr', 'Resting heart rate', 'bpm', 'A rise of 5+ bpm over your normal for several days often means illness, poor sleep or too much load: readiness turns amber or red.');
  chart('hrv', 'Heart rate variability', 'ms', 'Compare with your own normal only: values vary a lot between people. A drop for several days points to stress or fatigue.');
  chart('vo2', 'Apple VO₂max (cardio fitness)', 'ml/kg/min', 'An estimate. Studies find Apple Watch reads about 6 lower than lab tests on average, with big individual errors. Watch the trend, not the number.', 730, 1);
  chart('sleep', 'Sleep', 'h', ['Hours asleep each night, dated by the morning you woke up. Naps are not counted.', 'Most adults need 7–9 hours; teenagers 8–10. Short sleep slows recovery more than most training mistakes.'], 60, 1);
  chart('weight', 'Weight', 'kg', null, 365, 1);

  const open = st.niggles.filter(n => !n.resolved);
  el.append(section('Niggles', list(
    ...open.map(n => row({ title: `${n.where} · pain ${n.pain}/10`, meta: `Since ${fmtDate(n.date, { year: true })} (${daysBetween(n.date, today)} days)${daysBetween(n.date, today) > 10 ? ' · lasting over 10 days: get it looked at' : ''}. Tap when it's gone.`, left: h('span', { class: 'badge ' + (n.pain >= 4 ? 'bad' : 'warn') }, '!'), onclick: () => { update(x => { x.niggles.find(q => q.id === n.id).resolved = ymd(); }); toast('Marked as better'); } })),
    !open.length ? row({ title: 'None open', meta: 'Report pain in one spot in the daily check-in.' }) : null)));
  const pat = isOn('bone') ? nigglePatterns(st) : [];
  if (pat.length) el.append(section('Patterns', list(...pat.map(p => row({ title: `${p.where[0].toUpperCase() + p.where.slice(1)}: ${p.n} times`, meta: `Last ${fmtDate(p.last, { year: true })}${p.note ? ' · ' + p.note : ''}. A place that keeps coming back is worth showing a physio.` })))));
  const z = h('div');
  zones(z, st);
  el.append(more(z));
}

// ---------- Predictions ----------
function predict(el, st) {
  const pr = projection(st, { weeks: 130 });
  if (!pr) {
    fitnessCharts(el, st);
    el.append(emptyState({ title: 'Predictions need one hard effort', text: 'A race or 5K time trial gives your fitness score, race times and the 2½-year projection.', actions: [['Log a race or time trial', () => logRunSheet({ kind: 'time trial' })], ['Enter a recent time', () => { location.hash = '#settings'; }, true]] }));
    return;
  }
  const b = pr.baseline;
  const now5 = predictTime(b.vdot, 5000);
  el.append(isec('If you raced today', ['Equivalent times from the Daniels–Gilbert formula, from your best recent hard effort.', 'Longer races assume you have done the training for them.'], h('div', { class: 'card' },
    h('div', { class: 'stats tight predict-grid' },
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'Fitness (VDOT)'), h('div', { class: 'v' }, b.vdot.toFixed(1)), h('div', { class: 'u' }, b.run ? `from ${fmtDate(b.date, { year: true })}${b.adjusted ? ', pacing-adjusted' : ''}` : 'from your profile')),
      ...[[5000, '5K'], [10000, '10K'], [21097.5, 'Half'], [42195, 'Marathon']].map(([d, l]) => h('div', { class: 'stat' }, h('div', { class: 'k' }, l), h('div', { class: 'v' }, fmtTime(predictTime(b.vdot, d))), h('div', { class: 'u' }, fmtPace(predictTime(b.vdot, d) / (d / 1000)))))),
    b.adjusted ? h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, `Pacing-adjusted (VDOT ${b.rawVdot.toFixed(1)} as run).`) : null)));

  // Projection curve
  const pts = pr.pts;
  const real = pts.map(p => ({ x: dateX(p.date), y: p.realistic.time / 60 }));
  const best = pts.map(p => ({ x: dateX(p.date), y: p.best.time / 60 }));
  const bandPts = pts.map(p => ({ x: dateX(p.date), lo: p.realistic.lo / 60, hi: p.realistic.hi / 60 }));
  const tests = pr.tests.map(t => ({ x: dateX(t.run.date), y: t.equiv / 60, label: `${fmtDate(t.run.date, { year: true })}: ${fmtTime(t.equiv)} (${t.status})` }));
  const ttPlanned = (st.plan?.weeks || []).flatMap(w => w.sessions).filter(s => s.type === 'tt' && s.date >= ymd());
  const atDate = date => pts.find(p => p.date >= date) || pts[pts.length - 1];
  const milestones = [];
  const whole = Math.floor((now5 - 1) / 60) * 60;
  for (const target of [whole, whole - 60, 22 * 60, 20 * 60, 18 * 60].sort((x, y) => y - x)) {
    if (target >= now5 || target < 15 * 60 || milestones.some(m => m.t === target)) continue;
    const r = pts.find(p => p.realistic.time <= target), bb = pts.find(p => p.best.time <= target);
    milestones.push({ t: target, r: r?.date, b: bb?.date });
  }
  el.append(isec('5K projection', [`Assumes ${pr.runsPerWeek} runs a week, mostly easy, with the plan's progression.${pr.adherence != null ? ` You've done ${Math.round(pr.adherence * 100)}% of planned runs in the last 6 weeks${pr.adherence < 0.7 ? ', so expect the slower end' : ''}.` : ''}`, 'Gains slow down as you get fitter, and people respond very differently to the same training, so your tests matter more than this line.', 'Hold the chart to read any date; tap it for full screen.'], h('div', { class: 'card' },
    expandable('5K projection', o => lineChart([
      { points: real, band: bandPts, color: 'var(--navy)', name: 'Realistic' },
      { points: best, color: 'var(--z4)', dash: '5 4', width: 1.6, name: 'Everything right' },
    ], { invert: true, xFmt: fmtX, tipX: fmtDay, yFmt: v => fmtTime(v * 60), yNice: [0.5, 1, 2, 5], markers: tests, label: '5K projection', ...o })),
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--navy)' } }), 'realistic'), h('span', {}, h('i', { style: { background: 'var(--z4)' } }), 'everything right'), h('span', {}, h('i', { style: { background: 'var(--z1)' } }), 'likely range'), tests.length ? h('span', {}, '○ your tests') : null),
    milestones.length ? list(...milestones.map(m => row({ title: `Sub-${fmtTime(m.t)}`, meta: m.b ? `${fmtMonth(m.b)} if everything goes right` : null, val: m.r ? fmtMonth(m.r) : 'later' }))) : null)));
  aerobic(el, st);
  fitnessCharts(el, st);

  const detail = h('div');
  if (pr.tests.length) detail.append(section('Your tests against the curve', list(...pr.tests.slice(-6).reverse().map(t => row({ title: `${fmtDate(t.run.date, { year: true })}: ${fmtTime(t.run.duration)} for ${fmtKm(t.run.distance, 2)}`, meta: `Worth ${fmtTime(t.equiv)} for 5K; curve expected ${fmtTime(t.expected)}.`, val: t.status, onclick: () => openRun(t.run.id) })))));
  if (ttPlanned.length) detail.append(section('Coming time trials: what to expect', list(...ttPlanned.map(s => { const p = atDate(s.date); return row({ title: fmtDate(s.date, { day: true, year: true }), meta: `Realistic ${fmtTime(p.realistic.lo)}–${fmtTime(p.realistic.hi)}. Under ${fmtTime(p.best.time)} means you are responding faster than average.` }); }))));

  raceSection(el, st, detail);
  potentialSection(detail, st);
  el.append(more(detail));
}
const fmtMonth = s => { const d = parseYmd(s); return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]} ${d.getFullYear()}`; };

function raceSection(el, st, detail = el) {
  const rg = raceGoals(st);
  if (!rg) return;
  const G = GOALS[st.goal.type];
  const pace = t => fmtPace(t / (rg.D / 1000));
  el.append(section(`${G.label} on ${fmtDate(st.goal.date, { day: true, year: true })}`, h('div', { class: 'card' },
    h('table', { class: 't' }, h('tbody', {},
      h('tr', {}, h('td', {}, h('b', {}, 'A goal'), h('div', { class: 'small muted' }, 'everything goes right')), h('td', { class: 'n' }, fmtTime(rg.A)), h('td', { class: 'n' }, pace(rg.A))),
      h('tr', {}, h('td', {}, h('b', {}, 'B goal'), h('div', { class: 'small muted' }, 'realistic')), h('td', { class: 'n' }, fmtTime(rg.B)), h('td', { class: 'n' }, pace(rg.B))),
      h('tr', {}, h('td', {}, h('b', {}, 'C goal'), h('div', { class: 'small muted' }, 'a bad day')), h('td', { class: 'n' }, fmtTime(rg.C)), h('td', { class: 'n' }, pace(rg.C))),
      st.goal.targetSec ? h('tr', {}, h('td', {}, h('b', {}, 'Your target')), h('td', { class: 'n' }, fmtTime(st.goal.targetSec)), h('td', { class: 'n' }, pace(st.goal.targetSec))) : null)),
    h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, `If you raced today: about ${fmtTime(rg.now)}. Start 5–10 s/km slower than goal pace.`))));
  if (rg.checkpoints.length) detail.append(section(`Checkpoints for ${fmtTime(rg.target)}`, list(...rg.checkpoints.map(c => row({ title: `5K time trial ${fmtDate(c.date, { day: true })}`, meta: `${fmtTime(c.faster)} or faster: ahead · ${fmtTime(c.slower)} or slower: aim lower`, val: fmtTime(c.fiveK) }))),
    h('div', { class: 'foot' }, 'The 5K you need at each test to stay on course for your target.')));
  detail.append(section('If your 5K by race day is…', list(...rg.table.map(t => row({ title: `5K ${fmtTime(t.fiveK)}`, val: `${G.label.split(' ')[0]} ${fmtTime(t.race)}` })))));
}

let potTarget = '20:00', potDate = null;
function potentialSection(el, st) {
  const card = h('div', { class: 'card' });
  const out = h('div');
  const draw = () => {
    out.replaceChildren();
    const t = parseTime(potTarget);
    if (!t) { out.append(h('p', { class: 'small' }, 'Enter a 5K time like 20:00.')); return; }
    const p = potential(st, t);
    if (!p) return;
    out.append(h('div', { class: 'big-num' }, h('b', {}, cap(p.odds))),
      h('ul', { class: 'facts' },
        h('li', {}, `Needs VDOT ${p.need.toFixed(1)}; you are at ${p.now.toFixed(1)} (${p.gap > 0 ? Math.round(p.gap * 100) + '% to go' : 'already there'}).`),
        p.realistic ? h('li', {}, `Realistic: around ${fmtMonth(p.realistic)}.`) : h('li', {}, 'Realistic: beyond 10 years on the model, so it would take more training than the plan assumes.'),
        p.best ? h('li', {}, `Everything right (5+ runs a week, no long breaks): around ${fmtMonth(p.best)}.`) : null,
        p.level ? h('li', {}, `Runners at this level typically do ${p.level.runs} runs and ${p.level.km} km a week, with ${p.level.long} long runs.`) : null));
    if (potDate) {
      const bd = byDate(st, t, potDate);
      if (bd) out.append(h('p', {}, h('b', {}, `By ${fmtDate(potDate, { year: true })}: `), `about ${bd.chance < 0.01 ? 'under 1' : Math.round(bd.chance * 100)} in 100. Everything right gets you to about ${fmtTime(bd.bestTime)}; realistic ${fmtTime(bd.realTime)}.`));
    }
    out.append(h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, 'Your ceiling depends on genetics, years of training and how you respond, none of which a watch can measure. Your time trials will tell you more than this check.'));
  };
  card.append(h('div', { class: 'list', style: { margin: '-4px -16px 10px', background: 'transparent' } },
    inputRow('5K target', h('input', { type: 'text', value: potTarget, oninput: e => { potTarget = e.target.value; draw(); } })),
    inputRow('By a date (optional)', h('input', { type: 'date', value: potDate || '', onchange: e => { potDate = e.target.value || null; draw(); } }))), out);
  draw();
  el.append(section('Could I run…?', card));
}
const cap = s => s[0].toUpperCase() + s.slice(1);

// ---------- Zones ----------
function zones(el, st) {
  const p = st.profile || {};
  const z = hrZones(p);
  if (z) {
    el.append(section('Your heart-rate zones', list(...z.map((x, i) => row({
      title: h('span', {}, h('span', { class: `zpill z${i + 1}`, style: { marginRight: '8px' } }, `Z${i + 1}`), ['Recovery', 'Easy', 'Steady', 'Threshold', 'Hard'][i]),
      val: `${x.lo}–${x.hi}` }))),
      h('div', { class: 'foot' }, p.zonesMode === 'manual' ? 'Set by hand.' : `From resting ${p.restHR || '?'} and maximum ${p.maxHR || '?'} bpm (heart-rate reserve).`)));
  } else el.append(section('Your zones', list(row({ title: 'Add your resting and maximum heart rate', meta: native ? 'They fill in from Apple Health after a sync with a few runs and resting heart rate. Or set them in Settings.' : 'Resting is in Apple Health; maximum is the highest you have seen in a hard effort.', onclick: () => { location.hash = '#settings'; } }))));

  const zc = zoneCheck(st);
  if (zc) {
    const kids = [];
    if (zc.needsFix) {
      kids.push(h('p', { style: { marginTop: 0 } }, h('span', { class: 'badge warn' }, '!'), ' ', h('b', {}, `Your max looks too low. Use ${zc.suggestedMax}.`)));
      if (zc.issues.length) kids.push(h('ul', { class: 'facts' }, ...zc.issues.map(i => h('li', {}, i))));
      if (zc.zonesNew) kids.push(h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', { class: 'n' }, 'Now'), h('th', { class: 'n' }, 'Fixed'))),
        h('tbody', {}, ...zc.zonesNew.map((x, i) => h('tr', {}, h('td', {}, `Zone ${i + 1}`), h('td', { class: 'n' }, zc.zonesNow ? `${zc.zonesNow[i].lo}–${zc.zonesNow[i].hi}` : '–'), h('td', { class: 'n' }, `${x.lo}–${x.hi}`))))));
      kids.push(h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onclick: () => { update(x => { x.profile.maxHR = zc.suggestedMax; x.profile.maxEstimated = false; x.profile.zonesMode = 'hrr'; }); toast(`Max set to ${zc.suggestedMax}`); } }, `Use ${zc.suggestedMax} as my max`)));
      kids.push(h('p', { class: 'small muted' }, 'On Apple Watch: Watch app on your iPhone → Workout → Heart Rate Zones → Manual, then enter these limits. The watch only lets you edit some zones; set the ones it shows.'));
    } else {
      kids.push(h('p', { style: { margin: 0 } }, h('span', { class: 'badge good' }, '✓'), ` Your max of ${zc.current} fits your data (highest seen ${zc.peak}).`));
    }
    el.append(section('Zone check', h('div', { class: 'card' }, ...kids)));
  }
  el.append(section('Still in zone 5 on easy runs?', h('div', { class: 'card' }, h('ul', { class: 'facts' },
    h('li', {}, 'Fix the max first (above). A max set from 220 − age is often 10+ bpm too low.'),
    h('li', {}, 'Then slow down until you can speak in full sentences. Walk the hills if you need to.'),
    h('li', {}, 'Wrist readings jump in the first minutes and in the cold; a chest strap is more reliable.'),
    h('li', {}, 'Easy pace speeds up over weeks as the base builds. That is the point of the easy runs.')),
    h('a', { href: '#learn/watch-zone-5', class: 'btn plain' }, 'Read: why the watch says zone 5'))));
}

// A month in running: a private recap, opened from This month or Today's card.
export function recapSheet(ym) {
  const r = monthRecap(get(), ym);
  if (!r) { toast('No runs that month'); return; }
  const hm = m => m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`;
  const lines = [
    r.plan ? `${r.plan.done} of ${r.plan.of} planned runs done` : null,
    r.favDay != null ? `Your day: ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][r.favDay]}` : null,
    r.vsLast ? `${r.vsLast.km >= 0 ? '+' : '\u2212'}${Math.abs(r.vsLast.km).toFixed(1)} km on the month before` : null,
    r.sleep ? `Sleep: ${Math.floor(r.sleep)} h ${Math.round(r.sleep % 1 * 60)} min a night on average` : null,
    r.rhr ? `Resting heart rate: ${Math.round(r.rhr)} bpm on average` : null,
  ].filter(Boolean);
  sheet(`${r.label} in running`, () => h('div', { class: 'recap' },
    h('div', { class: 'recap-hero' }, h('b', {}, r.km.toFixed(1)), h('span', {}, 'km'), h('div', {}, `${r.runs} runs \u00b7 ${hm(r.mins)}`)),
    h('div', { class: 'stats tight' },
      r.longest ? h('button', { class: 'stat', type: 'button', onclick: () => openRun(r.longest.id) }, h('div', { class: 'k' }, 'Longest'), h('div', { class: 'v' }, r.longest.distance ? fmtKm(r.longest.distance) : fmtTime(r.longest.duration)), h('div', { class: 'sub' }, fmtDate(r.longest.date))) : null,
      r.quick ? h('button', { class: 'stat', type: 'button', onclick: () => openRun(r.quick.id) }, h('div', { class: 'k' }, 'Quickest pace'), h('div', { class: 'v' }, fmtPace(r.quick.duration / (r.quick.distance / 1000), false)), h('div', { class: 'sub' }, `per km, ${fmtDate(r.quick.date)}`)) : null),
    lines.length ? h('ul', { class: 'recap-lines' }, ...lines.map(l => h('li', {}, l))) : null));
}

// Journey: the story of your running rather than the numbers. Timeline, last week's
// postcard, experiments, journeys and badges, the landscape, the street explorer, the season.
function journey(el, st) {
  const before = el.childElementCount;
  // Moved here from Today: last week's look back (with the postcard) and last month's recap.
  const news = journeyNews(st);
  // Seeing it here clears the dot on the Progress tab.
  if (news.any) setTimeout(() => update(x => { x.ui = { ...(x.ui || {}), ...(news.week ? { reviewDone: mondayOf(ymd()) } : {}), ...(news.month ? { recapDone: news.prevYm } : {}) }; }), 1500);
  const rv = weekReview(st, ymd(), { always: true });
  if (rv) el.append(section('', rv));
  if (st.runs.some(r => r.date.slice(0, 7) === news.prevYm)) el.append(section('', list(row({ left: tile('star', 'orange'), title: `Your ${parseYmd(news.prevYm + '-01').toLocaleDateString('en-GB', { month: 'long' })} in running`, meta: news.month ? 'New: last month in one page' : 'Last month in one page', onclick: () => { update(x => { x.ui = { ...(x.ui || {}), recapDone: news.prevYm }; }); recapSheet(news.prevYm); } }))));
  if (isOn('timeline')) el.append(section('', list(row({ left: tile('log', 'indigo'), title: 'Timeline', meta: 'Races, long runs, niggles, illness and plan changes on one line', onclick: () => timelineSheet(get()) }))));
  labSection(el, st);
  if (el.childElementCount === before) el.append(emptyState({ title: 'Your journey shows up here', text: 'The timeline, badges, landscape and street explorer fill in as you run. Some may be switched off under You \u2192 New features.' }));
}
