import { get, update } from '../store.js';
import { native, call } from '../native.js';
import { fold } from '../motion.js';
import { h, icon, row, section, list, toast, barChart, lineChart, confirmSheet, emptyState, tile, expandable, swipeable, sheet, chartFull } from '../ui.js';
import { GOALS, SESSION_INFO, phaseName, HARD_TYPES, allSessions } from '../plan.js';
import { paces, hrZones, PACE_NAMES, predictTime } from '../science.js';
import { history, monthName } from '../analysis.js';
import { illSheet, openSession, partText, typeName, isHard, markSession, loadPlanSheet, justTicked, watchTicks } from './common.js';
import { kindOf, sessionCard, scroller } from './widgets.js';
import { startOnboarding } from './onboarding.js';
import { rebuildSheet } from './today.js';
import { TT_CHOICES, scheduleTimeTrials } from '../timetrials.js';
import { ymd, fmtDate, fmtTime, fmtPace, fmtMins, fmtKm, DAY_NAMES, parseYmd, addDays, daysBetween } from '../util.js';

const open = new Set(); // expanded weeks, kept across re-renders
const openGroups = new Set(); // expanded phase groups

import { isOn } from '../features.js';
import { skipSheet, weekModesSheet, reviewSheet, changesSection } from './review.js';
import { seasonMap, racePackSheet } from './race.js';
import { forecast } from '../weather.js';
import { swapSessions } from './safety.js';

