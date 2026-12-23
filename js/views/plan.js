import { get, update } from '../store.js';
import { h, icon, row, section, list, toast, barChart, confirmSheet } from '../ui.js';
import { GOALS, SESSION_INFO } from '../plan.js';
import { paces, hrZones, PACE_NAMES, predictTime } from '../science.js';
import { history, monthName } from '../analysis.js';
import { openSession, partText, typeName, isHard } from './common.js';
import { startOnboarding } from './onboarding.js';
import { rebuildSheet } from './today.js';
import { ymd, fmtDate, fmtTime, fmtPace, fmtMins, fmtKm, DAY_NAMES, parseYmd, addDays, daysBetween } from '../util.js';

const open = new Set(); // expanded weeks, kept across re-renders

export function render(root) {
  const st = get();
  const today = ymd();
  root.append(h('div', { class: 'nav' }, h('div', {}, h('h1', {}, 'Plan'), st.plan ? h('div', { class: 'sub' }, planTitle(st)) : null),
    st.plan ? h('div', { class: 'nav-actions' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Print or save as PDF', onclick: () => printPlan(st) }, icon('copy'))) : null));
  if (!st.plan) {
    root.append(h('div', { class: 'empty' }, h('p', {}, 'No plan yet.'), h('button', { class: 'btn', type: 'button', onclick: () => startOnboarding() }, 'Make a plan')));
    return;
  }
  const P = st.plan;
  const cur = P.weeks.find(w => w.monday <= today && addDays(w.monday, 6) >= today);
  if (cur && !open.size) open.add(cur.n);
  const runs = P.weeks.flatMap(w => w.sessions).filter(s => !s.noRun);
  const past = runs.filter(s => s.date < today);
  const done = past.filter(s => s.done).length;

  // Summary
  const stat = (k, v, u) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), u ? h('div', { class: 'u' }, u) : null);
  root.append(h('div', { class: 'stats' },
    stat('Weeks', P.weeks.length, `${fmtDate(P.start)} – ${fmtDate(P.end)}`),
    stat('Easy share', Math.round(P.easyShare * 100) + '%', 'of running time; aim ≥ 80%'),
    stat('Longest run', fmtMins(P.peakLong), 'at the peak'),
    stat('Done so far', past.length ? `${done}/${past.length}` : '–', past.length ? Math.round(100 * done / past.length) + '% of past runs' : 'nothing due yet')));

  // Load chart: planned minutes per week, done minutes in front.
  const data = P.weeks.map(w => {
    const doneMins = w.sessions.filter(s => s.done && !s.noRun).reduce((a, s) => {
      const r = s.runId ? st.runs.find(x => x.id === s.runId) : null;
      return a + (r ? r.duration / 60 : s.mins);
    }, 0);
    return { label: String(w.n), value: w.monday <= today ? doneMins : 0, value2: w.mins, color: w.recovery ? 'var(--tint)' : 'var(--navy)', title: `Week ${w.n} (${w.phase}${w.recovery ? ', recovery' : ''}): ${Math.round(w.mins)} min planned${w.monday <= today ? `, ${Math.round(doneMins)} done` : ''}` };
  });
  root.append(section('Weekly running time', h('div', { class: 'card' }, barChart(data, { fmt: v => Math.round(v) + ' min', label: 'planned and done minutes per week' }),
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--z1)' } }), 'planned'), h('span', {}, h('i', { style: { background: 'var(--navy)' } }), 'done')),
    h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, 'Every 4th week is lighter so your body absorbs the work. The last weeks taper: less running, same intensity.'))));

  if (P.warnings?.length) root.append(h('div', { class: 'warnbox', style: { marginTop: '14px' } }, h('ul', { style: { margin: 0, paddingLeft: '18px' } }, ...P.warnings.map(w => h('li', {}, w)))));

  // Paces in use
  if (st.profile?.vdot) {
    const p = paces(st.profile.vdot), z = hrZones(st.profile);
    root.append(section('Your paces', list(
      row({ title: 'Easy', meta: z ? `or heart rate ${z[1].lo}–${z[1].hi} (zone 2): heart rate wins on hills and hot days` : 'conversational', val: `${fmtPace(p.E[1], false)}–${fmtPace(p.E[0])}` }),
      ...['T', 'I', 'R'].map(k => row({ title: PACE_NAMES[k], val: fmtPace(p[k]) })),
      st.goal?.targetSec && GOALS[st.goal.type]?.distance ? row({ title: 'Goal race pace', val: fmtPace(st.goal.targetSec / (GOALS[st.goal.type].distance / 1000)) }) : null),
      h('div', { class: 'foot' }, `From ${st.profile.vdotFrom || 'your best recent effort'} (VDOT ${st.profile.vdot.toFixed(1)}). Each time trial updates them.`)));
  }

  // Weeks
  const wl = h('div', { class: 'section' }, h('h2', {}, 'Weeks'));
  for (const w of P.weeks) {
    const isOpen = open.has(w.n);
    const ss = w.sessions;
    const nRun = ss.filter(s => !s.noRun);
    const nDone = nRun.filter(s => s.done).length;
    const body = h('div', { class: 'list', hidden: !isOpen });
    for (const s of ss) {
      const state = s.done ? 'done' : s.skipped ? 'skipped' : s.date < today && !s.noRun ? 'missed' : '';
      const mk = s.done ? h('span', { class: 'tick on', 'aria-hidden': 'true' }, icon('check')) : h('span', { class: 'tick' + (state === 'missed' ? ' miss' : ''), 'aria-hidden': 'true' }, state === 'skipped' ? icon('minus') : state === 'missed' ? icon('x') : null);
      const toggle = h('button', { class: 'tick-btn', type: 'button', 'aria-label': s.done ? `Untick ${s.title}` : `Tick off ${s.title}`, 'aria-pressed': String(!!s.done), onclick: e => {
        e.stopPropagation();
        update(() => { s.done = !s.done; if (s.done) s.skipped = false; });
        if (s.done && !st.runs.some(r => r.date === s.date) && !s.noRun) toast('Ticked. Log the run too for the data.');
      } }, mk);
      body.append(row({ title: s.title, meta: `${DAY_NAMES[parseYmd(s.date).getDay()]} ${parseYmd(s.date).getDate()} · ${typeName(s)}${state ? ' · ' + state : ''}`, left: toggle, right: isHard(s) ? h('span', { class: 'badge hard' }, 'Q') : null, onclick: () => openSession(s.id), cls: s.date === today ? 'is-today' : '' }));
    }
    const head = h('button', { class: 'week-head' + (w === cur ? ' current' : ''), type: 'button', 'aria-expanded': String(isOpen), onclick: () => {
      if (open.has(w.n)) open.delete(w.n); else open.add(w.n);
      head.setAttribute('aria-expanded', String(open.has(w.n)));
      body.hidden = !open.has(w.n);
      if (!body.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) body.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
    } },
      h('div', {}, h('b', {}, `Week ${w.n}`), h('span', { class: 'muted' }, ` · ${w.phase}${w.recovery ? ', recovery' : ''}`),
        h('div', { class: 'small muted' }, `${fmtDate(w.monday)} · ${fmtMins(w.mins)}${w.hardMins ? `, ${Math.round(w.hardMins)} min hard` : ''}`)),
      h('div', { class: 'wk-right' }, w.monday <= today ? h('span', { class: 'small' }, `${nDone}/${nRun.length}`) : null, icon('chev', 'chev')));
    wl.append(h('div', { class: 'week-block' }, head, body));
  }
  root.append(wl);

  root.append(section('Change the plan', list(
    row({ title: 'Rebuild from this week', meta: 'After missed runs, illness or a change in schedule. Past weeks are kept.', onclick: rebuildSheet }),
    row({ title: 'Make a new plan', meta: 'New goal, race or days. Your runs and health data stay.', onclick: () => confirmSheet('Make a new plan?', 'The current plan and its ticks are replaced. Your logged runs stay.', 'Continue', () => startOnboarding({ planOnly: true })) }),
    row({ title: 'Print or save as PDF', meta: 'Your running history on top, then every week.', onclick: () => printPlan(st) }))));
}

