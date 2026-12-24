import { get, update } from '../store.js';
import { h, icon, row, section, list, toast, barChart, lineChart, confirmSheet, emptyState, tile, expandable, swipeable } from '../ui.js';
import { GOALS, SESSION_INFO, phaseName } from '../plan.js';
import { paces, hrZones, PACE_NAMES, predictTime } from '../science.js';
import { history, monthName } from '../analysis.js';
import { openSession, partText, typeName, isHard, markSession, loadPlanSheet, justTicked } from './common.js';
import { kindOf } from './widgets.js';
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
    root.append(emptyState({ title: 'No plan yet', text: 'Five questions about your running and your goal. Every run in the plan then says why it is that long.', actions: [['Make my plan', () => startOnboarding()], ['Load my own plan', loadPlanSheet]] }));
    return;
  }
  const P = st.plan;
  const cur = P.weeks.find(w => w.monday <= today && addDays(w.monday, 6) >= today);
  const runs = P.weeks.flatMap(w => w.sessions).filter(s => !s.noRun);
  const past = runs.filter(s => s.date < today);
  const done = past.filter(s => s.done).length;

  // Summary: where you are in the plan, in one card.
  const curN = cur ? cur.n : (today < P.start ? 0 : P.weeks.length);
  const B = P.build;
  root.append(h('div', { class: 'summary' },
    h('div', { class: 'sum-top' },
      h('div', {}, h('div', { class: 'kicker' }, cur ? phaseName(cur) + ' phase' : today < P.start ? 'Starts ' + fmtDate(P.start, { day: true }) : 'Finished'),
        h('div', { class: 'bib' }, h('span', {}, String(Math.max(curN, 1))), h('small', {}, `/ ${P.weeks.length} weeks`))),
      past.length ? h('div', { class: 'sum-done' }, h('b', {}, `${done}/${past.length}`), h('span', {}, 'runs done')) : null),
    h('div', { class: 'lanes', role: 'img', 'aria-label': `Week ${curN} of ${P.weeks.length}` }, ...P.weeks.map(w => h('i', { class: (w.n < curN ? 'past' : w.n === curN ? 'now' : '') + (w.recovery ? ' rec' : '') + (w.phase === 'taper' ? ' taper' : '') }))),
    h('div', { class: 'sum-facts' },
      h('span', {}, h('b', {}, fmtMins(B ? B.longStart : P.weeks[0].meta?.long || 0)), ' → ', h('b', {}, fmtMins(P.peakLong)), ' long run'),
      h('span', {}, h('b', {}, Math.round(P.easyShare * 100) + '%'), ' easy'))));

  // This week, open, before anything else.
  if (P.warnings?.length) root.append(h('div', { class: 'warnbox', style: { marginTop: '16px' } }, h('ul', { style: { margin: 0, paddingLeft: '18px' } }, ...P.warnings.map(w => h('li', {}, w)))));

  // Weeks
  const weekBlock = w => {
    const isOpen = open.has(w.n);
    const ss = w.sessions;
    const nRun = ss.filter(s => !s.noRun);
    const nDone = nRun.filter(s => s.done).length;
    const body = h('div', { class: 'list', hidden: !isOpen });
    if (w.notes?.length) body.append(h('details', { class: 'week-notes' }, h('summary', {}, P.custom ? 'Notes for this week' : w.recovery ? 'Why this week is lighter' : 'Why this week looks like this'), h('ul', {}, ...w.notes.map(n => h('li', {}, n)))));
    for (const s of ss) {
      const state = s.done ? 'done' : s.skipped ? 'skipped' : s.date < today && !s.noRun ? 'missed' : '';
      const mk = s.done ? h('span', { class: 'tick on' + (s.id === justTicked ? ' just' : ''), 'aria-hidden': 'true' }, icon('check')) : h('span', { class: 'tick' + (state === 'missed' ? ' miss' : ''), 'aria-hidden': 'true' }, state === 'skipped' ? icon('minus') : state === 'missed' ? icon('x') : null);
      const toggle = h('button', { class: 'tick-btn', type: 'button', 'aria-label': s.done ? `Untick ${s.title}` : `Tick off ${s.title}`, 'aria-pressed': String(!!s.done), onclick: e => {
        e.stopPropagation();
        markSession(s.id, s.done ? { done: false } : { done: true, skipped: false });
      } }, mk);
      const r = row({ title: s.title, meta: `${DAY_NAMES[parseYmd(s.date).getDay()]} ${parseYmd(s.date).getDate()} · ${typeName(s)}${state ? ' · ' + state : ''}`, left: toggle, right: isHard(s) ? h('span', { class: 'badge hard' }, 'Q') : null, onclick: () => openSession(s.id), cls: s.date === today ? 'is-today' : '' });
      body.append(s.noRun ? r : swipeable(r, {
        right: { label: s.done ? 'Not done' : 'Done', icon: s.done ? 'x' : 'check', color: s.done ? '#7b8494' : '#2c9a52', action: () => markSession(s.id, s.done ? { done: false } : { done: true, skipped: false }) },
        left: s.done ? null : { label: s.skipped ? 'Back in' : 'Skip', icon: s.skipped ? 'plus' : 'minus', color: s.skipped ? '#1d6fe0' : '#ef7d22', action: () => markSession(s.id, s.skipped ? { skipped: false } : { skipped: true, done: false }) },
      }));
    }
    const head = h('button', { class: 'week-head' + (w === cur ? ' current' : ''), type: 'button', 'aria-expanded': String(isOpen), onclick: () => {
      if (open.has(w.n)) open.delete(w.n); else open.add(w.n);
      head.setAttribute('aria-expanded', String(open.has(w.n)));
      body.hidden = !open.has(w.n);
      if (!body.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) body.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
    } },
      h('div', {}, h('b', {}, `Week ${w.n}`), h('span', { class: 'muted' }, ` · ${phaseName(w)}`),
        h('div', { class: 'small muted' }, `${fmtDate(w.monday)} · ${fmtMins(w.mins)}${w.hardMins ? `, ${Math.round(w.hardMins)} min hard` : ''}`),
        h('div', { class: 'wk-dots', 'aria-hidden': 'true' }, ...nRun.map(s => h('i', { class: 'k-' + kindOf(s) + (s.done ? ' done' : s.date < today && !s.skipped ? ' miss' : ''), style: { width: Math.max(6, Math.min(30, s.mins / 3)) + 'px' } })))),
      h('div', { class: 'wk-right' }, w.monday <= today ? h('span', { class: 'small' }, `${nDone}/${nRun.length}`) : null, icon('chev', 'chev')));
    return h('div', { class: 'week-block' + (w === cur ? ' is-current' : '') }, head, body);
  };
  if (cur) { open.add(cur.n); root.append(section('This week', weekBlock(cur))); }
  if (P.custom) root.append(h('div', { class: 'infobox', style: { marginTop: '16px' } },
    h('p', { style: { margin: 0 } }, h('b', {}, P.custom.name), `. Your own plan, loaded ${fmtDate(P.custom.loadedAt, { day: true })}. The app follows it as written: runs tick off from Apple Health, each session goes to your Watch, and time trials update your paces. To change the plan, load an updated file.`)));
  else if (P.build) root.append(buildCard(P));
  else root.append(h('div', { class: 'infobox', style: { marginTop: '16px' } },
    h('p', { style: { margin: '0 0 8px' } }, 'This plan was made before the app explained how it builds. Rebuild it to see why every run is the length it is. Past weeks and ticks are kept.'),
    h('button', { class: 'btn', type: 'button', onclick: rebuildSheet }, 'Rebuild from this week')));


  const wl = h('div', { class: 'section' }, h('h2', {}, 'All weeks'));
  for (const w of P.weeks) if (w !== cur) wl.append(weekBlock(w));
  root.append(wl);

  // Load chart: planned minutes per week, done minutes in front.
  const data = P.weeks.map(w => {
    const doneMins = w.sessions.filter(s => s.done && !s.noRun).reduce((a, s) => {
      const r = s.runId ? st.runs.find(x => x.id === s.runId) : null;
      return a + (r ? r.duration / 60 : s.mins);
    }, 0);
    return { label: String(w.n), value: w.monday <= today ? doneMins : 0, value2: w.mins, color: w.recovery ? 'var(--tint)' : 'var(--navy)', title: `Week ${w.n} (${phaseName(w)}): ${Math.round(w.mins)} min planned${w.monday <= today ? `, ${Math.round(doneMins)} done` : ''}` };
  });
  root.append(section('Weekly running time', h('div', { class: 'card' }, expandable('Weekly running time', o => barChart(data, { fmt: v => Math.round(v) + ' min', label: 'planned and done minutes per week', ...o })),
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--z1)' } }), 'planned'), h('span', {}, h('i', { style: { background: 'var(--navy)' } }), 'done')),
    h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, P.custom ? 'Planned minutes from your plan, not counting strides. Lighter bars are recovery weeks.' : 'Every 4th week is lighter so your body absorbs the work. The last weeks taper: less running, same intensity.'))));

  // Paces in use
  if (st.profile?.vdot) {
    const p = paces(st.profile.vdot), z = hrZones(st.profile);
    root.append(section('Your paces', list(
      row({ title: 'Easy', meta: P.easyHR ? `or heart rate ${P.easyHR.lo}–${P.easyHR.hi}, never above ${P.easyHR.max} (your plan): heart rate wins` : z ? `or heart rate ${z[1].lo}–${z[1].hi} (zone 2): heart rate wins on hills and hot days` : 'conversational', val: `${fmtPace(p.E[1], false)}–${fmtPace(p.E[0])}` }),
      ...['T', 'I', 'R'].map(k => row({ title: PACE_NAMES[k], val: fmtPace(p[k]) })),
      st.goal?.targetSec && GOALS[st.goal.type]?.distance ? row({ title: 'Goal race pace', val: fmtPace(st.goal.targetSec / (GOALS[st.goal.type].distance / 1000)) }) : null),
      h('div', { class: 'foot' }, `From ${st.profile.vdotFrom || 'your best recent effort'} (VDOT ${st.profile.vdot.toFixed(1)}). Each time trial updates them.`)));
  }


  root.append(section('Change the plan', list(
    P.custom ? row({ left: tile('import', 'teal'), title: 'Load an updated plan', meta: 'A new version of your plan file. Runs since it starts are ticked off again.', onclick: loadPlanSheet })
      : row({ left: tile('sync', 'blue'), title: 'Rebuild from this week', meta: 'After missed runs, illness or a change in schedule. Past weeks are kept.', onclick: rebuildSheet }),
    row({ left: tile('plus', 'green'), title: 'Make a new plan', meta: 'New goal, race or days. Your runs and health data stay.', onclick: () => confirmSheet('Make a new plan?', 'The current plan and its ticks are replaced. Your logged runs stay.', 'Continue', () => startOnboarding({ planOnly: true })) }),
    P.custom ? null : row({ left: tile('import', 'teal'), title: 'Load my own plan', meta: 'A plan file you already follow. The app ticks it off and sends it to your Watch.', onclick: loadPlanSheet }),
    row({ left: tile('copy', 'gray'), title: 'Print or save as PDF', meta: 'Your running history on top, then every week.', onclick: () => printPlan(st) }))));
}

