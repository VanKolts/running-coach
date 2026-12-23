import { get } from '../store.js';
import { h, icon, row, section, list, seg } from '../ui.js';
import { hrZones, zoneOf, vdotFromRace } from '../science.js';
import { history, monthName } from '../analysis.js';
import { openRun, logRunSheet, importSheet } from './common.js';
import { fmtDate, fmtTime, fmtPace, fmtKm, DAY_NAMES, parseYmd } from '../util.js';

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
  root.append(h('div', { class: 'card' },
    h('div', { class: 'stats tight' },
      ...hi.years.slice(-3).map(y => h('div', { class: 'stat' }, h('div', { class: 'k' }, y.year), h('div', { class: 'v' }, String(y.runs)), h('div', { class: 'u' }, `runs · ${y.km.toFixed(0)} km`)))),
    h('ul', { class: 'facts' }, ...lines.map(l => h('li', {}, l)),
      hi.pb5 ? h('li', {}, `Best 5K: ${fmtTime(hi.pb5.duration)} (${fmtDate(hi.pb5.date, { year: true })})`) : null,
      hi.longest?.distance ? h('li', {}, `Longest: ${fmtKm(hi.longest.distance)} (${fmtDate(hi.longest.date, { year: true })})`) : null)));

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
      if (m !== month) { month = m; ls = list(); holder.append(section(monthName(r.date), ls)); }
      const pace = r.distance ? r.duration / (r.distance / 1000) : null;
      const zn = r.avgHR && z ? zoneOf(r.avgHR, z) : null;
      const left = h('div', { class: 'date-chip' }, h('span', {}, DAY_NAMES[parseYmd(r.date).getDay()]), h('b', {}, parseYmd(r.date).getDate()));
      const meta = [fmtTime(r.duration), pace ? fmtPace(pace) : null, r.avgHR ? `${r.avgHR} bpm` : null, r.kind && r.kind !== 'run' ? r.kind : null].filter(Boolean).join(' · ');
      ls.append(row({ title: r.distance ? fmtKm(r.distance, 2) : fmtTime(r.duration), meta, left, right: zn ? h('span', { class: `zpill z${zn}`, title: `average heart rate in zone ${zn}` }, `Z${zn}`) : null, onclick: () => openRun(r.id) }));
    }
    if (runs.length > shown) holder.append(h('div', { class: 'btn-row', style: { justifyContent: 'center' } }, h('button', { class: 'btn secondary', type: 'button', onclick: () => { shown += 100; redraw(); } }, `Show more (${runs.length - shown})`)));
    if (!runs.length) holder.append(h('p', { class: 'empty' }, 'No runs match.'));
  }
  redraw();
}
