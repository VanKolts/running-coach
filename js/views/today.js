import { get, update } from '../store.js';
import { h, icon, row, section, list, sheet, toast, tile } from '../ui.js';
import { sessionsOn, weekOf, allSessions, GOALS, SESSION_INFO, rebuildFrom, phaseName } from '../plan.js';
import { readiness, hrZones } from '../science.js';
import { zoneCheck, easyTooHard, runCountAdvice, raceGoals, projection } from '../analysis.js';
import { openSession, partText, logRunSheet, checkinSheet, importSheet, typeName, isHard, downloadBackup, markSession, syncHealth, justTicked } from './common.js';
import { native, call } from '../native.js';
import { startOnboarding } from './onboarding.js';
import { QUICK } from '../ai.js';
import { scroller, sessionCard, trackRing, kindOf, stageBar } from './widgets.js';
import { ymd, fmtDate, addDays, daysBetween, DAY_NAMES, fmtTime, parseYmd } from '../util.js';

export function maybeOnboard() { if (!get().profile) startOnboarding(); }

export function render(root) {
  const st = get();
  const today = ymd();
  const d = parseYmd(today);
  root.append(h('div', { class: 'nav' },
    h('div', {}, h('h1', {}, 'Today'), h('div', { class: 'sub' }, `${DAY_NAMES[d.getDay()]} ${fmtDate(today, { year: true })}`)),
    h('div', { class: 'nav-actions' },
      h('a', { class: 'icon-btn', href: '#coach', 'aria-label': 'Coach' }, icon('coach')),
      h('a', { class: 'icon-btn', href: '#learn', 'aria-label': 'Learn' }, icon('book')),
      h('a', { class: 'icon-btn', href: '#settings', 'aria-label': 'Settings' }, icon('gear')))));

  if (!st.profile) {
    root.append(h('div', { class: 'hero' },
      h('div', { class: 'kicker' }, 'Run Coach'),
      h('h3', { class: 'display' }, 'Training plans built from your own runs'),
      h('div', { class: 'why' }, native
        ? 'Connect Apple Health and the plan is built from your own runs: mostly easy running, a long run that grows safely, and paces from your hardest recent effort. Every run in it says why it is that long.'
        : 'Five quick questions give you a plan: mostly easy running, a long run that grows safely, and paces from your own times. Every run in it says why it is that long.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => startOnboarding() }, native ? 'Get started' : 'Make my plan'),
        native ? null : h('button', { class: 'btn secondary', type: 'button', onclick: () => importSheet({ then: () => startOnboarding() }) }, 'Import Apple Watch runs first'))),
      ...(native ? [] : [h('p', { class: 'foot small muted', style: { textAlign: 'center' } }, 'Used it before? ', h('button', { class: 'btn plain', type: 'button', onclick: () => importSheet() }, 'Load a backup'))]));
    return;
  }

  // Readiness and check-in
  const rd = readiness(st, today);
  const checked = st.checkins.some(c => c.date === today);
  const lvl = { green: ['good', 'Ready to train'], amber: ['warn', 'Take care'], red: ['bad', 'Back off today'] }[rd.level];
  root.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '12px' } },
    h('span', { class: 'pill ' + lvl[0] }, h('span', { class: 'dot' }), lvl[1]),
    rd.reasons.length ? h('span', { class: 'small muted' }, rd.reasons.join(' · ')) : null,
    h('button', { class: 'pill-btn' + (checked ? ' done' : ''), type: 'button', onclick: checkinSheet, style: { marginLeft: 'auto' } }, icon(checked ? 'check' : 'bolt'), checked ? 'Edit check-in' : 'Daily check-in')));

  // Today's sessions
  const todays = sessionsOn(st.plan, today);
  if (!st.plan) {
    root.append(h('div', { class: 'hero rest' }, h('div', { class: 'kicker' }, 'No plan yet'), h('h3', {}, 'Make your plan'),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: startOnboarding }, 'Make a plan'))));
  } else if (!todays.length) {
    const next = allSessions(st.plan).find(s => s.date > today && !s.noRun);
    const before = st.plan.start > today;
    const wkNow = weekOf(st.plan, today);
    const runsWk = wkNow ? wkNow.sessions.filter(s => !s.noRun) : [];
    const doneWk = runsWk.filter(s => s.done).length;
    const inDays = next ? daysBetween(today, next.date) : null;
    root.append(h('div', { class: 'hero rest' },
      h('div', { class: 'kicker' }, before ? 'Your plan starts ' + fmtDate(st.plan.start, { day: true }) : 'Rest day'),
      next ? h('h3', {}, h('span', { class: 'display' }, next.title)) : h('h3', {}, 'Nothing else planned'),
      next ? h('div', { class: 'why' }, `${inDays === 1 ? 'Tomorrow' : fmtDate(next.date, { day: true })} · ${typeName(next)}` + (before ? '' : runsWk.length ? ` · ${doneWk} of ${runsWk.length} runs done this week` : '')) : null,
      h('div', { class: 'actions' },
        next ? h('button', { class: 'btn secondary', type: 'button', onclick: () => openSession(next.id) }, 'What it involves') : null,
        native ? null : h('button', { class: 'btn plain', type: 'button', onclick: () => logRunSheet({ date: today }) }, 'Log a run anyway'))));
  }
  for (const s of todays) {
    const info = SESSION_INFO[s.type] || {};
    const hero = h('div', { class: 'hero' + (s.done ? ' done' : ''), style: { marginBottom: '10px' } },
      h('div', { class: 'kicker' }, s.done ? 'Done' : s.skipped ? 'Skipped' : (isHard(s) ? 'Today · quality session' : 'Today')),
      h('h3', {}, s.title),
      s.noRun ? null : stageBar(s),
      s.noRun ? h('div', { class: 'why' }, s.parts[0]?.label) : h('ul', { class: 'parts' }, ...s.parts.map(p => { const [l, r] = partText(p, st); return h('li', {}, h('span', {}, l), h('span', {}, r)); })),
      info.feel && !s.noRun ? h('div', { class: 'why' }, info.feel) : null,
      (s.note || s.why) && !s.noRun && !s.done ? h('div', { class: 'why small-why' }, s.note || s.why) : null,
      rd.level !== 'green' && isHard(s) && !s.done ? h('div', { class: 'why' }, h('b', {}, 'Readiness is ' + rd.level + ': '), 'swap this for an easy run of the same length, or rest.') : null,
      // In the app the run comes in from the Watch and ticks itself off, so there is nothing to log.
      native && !s.done && !s.noRun ? h('div', { class: 'why small-why' }, st.sync?.watch === false ? 'Record it with the Workout app on your Watch; it ticks off here when it syncs.' : 'It is on your Watch: Workout app → scroll down to this session. It ticks off here when it syncs.') : null,
      h('div', { class: 'actions' },
        !native && !s.done && !s.noRun ? h('button', { class: 'btn', type: 'button', onclick: () => logRunSheet({ date: today, sessionId: s.id, kind: s.type === 'tt' ? 'time trial' : s.type === 'race' ? 'race' : 'run' }) }, 'Log run') : null,
        !s.done ? h('button', { class: 'btn secondary', type: 'button', onclick: () => markSession(s.id, { done: true, skipped: false }) }, icon('check'), 'Done') : null,
        h('button', { class: 'btn secondary', type: 'button', onclick: () => openSession(s.id) }, 'Details')));
    root.append(hero);
  }

  // This week
  const wk = weekOf(st.plan, today);
  if (wk) {
    const strip = h('div', { class: 'week' });
    for (let i = 0; i < 7; i++) {
      const date = addDays(wk.monday, i);
      const ss = wk.sessions.filter(s => s.date === date && !s.noRun);
      const s0 = ss[0];
      const mk = !s0 ? '' : s0.done ? icon('check') : s0.skipped ? icon('minus') : date < today ? icon('x') : isHard(s0) ? icon('dot') : icon('ring');
      strip.append(h('button', { class: 'day' + (date === today ? ' today' : '') + (s0 ? ' k-' + kindOf(s0) : '') + (s0?.done ? ' is-done' : ''), type: 'button', 'aria-label': `${fmtDate(date, { day: true })}: ${s0 ? s0.title + (s0.done ? ', done' : '') : 'rest'}`, onclick: () => s0 ? openSession(s0.id) : null },
        h('div', { class: 'dn' }, DAY_NAMES[parseYmd(date).getDay()].slice(0, 1)),
        h('div', { class: 'dd' }, parseYmd(date).getDate()),
        h('div', { class: 'mk' + (s0 && !s0.done && date < today && !s0.skipped ? ' miss' : '') + (s0 && s0.done && s0.id === justTicked ? ' just' : '') }, mk)));
    }
    const runs = wk.sessions.filter(s => !s.noRun);
    // Minutes done: the logged run's time where there is one, else the planned time.
    const doneMins = runs.filter(s => s.done).reduce((a, s) => { const r = s.runId && st.runs.find(x => x.id === s.runId); return a + (r ? r.duration / 60 : s.mins); }, 0);
    const longS = runs.find(s => s.type === 'long' || s.type === 'long_rp');
    const qual = runs.filter(s => isHard(s));
    const card = h('div', { class: 'week-card' },
      h('div', { class: 'wc-top' }, trackRing(doneMins, wk.mins, { complete: runs.length > 0 && runs.every(s => s.done) }),
        // Values first, labels second (Refactoring UI): "2 of 4 runs done", not "Runs: 2/4".
        h('div', { class: 'wc-facts' },
          h('div', {}, h('b', {}, `${runs.filter(s => s.done).length} of ${runs.length}`), h('span', {}, 'runs done')),
          longS ? h('div', {}, h('b', {}, `${longS.mins} min`), h('span', {}, 'long run, ' + DAY_NAMES[parseYmd(longS.date).getDay()])) : null,
          h('div', {}, h('b', {}, qual.length ? qual.map(s => typeName(s).replace(/ \(.*\)/, '')).join(', ') : 'All easy'), h('span', {}, qual.length ? (qual.length > 1 ? 'hard sessions' : 'hard session') : 'no hard session this week')))),
      strip,
      h('div', { class: 'legend wc-legend' }, h('span', {}, h('i', { class: 'lg-easy' }), 'easy'), h('span', {}, h('i', { class: 'lg-long' }), 'long'), h('span', {}, h('i', { class: 'lg-quality' }), 'quality'), h('span', {}, '✓ done'), h('span', {}, '✗ missed')));
    root.append(section(`Week ${wk.n} of ${st.plan.weeks.length} · ${phaseName(wk)}`, card));
  }

  // Things the data says
  const cards = [];
  const g = st.goal, G = g && GOALS[g.type];
  if (G?.race && g.date && g.date >= today) {
    const rg = raceGoals(st, today);
    cards.push(row({ left: tile('trophy', 'orange'), title: `${G.label} in ${daysBetween(today, g.date)} days`, meta: rg ? `Projected ${fmtTime(rg.B)} (range ${fmtTime(rg.A)}–${fmtTime(rg.C)})${g.targetSec ? `, target ${fmtTime(g.targetSec)}` : ''}` : fmtDate(g.date, { day: true, year: true }), onclick: () => { location.hash = '#progress/race'; } }));
  }
  const zc = zoneCheck(st);
  if (zc?.needsFix && zc.issues.length) cards.push(row({ left: tile('heart', 'red'), title: 'Your heart-rate zones look too low', meta: zc.issues[0] + ` Suggested max: ${zc.suggestedMax}.`, onclick: () => { location.hash = '#progress/health'; } }));
  const eh = easyTooHard(st, 28, today);
  if (eh && eh.over / eh.total >= 0.4 && eh.total >= 3) cards.push(row({ left: tile('heart', 'red'), title: 'Easy runs are too hard', meta: `${eh.over} of your last ${eh.total} easy runs averaged above zone 2 (${eh.cut} bpm). Slow down: easy runs build the base.` }));
  const rc = runCountAdvice(st, today);
  if (rc?.action === 'add') cards.push(row({ left: tile('plus', 'green'), title: 'Ready for one more run a week', meta: rc.why, onclick: () => addRunDaySheet() }));
  if (rc?.action === 'drop') cards.push(row({ left: tile('moon', 'indigo'), title: 'Ease off this week', meta: rc.why }));
  const pr = projection(st, { weeks: 26 });
  const lastTest = pr?.tests[pr.tests.length - 1];
  if (lastTest && daysBetween(lastTest.run.date, today) <= 21) cards.push(row({ left: tile('bolt', 'orange'), title: `Last test: ${lastTest.status}`, meta: `Worth a ${fmtTime(lastTest.equiv)} 5K; the projection expected ${fmtTime(lastTest.expected)}.`, onclick: () => { location.hash = '#progress/race'; } }));
  const missed = allSessions(st.plan).filter(s => !s.noRun && !s.done && !s.skipped && s.date < today && daysBetween(s.date, today) <= 14);
  if (missed.length >= 3 && !st.plan.custom) cards.push(row({ left: tile('x', 'gray'), title: `${missed.length} runs missed in 2 weeks`, meta: 'Rebuild the plan from this week so the long run restarts from what you have actually done.', onclick: () => rebuildSheet() }));
  if (st.runs.length && (!st.profile.lastBackup || daysBetween(st.profile.lastBackup, today) > (native ? 30 : 14)) && !(native && !st.profile.lastBackup && st.plan && daysBetween(st.plan.start, today) < 14)) cards.push(row({ left: tile('import', 'blue'), title: 'Back up your data', meta: native ? 'Your data lives only in this app on this iPhone. Save a copy to Files now and then.' : 'Everything lives in this browser only. Save a backup file now and then.', onclick: downloadBackup }));
  // iPhone app, once: runs tick themselves off in the background; offer a notification for it.
  if (native && st.sync?.health && st.plan && !st.ui?.notifyAsked) cards.unshift(row({ left: tile('check', 'green'), title: 'Tell me when a run is ticked off',
    meta: 'Watch runs tick off by themselves. Get a notification when one does.', onclick: async () => {
      const ok = await call('notify.authorize').catch(() => false);
      update(x => { x.ui = { ...(x.ui || {}), notifyAsked: true }; });
      toast(ok ? 'Notifications on' : 'Off for now. Turn them on in the iPhone Settings app, under Notifications.');
    } }));
  // At most three: the app should point things out, not pile them up.
  if (cards.length) root.append(section('From your data', list(...cards.slice(0, 3))));

  // Coming up
  const upcoming = allSessions(st.plan).filter(s => s.date > today && !s.noRun).slice(todays.length ? 0 : 1, (todays.length ? 0 : 1) + 6);
  if (upcoming.length) root.append(section('Coming up', scroller(upcoming.map(s => sessionCard(s, { today, onclick: () => openSession(s.id) })), { label: 'Next runs, swipe for more' })));

  // The coach lives here, next to the day it talks about, rather than in its own tab.
  const qi = [todays.some(x => !x.noRun) ? 1 : 0, todays.some(x => !x.noRun) ? 0 : 2, 6];
  root.append(section('Ask the coach', h('div', { class: 'coach-card' },
    h('div', { class: 'chips' }, ...qi.map(i => h('a', { class: 'chip', href: '#coach/q' + i }, QUICK[i].label))),
    h('a', { class: 'btn plain small', href: '#coach' }, st.chat.length ? 'Open the chat ›' : 'Ask something else ›'))));

  if (native) {
    const last = st.sync?.health;
    root.append(section('', h('div', { class: 'sync-line small muted' },
      last ? `Runs from Apple Health, last read ${daysBetween(last.slice(0, 10), today) === 0 ? 'today' : fmtDate(last.slice(0, 10), { day: true })} at ${new Date(last).toTimeString().slice(0, 5)}. Pull down to refresh.` : 'Runs come from Apple Health.',
      ' ', h('button', { class: 'btn plain', type: 'button', onclick: () => logRunSheet({ date: today }) }, 'Add one by hand'))));
  } else root.append(section('', h('div', { class: 'btn-row equal' },
    h('button', { class: 'btn secondary', type: 'button', onclick: () => logRunSheet({ date: today }) }, icon('plus'), 'Log a run'),
    h('button', { class: 'btn secondary', type: 'button', onclick: importSheet }, icon('import'), 'Import'))));
}

export function rebuildSheet() {
  sheet('Rebuild plan from this week', s => h('div', {},
    h('p', {}, 'The plan keeps your past weeks and ticks. From this Monday it is rebuilt from what your log says you can do now: your longest run in the last 30 days and your typical run length. The race date stays the same.'),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => {
      try { update(x => { x.plan = rebuildFrom(x.plan, x); }); s.close(); toast('Plan rebuilt from this week'); }
      catch (e) { toast(e.message); }
    } }, 'Rebuild'))));
}

export function addRunDaySheet() {
  const st = get();
  const days = st.plan.input.runDays;
  const free = [1, 2, 3, 4, 5, 6, 0].filter(d => !days.includes(d) && !(st.plan.input.strengthDays || []).includes(d));
  sheet('Add an easy run', s => h('div', {},
    h('p', {}, 'Extra runs are short and easy. Pick a day that is not next to your long run if you can.'),
    list(...free.map(d => row({ title: DAY_NAMES[d], onclick: () => {
      update(x => { x.plan.input.runDays = [...days, d]; x.profile.runCountChanged = ymd(); x.plan = rebuildFrom(x.plan, x); });
      s.close(); toast(`Added a run on ${DAY_NAMES[d]}s`);
    } })))));
}
