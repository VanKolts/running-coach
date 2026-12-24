import { get } from '../store.js';
import { h, icon, row, section, list, seg, emptyState } from '../ui.js';
import { hrZones, zoneOf, vdotFromRace } from '../science.js';
import { history, monthName } from '../analysis.js';
import { openRun, logRunSheet, importSheet, routeSvg, syncHealth } from './common.js';
import { native } from '../native.js';
import { scroller, tile } from './widgets.js';
import { fmtDate, fmtTime, fmtPace, fmtKm, DAY_NAMES, parseYmd, ymd, daysBetween } from '../util.js';

let filter = 'all';
let shown = 60;

// The Runs section of Progress: every run, newest first, grouped by month.
export function render(root, params = []) {
  const st = get();
  if (params[0]) setTimeout(() => openRun(params[0]), 0);

  if (!st.runs.length) {
    root.append(native
      ? emptyState({ title: 'No runs yet', text: 'Runs you record with your Apple Watch appear here with splits, heart rate and route. Pull down to check for new ones.', actions: [['Sync with Apple Health', () => syncHealth()], ['Add a run by hand', () => logRunSheet()]] })
      : emptyState({ title: 'No runs yet', text: 'Import your Apple Watch history to see every run with splits, heart rate and route, or add one by hand.', actions: [['Import from Apple Health', () => importSheet()], ['Add a run by hand', () => logRunSheet()]] }));
    return;
  }

  // History summary: the "your running so far" block.
  const hi = history(st.runs);
  const lines = [];
  lines.push(`${hi.total} runs since ${monthName(hi.first)}`);
  if (hi.best.n >= 3) lines.push(`Most consistent: ${hi.best.n} runs in 6 weeks (${fmtDate(hi.best.from, { year: true })})`);
  const lastGap = hi.gaps[hi.gaps.length - 1];
  if (lastGap) lines.push(`Last break: ${Math.round(lastGap.days / 7)} weeks, ended ${fmtDate(lastGap.to, { year: true })}`);
  // Highlights: swipe through the numbers that matter most.
  const today = ymd();
    const yr = hi.years[hi.years.length - 1];
  // (This month lives on the Training section, so it isn't repeated here.)
  const tiles = [
    hi.pb5 ? tile({ k: 'Best 5K', v: fmtTime(hi.pb5.duration), sub: fmtDate(hi.pb5.date, { year: true }), onclick: () => openRun(hi.pb5.id), accent: true }) : null,
    hi.longest?.distance ? tile({ k: 'Longest run', v: hi.longest.distance / 1000, fmt: x => x.toFixed(1), unit: 'km', sub: fmtDate(hi.longest.date, { year: true }), onclick: () => openRun(hi.longest.id) }) : null,
    yr ? tile({ k: yr.year, v: yr.km, fmt: x => x.toFixed(0), unit: 'km', sub: `${yr.runs} runs · ${Math.round(yr.sec / 3600)} h` }) : null,
    ...hi.years.slice(-3, -1).reverse().map(y => tile({ k: y.year, v: y.km, fmt: x => x.toFixed(0), unit: 'km', sub: `${y.runs} runs` })),
  ].filter(Boolean);
  root.append(scroller(tiles, { label: 'Running highlights, swipe for more' }));
  root.append(h('ul', { class: 'facts log-facts' }, ...lines.map(l => h('li', {}, l))));

  // A light filter row (chips), so it doesn't compete with the section switch above it.
  const chips = h('div', { class: 'chips filter-chips', role: 'group', 'aria-label': 'Show' },
    ...[['all', 'All'], ['hard', 'Hard efforts'], ['hr', 'Heart rate']].map(([v, t]) => h('button', { class: 'chip', type: 'button', 'data-v': v, 'aria-pressed': String(filter === v), onclick: () => {
      filter = v; shown = 60; for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.v === v)); redraw(); } }, t)));
  root.append(chips);
  const holder = h('div');
  root.append(holder);
  const z = hrZones(st.profile);

  function redraw() {
    const runs = st.runs.filter(r => filter === 'all' || (filter === 'hard' ? (r.kind === 'race' || r.kind === 'time trial' || (r.rpe || 0) >= 8) : !!r.avgHR));
    holder.replaceChildren();
    let month = null, ls = null;
    for (const r of runs.slice(0, shown)) {
      const m = r.date.slice(0, 7);
      if (m !== month) {
        month = m; ls = list();
        const inM = runs.filter(x => x.date.slice(0, 7) === m);
        const km = inM.reduce((a, x) => a + (x.distance || 0), 0) / 1000;
        const head = h('div', { class: 'month-head' }, h('h2', {}, monthName(r.date)), h('span', {}, `${inM.length} run${inM.length === 1 ? '' : 's'}${km ? ` · ${km.toFixed(0)} km` : ''} · ${Math.round(inM.reduce((a, x) => a + x.duration, 0) / 3600 * 10) / 10} h`));
        holder.append(h('div', { class: 'section' }, head, ls));
      }
      const pace = r.distance ? r.duration / (r.distance / 1000) : null;
      const zn = r.avgHR && z ? zoneOf(r.avgHR, z) : null;
      const left = r.route?.length > 5 ? h('div', { class: 'route-thumb' }, routeSvg(r.route, { thumb: true })) : h('div', { class: 'date-chip' }, h('span', {}, DAY_NAMES[parseYmd(r.date).getDay()]), h('b', {}, parseYmd(r.date).getDate()));
      const meta = [r.route?.length > 5 ? `${DAY_NAMES[parseYmd(r.date).getDay()]} ${parseYmd(r.date).getDate()}` : null, fmtTime(r.duration), pace ? fmtPace(pace) : null, r.avgHR ? `${r.avgHR} bpm` : null, r.kind && r.kind !== 'run' ? r.kind : null].filter(Boolean).join(' · ');
      ls.append(row({ title: r.distance ? fmtKm(r.distance, 2) : fmtTime(r.duration), meta, left, right: zn ? h('span', { class: `zpill z${zn}`, title: `average heart rate in zone ${zn}` }, `Z${zn}`) : null, onclick: () => openRun(r.id) }));
    }
    if (runs.length > shown) holder.append(h('div', { class: 'btn-row', style: { justifyContent: 'center' } }, h('button', { class: 'btn secondary', type: 'button', onclick: () => { shown += 100; redraw(); } }, `Show more (${runs.length - shown})`)));
    if (!runs.length) holder.append(h('div', { class: 'empty' }, h('p', {}, filter === 'hard' ? 'No races, time trials or runs rated 8+/10 yet.' : (native ? 'No runs with heart rate yet. Wear your Watch on runs to get it.' : 'No runs with heart rate yet. Import from Apple Health to get it.')),
      h('button', { class: 'btn secondary', type: 'button', onclick: () => { filter = 'all'; chips.children[0].click(); } }, 'Show all runs')));
  }
  redraw();
}
