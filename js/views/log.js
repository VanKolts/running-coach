import { get } from '../store.js';
import { h, icon, row, section, list, seg } from '../ui.js';
import { hrZones, zoneOf, vdotFromRace } from '../science.js';
import { history, monthName } from '../analysis.js';
import { openRun, logRunSheet, importSheet, routeSvg } from './common.js';
import { scroller, tile } from './widgets.js';
import { fmtDate, fmtTime, fmtPace, fmtKm, DAY_NAMES, parseYmd, ymd, daysBetween } from '../util.js';

let filter = 'all';
let shown = 60;

export function render(root, params) {
  const st = get();
  if (params[0]) setTimeout(() => openRun(params[0]), 0);
  root.append(h('div', { class: 'nav' }, h('div', {}, h('h1', {}, 'Log'), h('div', { class: 'sub' }, `${st.runs.length} run${st.runs.length === 1 ? '' : 's'}`)),
    h('div', { class: 'nav-actions' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Import runs', onclick: importSheet }, icon('import')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Log a run', onclick: () => logRunSheet() }, icon('plus')))));

  if (!st.runs.length) {
    root.append(h('div', { class: 'empty' },
      h('p', {}, 'No runs yet. Import your Apple Watch history to see your whole running story: every run, splits, heart rate, consistency and gaps.'),
      h('div', { class: 'btn-row', style: { justifyContent: 'center' } },
        h('button', { class: 'btn', type: 'button', onclick: importSheet }, 'Import from Apple Health'),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => logRunSheet() }, 'Add a run by hand'))));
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
  const month = st.runs.filter(r => r.date.slice(0, 7) === today.slice(0, 7));
  const yr = hi.years[hi.years.length - 1];
  const tiles = [
    tile({ k: 'This month', v: month.reduce((a, r) => a + (r.distance || 0), 0) / 1000, fmt: x => x.toFixed(1), unit: 'km', sub: `${month.length} run${month.length === 1 ? '' : 's'}`, accent: true }),
    hi.pb5 ? tile({ k: 'Best 5K', v: fmtTime(hi.pb5.duration), sub: fmtDate(hi.pb5.date, { year: true }), onclick: () => openRun(hi.pb5.id) }) : null,
    hi.longest?.distance ? tile({ k: 'Longest run', v: hi.longest.distance / 1000, fmt: x => x.toFixed(1), unit: 'km', sub: fmtDate(hi.longest.date, { year: true }), onclick: () => openRun(hi.longest.id) }) : null,
    yr ? tile({ k: yr.year, v: yr.km, fmt: x => x.toFixed(0), unit: 'km', sub: `${yr.runs} runs · ${Math.round(yr.sec / 3600)} h` }) : null,
    ...hi.years.slice(-3, -1).reverse().map(y => tile({ k: y.year, v: y.km, fmt: x => x.toFixed(0), unit: 'km', sub: `${y.runs} runs` })),
  ].filter(Boolean);
  root.append(scroller(tiles, { label: 'Running highlights, swipe for more' }));
  root.append(h('ul', { class: 'facts log-facts' }, ...lines.map(l => h('li', {}, l))));

  root.append(h('div', { style: { marginTop: '16px' } }, seg([['all', 'All'], ['hard', 'Hard efforts'], ['hr', 'With heart rate']], filter, v => { filter = v; shown = 60; redraw(); }, 'filter runs')));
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
    if (!runs.length) holder.append(h('p', { class: 'empty' }, 'No runs match.'));
  }
  redraw();
}