export function render(root) {
  const st = get();
  const today = ymd();
  root.append(h('div', { class: 'nav' }, h('div', {}, h('h1', {}, 'Plan'), st.plan ? h('div', { class: 'sub' }, planTitle(st)) : null),
    st.plan ? h('div', { class: 'nav-actions' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Plan options', onclick: () => optionsSheet(st) }, icon('more'))) : null));
  if (!st.plan) {
    root.append(emptyState({ title: 'No plan yet', text: 'Five questions about your running and your goal. Every run in the plan then says why it is that long.', actions: [['Make my plan', () => startOnboarding()], ['Load my own plan', loadPlanSheet]] }));
    return;
  }
  const P = st.plan;
  const auto = watchTicks(st);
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
      past.length ? h('div', { class: 'sum-done' }, h('b', {}, `${done}/${past.length}`), h('span', {}, 'runs done so far')) : null),
    h('div', { class: 'lanes', role: 'img', 'aria-label': `Week ${curN} of ${P.weeks.length}` }, ...P.weeks.map(w => h('i', { class: (w.n < curN ? 'past' : w.n === curN ? 'now' : '') + (w.recovery ? ' rec' : '') + (w.phase === 'taper' ? ' taper' : '') }))),
    h('div', { class: 'sum-facts' },
      h('span', {}, h('b', {}, fmtMins(B ? B.longStart : P.weeks[0].meta?.long || 0)), ' → ', h('b', {}, fmtMins(P.peakLong)), ' long run'),
      h('span', {}, h('b', {}, Math.round(P.easyShare * 100) + '%'), ' easy'))));

  const sm = seasonMap(st);
  if (sm) root.append(sm);
  const rainBox = h('div');
  root.append(rainBox);
  if (isOn('rain') && st.prefs?.weather) rainSwap(st, rainBox).catch(() => {});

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
      const state = s.done ? 'done' : s.partial ? 'partly done' : s.skipped === 'ill' ? 'ill' : s.skipped ? 'skipped' : s.date < today && !s.noRun ? 'missed' : '';
      const mk = s.done ? h('span', { class: 'tick on' + (s.id === justTicked ? ' just' : ''), 'aria-hidden': 'true' }, icon('check')) : h('span', { class: 'tick' + (state === 'missed' ? ' miss' : ''), 'aria-hidden': 'true' }, state === 'skipped' ? icon('minus') : state === 'missed' ? icon('x') : null);
      // While the Watch ticks runs off, the mark only shows the state (strength can still be ticked).
      const byHand = !auto || s.noRun;
      const toggle = byHand ? h('button', { class: 'tick-btn', type: 'button', 'aria-label': s.done ? `Untick ${s.title}` : `Tick off ${s.title}`, 'aria-pressed': String(!!s.done), onclick: e => {
        e.stopPropagation();
        markSession(s.id, s.done ? { done: false } : { done: true, skipped: false });
      } }, mk) : h('span', { class: 'tick-btn' }, mk);
      const r = row({ title: s.title, meta: `${DAY_NAMES[parseYmd(s.date).getDay()]} ${parseYmd(s.date).getDate()}${s.light ? ' · lighter' : ''}${state ? ' · ' + state : s.mins && !/\d\s*min/.test(s.title) && !s.noRun ? ' · ' + Math.round(s.mins) + ' min' : ''}`, left: toggle, right: isHard(s) ? h('span', { class: 'badge hard' }, 'Q') : null, onclick: () => openSession(s.id), cls: s.date === today ? 'is-today' : '' });
      body.append(s.noRun ? r : swipeable(r, {
        right: auto ? null : { label: s.done ? 'Not done' : 'Done', icon: s.done ? 'x' : 'check', color: s.done ? '#7b8494' : '#2c9a52', action: () => markSession(s.id, s.done ? { done: false } : { done: true, skipped: false }) },
        left: s.done ? null : { label: s.skipped ? 'Back in' : 'Skip', icon: s.skipped ? 'plus' : 'minus', color: s.skipped ? '#1d6fe0' : '#ef7d22', action: () => s.skipped ? markSession(s.id, { skipped: false }) : isOn('reasons') ? skipSheet(s.id) : markSession(s.id, { skipped: true, done: false }) },
      }));
    }
    const head = h('button', { class: 'week-head' + (w === cur ? ' current' : ''), type: 'button', 'aria-expanded': String(isOpen), onclick: () => {
      if (open.has(w.n)) open.delete(w.n); else open.add(w.n);
      head.setAttribute('aria-expanded', String(open.has(w.n)));
      fold(body, open.has(w.n));
    } },
      h('div', {}, h('b', {}, `Week ${w.n}`), h('span', { class: 'muted' }, ` · ${phaseName(w)}`),
        h('div', { class: 'small muted' }, `${fmtDate(w.monday)} · ${fmtMins(w.mins)}${w.hardMins ? `, ${Math.round(w.hardMins)} min hard` : ''}`),
        h('div', { class: 'wk-dots', 'aria-hidden': 'true' }, ...nRun.map(s => h('i', { class: 'k-' + kindOf(s) + (s.done ? ' done' : s.date < today && !s.skipped ? ' miss' : ''), style: { width: Math.max(6, Math.min(30, s.mins / 3)) + 'px' } })))),
      h('div', { class: 'wk-right' }, w.monday <= today ? h('span', { class: 'small' }, `${nDone}/${nRun.length}`) : null, icon('chev', 'chev')));
    return h('div', { class: 'week-block' + (w === cur ? ' is-current' : '') }, head, body);
  };
  // Coming up (moved here from Today): the next runs as cards you can swipe.
  const next = allSessions(P).filter(x => x.date > today && !x.noRun && !x.skipped).slice(0, 6);
  if (next.length) root.append(section('Coming up', scroller(next.map(x => sessionCard(x, { today, onclick: () => openSession(x.id) })), { label: 'Coming up, swipe for more', dots: false })));
  if (cur) { open.add(cur.n); root.append(section('This week', weekBlock(cur))); }

  // Paces in use, short.
  if (st.profile?.vdot) {
    const p = paces(st.profile.vdot), z = hrZones(st.profile);
    const easyHR = P.easyHR ? `${P.easyHR.lo}–${P.easyHR.hi} bpm` : z ? `${z[1].lo}–${z[1].hi} bpm` : null;
    const hasGoal = !!(st.goal?.targetSec && GOALS[st.goal.type]?.distance);
    root.append(section('Your paces', h('div', { class: 'pace-grid' + (hasGoal ? ' four' : '') },
      h('div', { class: 'pg easy' }, h('span', {}, 'Easy'), h('b', {}, `${fmtPace(p.E[1], false)}–${fmtPace(p.E[0], false)}`), easyHR ? h('small', {}, easyHR + ', heart rate wins') : null),
      ...['T', 'I', 'R'].map(k => h('div', { class: 'pg' }, h('span', {}, PACE_NAMES[k].replace(/ \(.*\)/, '')), h('b', {}, fmtPace(p[k], false)), h('small', {}, '/km'))),
      st.goal?.targetSec && GOALS[st.goal.type]?.distance ? h('div', { class: 'pg goal' }, h('span', {}, 'Race pace'), h('b', {}, fmtPace(st.goal.targetSec / (GOALS[st.goal.type].distance / 1000), false)), h('small', {}, '/km')) : null)));
  }

  // The other weeks, folded by phase: the phase you're heading into is open.
  const rest = P.weeks.filter(w => w !== cur);
  const groups = [];
  for (const w of rest) {
    const key = w.monday < today ? 'Done' : phaseName(w).replace(/,? *\(?recovery( week)?\)?$/i, '').trim();
    const g = groups[groups.length - 1];
    if (g && g.key === key) g.weeks.push(w); else groups.push({ key, weeks: [w] });
  }
  const firstAhead = groups.find(g => g.key !== 'Done');
  const wl = h('div', { class: 'section' }, h('h2', {}, 'All weeks'));
  for (const g of groups) {
    const a = g.weeks[0].n, b = g.weeks[g.weeks.length - 1].n;
    const mins = g.weeks.map(w => w.mins);
    const isOpen = openGroups.has(g.key + a) || (!openGroups.size && g === firstAhead);
    if (isOpen) openGroups.add(g.key + a);
    const body = h('div', { class: 'group-body', hidden: !isOpen }, ...g.weeks.map(weekBlock));
    const head = h('button', { class: 'group-head', type: 'button', 'aria-expanded': String(isOpen), onclick: () => {
      const k = g.key + a, on = !openGroups.has(k);
      if (on) openGroups.add(k); else openGroups.delete(k);
      head.setAttribute('aria-expanded', String(on)); fold(body, on);
    } },
      h('span', { class: 'gh-name' }, g.key === 'Done' ? 'Done' : g.key),
      h('span', { class: 'gh-meta' }, `${a === b ? 'Week ' + a : `Weeks ${a}–${b}`} · ${Math.min(...mins) === Math.max(...mins) ? fmtMins(mins[0]) : `${fmtMins(Math.min(...mins))}–${fmtMins(Math.max(...mins))}`} a week`),
      icon('chev', 'chev'));
    wl.append(head, body);
  }
  root.append(wl);
  const ch = changesSection(st);
  if (ch) root.append(ch);
}