function planTitle(st) {
  const G = GOALS[st.goal?.type];
  if (!G) return '';
  return G.race && st.goal.date ? `${G.label} · ${fmtDate(st.goal.date, { day: true, year: true })}${st.goal.targetSec ? ' · target ' + fmtTime(st.goal.targetSec) : ''}` : G.label;
}

// Print view: history first (what the runner has done), then the plan.
function printPlan(st) {
  const P = st.plan, hi = history(st.runs);
  const wrap = h('div', { class: 'print-only' });
  wrap.append(h('h1', {}, 'Training plan'), h('p', {}, planTitle(st)));
  if (hi) {
    wrap.append(h('h2', {}, 'Running so far'), h('ul', {},
      h('li', {}, `${hi.total} runs logged since ${monthName(hi.first)}.`),
      ...hi.years.map(y => h('li', {}, `${y.year}: ${y.runs} runs, ${y.km.toFixed(0)} km`)),
      hi.best.n > 1 ? h('li', {}, `Most consistent: ${hi.best.n} runs between ${fmtDate(hi.best.from, { year: true })} and ${fmtDate(hi.best.to, { year: true })}.`) : null,
      hi.pb5 ? h('li', {}, `Best 5K: ${fmtTime(hi.pb5.duration)} on ${fmtDate(hi.pb5.date, { year: true })}.`) : null,
      hi.gaps.length ? h('li', {}, `Longest break: ${Math.round(Math.max(...hi.gaps.map(g => g.days)) / 7)} weeks.`) : null));
  }
  if (st.profile?.vdot) {
    const p = paces(st.profile.vdot), z = hrZones(st.profile);
    wrap.append(h('p', {}, `Paces (VDOT ${st.profile.vdot.toFixed(1)}): easy ${fmtPace(p.E[1], false)}–${fmtPace(p.E[0])}, threshold ${fmtPace(p.T)}, interval ${fmtPace(p.I)}, reps ${fmtPace(p.R)}.` + (z ? ` Zones: ${z.map((x, i) => `Z${i + 1} ${x.lo}–${x.hi}`).join(', ')}.` : '')));
  }
  for (const w of P.weeks) {
    wrap.append(h('h3', {}, `Week ${w.n} · ${fmtDate(w.monday, { year: true })} · ${w.phase}${w.recovery ? ' (recovery)' : ''} · ${fmtMins(w.mins)}`));
    wrap.append(h('table', {}, h('tbody', {}, ...w.sessions.map(s => h('tr', {},
      h('td', {}, s.done ? '☑' : '☐'),
      h('td', {}, `${DAY_NAMES[parseYmd(s.date).getDay()]} ${parseYmd(s.date).getDate()}`),
      h('td', {}, h('b', {}, s.title), s.noRun ? '' : ': ' + s.parts.map(p => partText(p, st).filter(Boolean).join(' at ')).join('; ')))))));
  }
  document.body.append(wrap);
  const done = () => { wrap.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 60000);
}