// "How your plan builds": the phases, the two ladders (long run, easy runs) and the rules.
function buildCard(P) {
  const B = P.build, total = P.weeks.length;
  const strip = h('div', { class: 'phase-strip', role: 'img', 'aria-label': B.phases.map(p => `${p.label} weeks ${p.from}–${p.to}`).join(', ') },
    ...B.phases.map(p => h('div', { class: 'ph ph-' + p.key, style: { flexGrow: p.to - p.from + 1 } },
      h('span', { class: 'ph-bar' }), h('span', { class: 'ph-lab' }, p.label), h('span', { class: 'ph-wk' }, p.from === p.to ? `wk ${p.from}` : `wk ${p.from}–${p.to}`))));
  const pts = k => P.weeks.filter(w => !w.meta?.rw && w.meta?.[k] != null).map(w => ({ x: w.n, y: w.meta[k], title: `Week ${w.n}: ${w.meta[k]} min` }));
  const chart = expandable('Long run and easy runs', o => lineChart([
    { points: pts('long'), color: 'var(--navy)', dots: true, name: 'Long run' },
    { points: pts('easy'), color: 'var(--z3)', dots: true, r: 2.5, name: 'Easy runs' },
  ], { ...o, tipX: v => 'Week ' + Math.round(v), xFmt: v => 'wk ' + Math.round(v), yFmt: v => Math.round(v) + '′', xTicks: Math.min(4, total - 1), label: 'long run and easy run minutes per week', yMin: 0, yMax: Math.ceil(Math.max(...P.weeks.map(w => w.meta?.long || 0), 30) / 30) * 30 }));
  const ladder = (title, from, to, meta) => row({ title, meta, val: from === to ? `${to} min` : `${from} → ${to} min` });
  const rules = [
    ['Long run', `Up about 10% a week at most. A run more than 10% longer than your longest in the last month is where injuries jump (Frandsen et al. 2025, 5,200 runners). It climbs evenly so it peaks in week ${B.peakWeek}, just before the taper.`],
    ['Easy runs', `Up 5 minutes after each recovery week, to at most ${B.easyCap} min for this goal. They wait a week if the step would make the week more than 20% bigger than your last full one: big weekly jumps (over about 30%) raise injury risk (Nielsen et al. 2014). Easy running is about 80% of the plan because that's where most aerobic fitness comes from.`],
    ['Recovery weeks', 'Every 4th week is about 20–25% lighter with no hard session. Fitness is built while you recover, so the next block can start higher.'],
    ['Hard sessions', 'None in the base phase, then one a week. Each one adds a minute or two of hard running over the last of its kind.'],
    ['Taper', 'The last weeks cut the running but keep some speed, so you arrive rested (Bosquet et al. 2007).'],
  ];
  return section('How your plan builds', h('div', { class: 'card' },
    strip, chart,
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--navy)' } }), 'long run'), h('span', {}, h('i', { style: { background: 'var(--z3)' } }), 'easy runs'), h('span', {}, 'every 4th week is lighter')),
    list(
      ladder('Long run', B.longStart, B.longPeak, `from your longest recent run · peak in week ${B.peakWeek}${B.peakTarget && B.longPeak < B.peakTarget ? ` (the race ideally wants about ${B.peakTarget})` : ''}`),
      B.easyStart != null ? ladder('Easy runs', B.easyStart, B.easyPeak, '+5 min after each recovery week') : null,
      row({ title: 'Running a week', meta: 'every 4th week is lighter', val: `${fmtMins(B.weekStart)} → ${fmtMins(B.weekPeak)}` })),
    h('details', { class: 'rules' }, h('summary', {}, 'Why it is built like this'),
      ...B.phases.map(p => h('p', {}, h('b', {}, `${p.label} (weeks ${p.from}–${p.to}). `), p.why.replace(/^[^:]+: /, ''))),
      ...rules.map(([t, d]) => h('p', {}, h('b', {}, t + '. '), d)),
      h('p', { class: 'small muted' }, 'Open any week below to see what changes in it, and any run to see why it is that long.'))));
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
    wrap.append(h('h3', {}, `Week ${w.n} · ${fmtDate(w.monday, { year: true })} · ${phaseName(w)} · ${fmtMins(w.mins)}`));
    if (w.notes?.length) wrap.append(h('ul', { class: 'print-notes' }, ...w.notes.map(n => h('li', {}, n))));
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