function ttMeta(st) {
  const e = st.prefs?.ttEvery;
  return e == null ? 'Choose how often to test your 5K' : e ? `A 5K test every ${e} weeks` : 'Only the ones in your plan';
}

// How often to test; the app finds the best day for each.
export function ttSheet() {
  const st = get();
  sheet('Time trials', s => h('div', {},
    h('p', {}, 'A 5K time trial shows your progress and resets your paces. How often do you want one?'),
    list(...TT_CHOICES.map(([n, label]) => row({ title: label, right: (st.prefs?.ttEvery ?? null) === n ? icon('check') : null, onclick: () => {
      let placed = 0;
      update(x => { x.prefs = { ...(x.prefs || {}), ttEvery: n }; placed = scheduleTimeTrials(x.plan, n, ymd()); });
      s.close();
      toast(n ? `${placed} time trial${placed === 1 ? '' : 's'} added on the best days` : 'Only the tests in your plan');
    } }))),
    h('p', { class: 'small muted' }, 'Each one goes in a normal week, never a recovery week, the taper or the two weeks before a race. It takes the place of that week\u2019s hard session, or an easy run after a rest day. Tests you already have count.')));
}

// Everything else about the plan, one tap away.
function optionsSheet(st) {
  const P = st.plan;
  sheet('Plan', s => h('div', {},
    P.custom ? h('p', { class: 'small muted' }, `${P.custom.name}: your own plan, loaded ${fmtDate(P.custom.loadedAt, { day: true })}. The app follows it as written.`) : null,
    section('See', list(
      row({ left: tile('progress', 'blue'), title: 'Weekly running time', meta: 'Planned and done, every week', onclick: () => { s.close(); weeklyChart(st); } }),
      P.build ? row({ left: tile('book', 'indigo'), title: 'How your plan builds', meta: 'The long run, easy runs and the rules behind them', onclick: () => { s.close(); sheet('How your plan builds', () => buildCard(P), { tall: true }); } }) : null,
      row({ left: tile('copy', 'gray'), title: 'Print or save as PDF', meta: 'Your running history, then every week', onclick: () => { s.close(); printPlan(st); } }))),
    section('Change', list(
      P.custom ? row({ left: tile('import', 'teal'), title: 'Load an updated plan', meta: 'Runs since it starts are ticked off again.', onclick: () => { s.close(); loadPlanSheet(); } })
        : row({ left: tile('sync', 'blue'), title: 'Rebuild from this week', meta: 'After missed runs or illness. Past weeks stay.', onclick: () => { s.close(); rebuildSheet(); } }),
      row({ left: tile('heart', 'red'), title: 'Feeling ill', meta: 'Pause runs for a few days; your streak is kept', onclick: () => { s.close(); illSheet(); } }),
      isOn('busy') || isOn('modes') ? row({ left: tile('timer', 'orange'), title: 'Busy, travel or treadmill', meta: 'Shorter runs for exam weeks, any three runs when away', onclick: () => { s.close(); weekModesSheet(); } }) : null,
      isOn('race') && GOALS[st.goal?.type]?.race ? row({ left: tile('trophy', 'red'), title: 'Race pack', meta: 'Taper, checklist, pacing card, family card, debrief', onclick: () => { s.close(); racePackSheet(); } }) : null,
      isOn('loop') ? row({ left: tile('star', 'blue'), title: 'Week review', meta: 'Last week\u2019s goal, how it felt, this week\u2019s goal and changes', onclick: () => { s.close(); reviewSheet(); } }) : null,
      row({ left: tile('trophy', 'orange'), title: 'Time trials', meta: ttMeta(st), onclick: () => { s.close(); ttSheet(); } }),
      row({ left: tile('plus', 'green'), title: 'Make a new plan', meta: 'New goal, race or days. Your runs stay.', onclick: () => { s.close(); confirmSheet('Make a new plan?', 'The current plan and its ticks are replaced. Your logged runs stay.', 'Continue', () => startOnboarding({ planOnly: true })); } }),
      P.custom ? null : row({ left: tile('import', 'teal'), title: 'Load my own plan', meta: 'A plan file you already follow.', onclick: () => { s.close(); loadPlanSheet(); } })))));
}

