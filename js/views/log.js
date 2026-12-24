import { get } from '../store.js';
import { h, icon, row, section, list, seg, emptyState } from '../ui.js';
import { hrZones, zoneOf, vdotFromRace } from '../science.js';
import { history, monthName } from '../analysis.js';
import { openRun, logRunSheet, importSheet, routeSvg, syncHealth } from './common.js';
import { native } from '../native.js';
import { scroller, tile } from './widgets.js';
import { fmtDate, fmtTime, fmtPace, fmtKm, DAY_NAMES, parseYmd, ymd, daysBetween } from '../util.js';
import { allSessions, HARD_TYPES } from '../plan.js';

let filter = 'all';
let shown = 6;

// The Runs section of Progress: every run, newest first, grouped by month.
export function render(root, params = [], { compact = 6, aside = null } = {}) {
  const st = get();
  shown = compact;
  if (params[0]) setTimeout(() => openRun(params[0]), 0);

  if (!st.runs.length) {
    root.append(native
      ? emptyState({ title: 'No runs yet', text: 'Runs you record with your Apple Watch appear here with splits, heart rate and route. Pull down to check for new ones.', actions: [['Sync with Apple Health', () => syncHealth()], ['Add a run by hand', () => logRunSheet()]] })
      : emptyState({ title: 'No runs yet', text: 'Import your Apple Watch history to see every run with splits, heart rate and route, or add one by hand.', actions: [['Import from Apple Health', () => importSheet()], ['Add a run by hand', () => logRunSheet()]] }));
    return;
  }

  // Filters as chips: which runs to show. "Set aside" opens the doubtful workouts.
  const sess = new Map(allSessions(st.plan).map(x => [x.id, x]));
  const kindOfRun = r => sess.get(r.sessionId)?.type;
  const isRace = r => r.kind === 'race' || r.kind === 'time trial';
  const KEEP = {
    all: () => true,
    long: r => ['long', 'long_rp'].includes(kindOfRun(r)) || r.duration >= 70 * 60 || (r.distance || 0) >= 12000,
    hard: r => isRace(r) || (r.rpe || 0) >= 8 || HARD_TYPES.has(kindOfRun(r)),
    races: isRace,
  };
  if (!KEEP[filter]) filter = 'all';
  const chips = h('div', { class: 'chips filter-chips', role: 'group', 'aria-label': 'Show' },
    ...[['all', 'All'], ['long', 'Long'], ['hard', 'Hard'], ['races', 'Races & trials']].map(([v, t]) => h('button', { class: 'chip', type: 'button', 'data-v': v, 'aria-pressed': String(filter === v), onclick: () => {
      filter = v; shown = compact; for (const c of chips.querySelectorAll('[data-v]')) c.setAttribute('aria-pressed', String(c.dataset.v === v)); redraw(); } }, t)),
    aside?.count ? h('button', { class: 'chip', type: 'button', onclick: aside.open }, `Set aside (${aside.count})`) : null);
  root.append(chips);
  const holder = h('div');
  root.append(holder);
  const z = hrZones(st.profile);

  function redraw() {
    const runs = st.runs.filter(KEEP[filter]);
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
    if (runs.length > shown) holder.append(h('div', { class: 'btn-row', style: { justifyContent: 'center' } }, h('button', { class: 'btn secondary', type: 'button', onclick: () => { shown = shown < 60 ? 60 : shown + 100; redraw(); } }, shown < 60 ? `See all ${runs.length} runs` : `Show more (${runs.length - shown})`)));
    if (!runs.length) holder.append(h('div', { class: 'empty' }, h('p', {}, { long: 'No long runs yet: over 70 minutes, 12 km or a planned long run.', hard: 'No races, time trials, hard sessions or runs rated 8+/10 yet.', races: 'No races or time trials yet.' }[filter] || 'No runs.'),
      h('button', { class: 'btn secondary', type: 'button', onclick: () => chips.querySelector('[data-v="all"]').click() }, 'Show all runs')));
  }
  redraw();
}

// "Your running so far": best 5K, longest, years, and the history lines. Lives on Journey.
export function soFar(root, st = get()) {
  if (!st.runs.length) return;
  const hi = history(st.runs);
  const lines = [`${hi.total} runs since ${monthName(hi.first)}`];
  if (hi.best.n >= 3) lines.push(`Most consistent: ${hi.best.n} runs in 6 weeks (${fmtDate(hi.best.from, { year: true })})`);
  const lastGap = hi.gaps[hi.gaps.length - 1];
  if (lastGap) lines.push(`Last break: ${Math.round(lastGap.days / 7)} weeks, ended ${fmtDate(lastGap.to, { year: true })}`);
  const yr = hi.years[hi.years.length - 1];
  const tiles = [
    hi.pb5 ? tile({ k: 'Best 5K', v: fmtTime(hi.pb5.duration), sub: fmtDate(hi.pb5.date, { year: true }), onclick: () => openRun(hi.pb5.id), accent: true }) : null,
    hi.longest?.distance ? tile({ k: 'Longest run', v: hi.longest.distance / 1000, fmt: x => x.toFixed(1), unit: 'km', sub: fmtDate(hi.longest.date, { year: true }), onclick: () => openRun(hi.longest.id) }) : null,
    yr ? tile({ k: yr.year, v: yr.km, fmt: x => x.toFixed(0), unit: 'km', sub: `${yr.runs} runs · ${Math.round(yr.sec / 3600)} h` }) : null,
    ...hi.years.slice(-3, -1).reverse().map(y => tile({ k: y.year, v: y.km, fmt: x => x.toFixed(0), unit: 'km', sub: `${y.runs} runs` })),
  ].filter(Boolean);
  root.append(section('Your running so far', scroller(tiles, { label: 'Running highlights, swipe for more' }), h('ul', { class: 'facts log-facts' }, ...lines.map(l => h('li', {}, l)))));
}