function weeklyChart(st) {
  const P = st.plan, today = ymd();
  const data = P.weeks.map(w => {
    const doneMins = w.sessions.filter(s => s.done && !s.noRun).reduce((a, s) => {
      const r = s.runId ? st.runs.find(x => x.id === s.runId) : null;
      return a + (r ? r.duration / 60 : s.mins);
    }, 0);
    return { label: String(w.n), value: w.monday <= today ? doneMins : 0, value2: w.mins, color: w.recovery ? 'var(--tint)' : 'var(--navy)', title: `Week ${w.n} (${phaseName(w)}): ${Math.round(w.mins)} min planned${w.monday <= today ? `, ${Math.round(doneMins)} done` : ''}` };
  });
  chartFull('Weekly running time', o => barChart(data, { fmt: v => Math.round(v) + ' min', label: 'planned and done minutes per week', ...o }),
    { note: 'Wide bars are planned, narrow bars done. Lower weeks are recovery weeks.' });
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
  return h('div', {}, h('div', { class: 'card' },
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
  return G.race && st.goal.date ? `${G.label} · ${fmtDate(st.goal.date, { day: true, year: daysBetween(ymd(), st.goal.date) > 300 })}${st.goal.targetSec ? ' · aim ' + fmtTime(st.goal.targetSec) : ''}` : G.label;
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
  // The iPhone app has no window.print(): it shows the system print sheet instead.
  if (native) { call('print', { title: 'Training plan' }).catch(e => toast('Printing failed: ' + e.message)).finally(done); return; }
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 60000);
}

// Heavy rain forecast on a long or hard run day: offer the driest other run day that week.
async function rainSwap(st, box) {
  const data = await forecast(), today = ymd();
  const day = d => { const hrs = data.filter(x => x.t.slice(0, 10) === d && +x.t.slice(11, 13) >= 7 && +x.t.slice(11, 13) < 20); return hrs.length ? Math.max(...hrs.map(x => x.rain ?? 0)) : null; };
  const w = st.plan.weeks.find(w => w.monday <= today && addDays(w.monday, 6) >= today);
  if (!w) return;
  const left = w.sessions.filter(s => s.date >= today && !s.done && !s.skipped && !s.noRun);
  const key = left.filter(s => s.type === 'long' || s.type === 'long_rp' || HARD_TYPES.has(s.type)).find(s => (day(s.date) ?? 0) >= 70);
  if (!key || st.ui?.rainNo === key.id) return;
  const other = left.filter(s => s.id !== key.id && !HARD_TYPES.has(s.type) && s.type !== 'strength' && day(s.date) != null && day(s.date) <= 30).sort((a, b) => day(a.date) - day(b.date))[0];
  if (!other) return;
  box.replaceChildren(section('', list(row({ left: tile('rain', 'blue'), title: `Rain likely ${fmtDate(key.date, { day: true })} (${day(key.date)}%)`,
    meta: `Swap ${key.title.toLowerCase()} with ${fmtDate(other.date, { day: true })}\u2019s ${other.title.toLowerCase()} (${day(other.date)}% chance)?`,
    right: h('div', { class: 'prop-btns' }, h('button', { class: 'btn small', type: 'button', onclick: e => { e.stopPropagation(); swapSessions(key.id, other.id, 'to dodge the rain', 'Swapped to the drier day'); } }, 'Swap'),
      h('button', { class: 'btn plain small', type: 'button', onclick: e => { e.stopPropagation(); update(x => { x.ui = { ...(x.ui || {}), rainNo: key.id }; }); } }, 'Keep')) }))));
}
