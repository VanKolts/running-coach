import { scheduleTimeTrials, TT_CHOICES } from '../timetrials.js';
import { get, update } from '../store.js';
import { h, icon, row, section, list, sheet, toast, tile } from '../ui.js';
import { sessionsOn, weekOf, allSessions, GOALS, SESSION_INFO, rebuildFrom, phaseName, counts, plannedMins } from '../plan.js';
import { readiness, hrZones, paces } from '../science.js';
import { zoneCheck, easyTooHard, runCountAdvice, weekStreak, highlights } from '../analysis.js';
import { weeklyEffort } from '../effort.js';
import { strengthDone, illSheet, openSession, openRun, partText, logRunSheet, checkinSheet, importSheet, isHard, downloadBackup, markSession, justTicked, watchTicks, syncHealth } from './common.js';
import { native, call, haptic } from '../native.js';
import { startOnboarding } from './onboarding.js';
import { weekSheet } from './plan.js';
import { kindOf, stageBar } from './widgets.js';
import { rateRow, rateSheet, unrated } from './effort.js';
import { startWorkout } from './workout.js';
import { warmupSheet } from './warmup.js';
import { forecast, runWindow, advice, sunTimes, airQuality, aqiWord } from '../weather.js';
import { heatAdjust, checkupDue } from '../guards.js';
import { ymd, fmtDate, addDays, daysBetween, DAY_NAMES, fmtTime, parseYmd, mondayOf, MONTHS, fmtPace } from '../util.js';
import { recapSheet } from './progress.js';
import { reminderSheet } from './reminders.js';
import { remindPrefs, reminderTime } from '../reminders.js';
import { safetyCards, splitLine, calm, wordsOnly, energySheet } from './safety.js';
import { isOn } from '../features.js';
import { reviewSheet, backupRow, crossSheet, feedbackLine, skipSheet } from './review.js';
import { cueFor } from './runextras.js';
import { racePackSheet } from './race.js';
import { postcardSection, onThisDay, todaysArm } from './lab.js';
import { toneLine, whyBtn, sharePlan } from './extras.js';
import { routeForSheet, safeHomeSheet, safeHomeCard, promiseCard } from './ideas.js';
import { lighterSheet, lightWord } from './lighter.js';
import { readinessSplit } from '../guards.js';
import { runChoices, easedText } from './comeback.js';
import { painSheet, nigglePage } from './pain.js';
import { likelyInjuries, painAdvice } from '../pain.js';
import { roll, fold, flipNumber } from '../motion.js';
import { reviewCard, toReview } from './postrun.js';
// Each run's numbers roll in once, the first time they show, not on every redraw.
const rolled = new Set();

export function maybeOnboard() { if (!get().profile) startOnboarding(); }

// Today answers one question: what do I do now? The session is the biggest thing on the
// screen; the week and one thing that needs you come next; everything else lives on
// the other tabs or behind a tap.
export function render(root) {
  const st = get();
  const today = ymd();
  const d = parseYmd(today);
  const g = st.goal, G = g && GOALS[g.type];
  const left = G?.race && g.date && g.date >= today ? daysBetween(today, g.date) : null;
  const countdown = left != null ? [` · ${G.label.replace(/^Solo /, '').replace(/ marathon$/i, '')} in `, flipNumber(left, 'rc-countdown'), ' days'] : [];
  root.append(h('div', { class: 'nav' },
    h('div', {}, h('h1', { class: 'stretch' }, 'Today'), h('div', { class: 'sub' }, `${DAY_NAMES[d.getDay()]} ${fmtDate(today)}`, ...countdown)),
    st.profile ? h('div', { class: 'nav-actions' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Add: a run, an import or another sport', onclick: () => addSheet(st, today) }, icon('plus'))) : null));

  // Just ran: the post-run review comes first.
  const prc = st.profile ? reviewCard(st) : null;
  if (prc) root.append(prc);

  if (!st.profile) {
    root.append(h('div', { class: 'hero' },
      h('div', { class: 'kicker' }, 'Run Coach'),
      h('h3', { class: 'display' }, 'Training plans built from your own runs'),
      h('div', { class: 'why' }, native
        ? 'Connect Apple Health and your plan is built from your own runs.'
        : 'Five quick questions give you a plan built around your own times.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => startOnboarding() }, native ? 'Get started' : 'Make my plan'),
        native ? null : h('button', { class: 'btn secondary', type: 'button', onclick: () => importSheet({ then: () => startOnboarding() }) }, 'Import Apple Watch runs first'))),
      ...(native ? [] : [h('p', { class: 'foot small muted', style: { textAlign: 'center' } }, 'Used it before? ', h('button', { class: 'btn plain', type: 'button', onclick: () => importSheet() }, 'Load a backup'))]));
    return;
  }

  const rd = readiness(st, today);
  const todays = sessionsOn(st.plan, today);
  const runsToday = todays.filter(s => !s.noRun);

  // 1. The session (or the rest day), with readiness folded in.
  if (!st.plan) {
    root.append(h('div', { class: 'hero rest' }, h('div', { class: 'kicker' }, 'No plan yet'), h('h3', {}, 'Make your plan'),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', onclick: startOnboarding }, 'Make a plan'))));
  } else if (!todays.length) {
    root.append(restHero(st, today, rd));
  }
  for (const s of todays) root.append(sessionHero(st, s, today, rd));

  // Last week's look back and the month recap now live in Progress → Journey.

  // The last two weeks before the race, and a few days after: the race pack.
  const rd2 = g?.date && G?.race ? daysBetween(today, g.date) : null;
  if (isOn('race') && rd2 != null && rd2 <= 14 && rd2 >= -3) root.append(section('', list(row({ left: tile('trophy', 'red'), title: rd2 > 0 ? `Race in ${rd2} day${rd2 === 1 ? '' : 's'}: your race pack` : rd2 === 0 ? 'Race day: your pacing card' : 'How did the race go?', meta: rd2 >= 0 ? 'Taper, checklist, pacing and a card for family' : 'A short debrief, and what next', onclick: racePackSheet }))));

  // Safety first: bone pain always, then at most two other cards.
  const all = safetyCards(st, today, { all: true });
  const tips = all.filter(c => c.tip).map(c => c.tip), cards = all.filter(c => !c.tip);
  const shown = [...cards.filter(c => c.must), ...cards.filter(c => !c.must).slice(0, 1)];
  const extra = cards.filter(c => !shown.includes(c));
  for (const c of shown) root.append(section('', c.el));
  const home = safeHomeCard(st);
  if (home) root.append(section('', home));
  if (+today.slice(8) <= 7 && !(st.promises || []).some(p => p.ym === today.slice(0, 7))) { const pc = promiseCard(st, today); if (pc) root.append(section('', pc)); }
  if (extra.length) {
    const more = h('div', { class: 'more-cards', hidden: true }, ...extra.map(c => section('', c.el)));
    const btn = h('button', { class: 'more-cards-btn', type: 'button', 'aria-expanded': 'false', onclick: () => {
      const on = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(on)); btn.firstChild.textContent = on ? 'Show less' : `${extra.length} more for today`; fold(more, on);
    } }, h('span', {}, `${extra.length} more for today`), icon('chev', 'chev'));
    root.append(btn, more);
  }

  // 2. The next three days.
  const cu = comingUp(st, today);
  if (cu) root.append(cu);

  // 3. The week, with the streak beside its title.
  const wk = weekOf(st.plan, today);
  if (wk) root.append(h('div', { class: 'section' },
    h('div', { class: 'sec-head' }, h('h2', {}, `Week ${wk.n} of ${st.plan.weeks.length} · ${phaseName(wk)}${wk.busy ? ' · busy week' : wk.travel ? ' · travel week' : ''}`), streakBadge(weekStreak(st, today))),
    weekCard(st, wk, today)));

  // 4. One thing that needs you, at most: a question is answered in its card.
  const need = needsYou(st, today);
  if (need) root.append(section('', need.classList.contains('ask-card') ? need : list(need)));

  // 5. Tips, last and small.
  if (tips.length) root.append(goodToKnow(tips));

  showNewRun(st);
  showCheckup(st, today);
  fillWear(root);

  // Coming up lives in Plan; adding a run is the + at the top; the Health sync time is in You.
}

/** The + at the top of Today: everything you can add. */
export function addSheet(st, today) {
  sheet('Add', s => list(
    native ? row({ left: tile('sync', 'blue'), title: 'Read Apple Health now', meta: st.sync?.health ? `Last read ${fmtDate(st.sync.health.slice(0, 10), { day: true })} at ${new Date(st.sync.health).toTimeString().slice(0, 5)}` : 'Runs, heart rate and sleep', onclick: () => { s.close(); syncHealth(); } }) : null,
    row({ left: tile('run', 'green'), title: native ? 'Add a run by hand' : 'Log a run', meta: native ? 'A run without the Watch, like a treadmill' : 'Distance, time and how it felt', onclick: () => { s.close(); logRunSheet({ date: today }); } }),
    native ? null : row({ left: tile('import', 'teal'), title: 'Import', meta: 'Apple Health export, GPX files or a backup', onclick: () => { s.close(); importSheet(); } }),
    isOn('cross') ? row({ left: tile('bolt', 'orange'), title: 'Other sport', meta: 'PE, football, cycling: it counts for your effort', onclick: () => { s.close(); crossSheet(); } }) : null));
}

// Readiness as one line of advice on the session itself.
const ADVICE = { green: ['good', 'Go as planned'], amber: ['warn', 'Keep it easy today'], red: ['bad', 'Rest, or go very easy'] };
function readyLine(st, rd, today, { hard } = {}) {
  let [tone, text] = rd.level === 'amber' && !hard ? ['warn', 'Go as planned, gently'] : ADVICE[rd.level];
  // Two questions, not one: amber means "easy is fine", not "rest".
  if (isOn('split') && hard && rd.level === 'amber') text = 'Run easy: not a day to go hard';
  const sp = isOn('split') ? readinessSplit(st, rd, today) : null;
  const why = rd.reasons.length ? (calm(st, today) ? wordsOnly(rd.reasons[0]) : rd.reasons[0]) : (rd.level === 'green' && readyFacts(st, today)) || (sp?.calibrating != null ? `Calibrating: ${sp.calibrating} of 14 nights` : null);
  const checked = st.checkins.some(c => c.date === today);
  return h('button', { class: 'ready ' + tone, type: 'button', onclick: () => readinessSheet(st, rd, today) },
    h('span', { class: 'dot' }), h('span', { class: 'rl-text' }, text, why ? h('small', {}, why) : toneLine(rd.level, hard, st) ? h('small', {}, toneLine(rd.level, hard, st)) : null),
    h('span', { class: 'rl-check' + (checked ? ' done' : '') }, icon(checked ? 'check' : 'bolt'), checked ? 'Checked in' : 'Check in'));
}

function readinessSheet(st, rd, today) {
  const checked = st.checkins.some(c => c.date === today);
  const quiet = calm(st, today);
  sheet('How ready you are', s => h('div', {},
    h('p', { class: 'lead' }, ADVICE[rd.level][1] + '.', ' ', whyBtn('readiness')),
    toneLine(rd.level, false, st) ? h('p', { class: 'small' }, toneLine(rd.level, false, st)) : null,
    splitLine(st, rd, today),
    rd.reasons.length ? list(...rd.reasons.map(r => row({ title: quiet ? wordsOnly(r) : r }))) : h('p', { class: 'muted' }, 'Resting heart rate, HRV and sleep are all in your normal range.'),
    rd.level !== 'green' ? h('p', { class: 'small' }, 'One night doesn\u2019t change your fitness. If you feel good, an easy run is fine: how you feel counts as much as the numbers.') : null,
    isOn('calm') ? h('button', { class: 'btn plain block', type: 'button', onclick: () => { update(x => { x.prefs = { ...(x.prefs || {}), calmUntil: quiet ? null : addDays(today, 6) }; }); s.close(); toast(quiet ? 'Numbers are back' : 'Words only for 7 days'); } }, quiet ? 'Show the numbers again' : 'Hide the numbers for a week') : null,
    h('p', { class: 'small muted' }, 'From your resting heart rate and HRV against your own normal, last night\u2019s sleep, open niggles and today\u2019s check-in.'),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => { s.close(); checkinSheet(); } }, checked ? 'Edit today\u2019s check-in' : 'Daily check-in')),
    st.plan ? h('button', { class: 'btn plain block', type: 'button', style: { marginTop: '6px' }, onclick: () => { s.close(); illSheet(); } }, 'Feeling ill? Pause your runs') : null));
}

// Resting for an injury or an illness, or a run you skipped: no pace, weather or route,
// because there is nothing to get ready for. What it is, how to get better, a kind word.
const KIND_REST = [
  'Rest now is what gets you back sooner. This will pay off later.',
  'You\u2019re not losing your fitness in a few days. You\u2019re protecting the months ahead.',
  'Stopping when something hurts is the hard, clever choice. Well done.',
  'Healing is training too: this is today\u2019s session, and you\u2019re doing it.',
  'The runners who last are the ones who rest when they need to.',
];
const KIND_SKIP = {
  busy: 'Life comes first sometimes. One run changes nothing about your fitness.',
  tired: 'Listening to tired legs is part of training. Sleep well tonight.',
  meh: 'That\u2019s allowed. The next one is a fresh start.',
};
function restingHero(st, s, today) {
  const hurt = s.skipped === 'injured', ill = s.skipped === 'ill';
  const kind = (hurt || ill) ? KIND_REST[Math.abs(daysBetween('2026-01-01', today)) % KIND_REST.length] : KIND_SKIP[s.skipReason] || KIND_SKIP.meh;
  const n = hurt ? st.niggles.find(q => q.id === s.niggleId) || st.niggles.find(q => !q.resolved) : null;
  const inj = n?.spot ? likelyInjuries(n, 1, { strict: true })[0] : null;
  const adv = n ? painAdvice(n) : null;
  const help = hurt ? inj?.help || adv?.why?.[0] || 'Rest it until walking is comfortable, then start back with easy running.'
    : ill ? (st.illness?.level === 'rest' ? 'Sleep, drink plenty and don\u2019t run until a day after any fever has gone.' : 'Sleep, drink plenty and eat normally. Start back with an easy run when you feel well.') : null;
  const where = n?.where && n.where !== 'somewhere' ? n.where[0].toUpperCase() + n.where.slice(1) : null;
  const btn = (label, ic, fn, cls = '') => h('button', { class: 'btn' + cls, type: 'button', onclick: fn }, icon(ic), label);
  return h('div', { class: 'hero resting', style: { marginBottom: '10px' } },
    h('div', { class: 'kicker' }, hurt ? 'Resting: injured' : ill ? 'Resting: ill' : 'Skipped'),
    h('h3', {}, hurt ? where || 'Resting your injury' : ill ? 'Get well first' : s.title),
    hurt || ill ? h('div', { class: 'purpose' }, `${s.title} is off today, and it doesn\u2019t count as missed.`) : null,
    help ? h('div', { class: 'rest-help' }, h('b', {}, 'How to get better'), h('p', {}, help)) : null,
    h('div', { class: 'rest-kind' }, kind),
    h('div', { class: 'actions hero-actions' },
      hurt && n && !n.resolved ? btn('How is it today?', 'heart', () => painSheet({ niggleId: n.id, source: 'today' })) : null,
      btn(ill ? 'I\u2019m better' : 'Put it back', 'sync', () => markSession(s.id, { skipped: false }), hurt && n && !n.resolved ? ' secondary' : ''),
      h('button', { class: 'btn secondary icon-only', type: 'button', 'aria-label': 'More for this session', onclick: () => sheet(s.title, sh => list(
        n ? row({ left: tile('heart', 'red'), title: 'About this injury', onclick: () => sh.then(() => nigglePage(n.id)) }) : null,
        row({ left: tile('info', 'gray'), title: 'Details', onclick: () => sh.then(() => openSession(s.id)) }))) }, icon('more'))));
}

function sessionHero(st, s, today, rd) {
  if (s.skipped && !s.done && !s.noRun) return restingHero(st, s, today);
  const info = SESSION_INFO[s.type] || {};
  const run = s.runId && st.runs.find(r => r.id === s.runId);
  const auto = watchTicks(st);
  return h('div', { class: 'hero' + (s.done ? ' done' : ''), style: { marginBottom: '10px' } },
    h('div', { class: 'kicker' }, s.light ? (s.done ? 'Done · lighter run' : s.partial ? 'Partly done · lighter run' : `Lighter run · ${lightWord(s.light.why)}`) : s.done ? 'Done' : s.partial ? 'Partly done' : s.skipped === 'ill' ? 'Paused: ill' : s.skipped === 'injured' ? 'Resting: injured' : s.skipped ? 'Skipped' : (isHard(s) ? 'Today · quality session' : 'Today')),
    h('h3', {}, s.title),
    purposeLine(st, s, today),
    easedText(s) && !s.done ? h('div', { class: 'why small-why' }, easedText(s)) : null,
    s.noRun ? h('div', { class: 'why' }, s.parts[0]?.label) : null,
    run ? h('div', { class: 'hero-result' },
      ...[[run.distance ? (run.distance / 1000).toFixed(2) : null, 'km'], [fmtTime(run.duration), 'time'], [run.avgHR ? Math.round(run.avgHR) : null, 'bpm']]
        .filter(([v]) => v).map(([v, l]) => h('div', {}, rolled.has(run.id) ? h('b', {}, v) : roll(h('b'), v), h('span', {}, l)))) : null,
    run ? (rolled.add(run.id), null) : null,
    run ? afterLine(st, s, run) : null,
    run && !run.rpe && toReview(st)?.id !== run.id ? rateRow(run.id) : null,
    !s.noRun && !s.done ? stageBar(s) : null,
    // One part: just the target. Several: the steps.
    !s.noRun && !s.done && s.parts.length === 1 ? (targetBoxes(s, st) || h('div', { class: 'hero-target' }, partText(s.parts[0], st)[1])) : null,
    !s.noRun && !s.done && s.parts.length > 1 ? h('ul', { class: 'parts' }, ...s.parts.map(p => { const [l, r] = partText(p, st); return h('li', {}, h('span', {}, l), h('span', {}, r)); })) : null,
    !s.noRun && !s.done && (s.note || info.feel) ? h('div', { class: 'why small-why' }, s.note || info.feel) : null,
    !s.noRun && !s.done && s.date === ymd() && todaysArm(st)?.arm ? h('div', { class: 'why small-why lab-line' }, `Experiment: ${todaysArm(st).arm === 'A' ? todaysArm(st).exp.A : todaysArm(st).exp.B} today`) : null,
    !s.noRun && !s.done && isHard(s) && cueFor(st) ? h('div', { class: 'why small-why cue-line' }, icon('pin'), ` ${cueFor(st).name}: ${cueFor(st).cue}`) : null,
    !s.noRun && !s.done ? h('div', { class: 'wear', 'data-date': s.date, 'data-type': s.type }) : null,
    !s.noRun && !s.done && !s.skipped ? readyLine(st, rd, today, { hard: isHard(s) }) : null,
    heroActions(st, s, run, auto, today));
}

// One main button; everything else in the ⋯ sheet.
function heroActions(st, s, run, auto, today) {
  const kind = s.type === 'tt' ? 'time trial' : s.type === 'race' ? 'race' : 'run';
  const all = [
    s.type === 'strength' && !s.done ? ['Start', 'play', () => startWorkout(s, { onFinish: r => strengthDone(s, r) })] : null,
    isOn('warmup') && isHard(s) && !s.done && !s.skipped && s.date === today ? ['Warm-up drills', 'play', () => warmupSheet()] : null,
    !native && !s.done && !s.noRun ? ['Log run', 'plus', () => logRunSheet({ date: today, sessionId: s.id, kind })] : null,
    !s.done && (s.noRun || !auto) ? ['Done', 'check', () => markSession(s.id, { done: true, skipped: false })] : null,
    run ? ['Run summary', 'run', () => openRun(run.id)] : null,
    isOn('lighter') && !s.noRun && !s.done && !s.skipped && s.type !== 'strength' ? [s.light ? 'Lighter run' : s.partial ? 'Count as lighter' : 'Make lighter', 'moon', () => lighterSheet(s.id)] : null,
    isOn('routefor') && !s.noRun && !s.done && s.type !== 'strength' && (st.routes || []).length ? ['A route for this session', 'map', () => routeForSheet(s)] : null,
    isOn('share') && !s.noRun && !s.done && s.type !== 'strength' && s.date === today ? (isOn('safehome') ? ['Safe home: text a parent', 'send', () => safeHomeSheet(s)] : ['Share', 'share', () => sharePlan(s, st)]) : null,
    native && !s.done && !s.noRun ? ['Add a run by hand', 'plus', () => logRunSheet({ date: today, sessionId: s.id, kind })] : null,
    s.skipped ? [s.skipped === 'ill' ? 'Not ill after all' : 'Put it back', 'sync', () => markSession(s.id, { skipped: false })] : null,
    ...runChoices(s),
    ['Details', 'info', () => openSession(s.id)],
  ].filter(Boolean);
  // Skip sits on the card itself: strength just skips, a run asks why (busy, tired, ill, pain).
  const canSkip = !s.done && !s.skipped && !s.partial;
  const skip = canSkip ? h('button', { class: 'btn secondary', type: 'button', onclick: () => { if (s.noRun || !isOn('reasons')) markSession(s.id, { skipped: true }); else skipSheet(s.id); } }, icon('minus'), 'Skip') : null;
  // A bell for today's run reminder, next to the main button.
  const bellT = native && !s.done && !s.skipped && !s.noRun && s.date === today && remindPrefs(st).mode !== 'off' ? reminderTime(st, s.date) : undefined;
  // A partly done run's main job is to count it; otherwise the first that applies.
  const main = (s.partial && all.find(a => a[0] === 'Count as lighter')) || all[0];
  const rest = all.filter(a => a !== main);
  return h('div', { class: 'actions hero-actions' },
    h('button', { class: 'btn', type: 'button', onclick: main[2] }, icon(main[1]), main[0]),
    skip,
    bellT !== undefined ? h('button', { class: 'btn secondary' + (bellT ? '' : ' icon-only'), type: 'button', 'aria-label': bellT ? `Reminder at ${bellT}. Change it.` : 'Remind me to run', onclick: () => reminderSheet(s.date, s.title) }, icon('bell'), bellT || null) : null,
    rest.length ? h('button', { class: 'btn secondary icon-only', type: 'button', 'aria-label': 'More for this session', onclick: () => sheet(s.title, sh => h('div', {},
      list(...rest.map(([label, ic, fn]) => row({ left: tile(ic, 'gray'), title: label, onclick: () => sh.then(fn) }))),
      auto && !s.done && !s.noRun ? h('p', { class: 'small muted', style: { margin: '12px 4px 0' } }, 'On your Watch: Workout app → this session. It ticks off by itself when you finish.') : null)) }, icon('more')) : null);
}

// Last week in three lines: what you did against the plan, the streak, one thing worth knowing.
export function weekReview(st, today, { always = false } = {}) {
  const mon = mondayOf(today);
  if (!always && (daysBetween(mon, today) > 2 || st.ui?.reviewDone === mon)) return null;
  const lastMon = addDays(mon, -7), sun = addDays(mon, -1);
  const runs = st.runs.filter(r => r.date >= lastMon && r.date <= sun);
  const planned = allSessions(st.plan).filter(s => s.date >= lastMon && s.date <= sun && counts(s));
  if (!runs.length && !planned.length) return null;
  const done = planned.filter(s => s.done).length;
  const km = runs.reduce((a, r) => a + (r.distance || 0), 0) / 1000;
  const ew = weeklyEffort(st, 2, today)[0];
  const sk = weekStreak(st, today);
  const hl = highlights(st, today).find(x => x.icon !== 'flame');
  const lines = [
    planned.length ? `${done} of ${planned.length} planned runs${km ? `, ${km.toFixed(1)} km` : ''}` : `${runs.length} run${runs.length === 1 ? '' : 's'}, ${km.toFixed(1)} km`,
    ew?.planned ? `${ew.pts} effort points against ${ew.planned} planned${ew.pts > ew.planned * 1.25 ? ': more than planned, so ease into this week' : ew.pts < ew.planned * 0.7 ? ': lighter than planned' : ': about right'}` : ew ? `${ew.pts} effort points` : null,
    hl ? `${hl.title}${hl.meta ? ` (${hl.meta})` : ''}` : null,
    isOn('loop') && st.plan ? feedbackLine(st, lastMon) : null,
  ].filter(Boolean);
  return h('div', { class: 'card review' },
    h('div', { class: 'rv-top' }, h('div', {}, h('div', { class: 'kicker' }, 'Last week'), h('b', {}, `${fmtDate(lastMon)} – ${fmtDate(sun)}`)), sk.weeks ? streakBadge(sk) : null),
    h('ul', { class: 'rv-lines' }, ...lines.map(l => h('li', {}, l))),
    isOn('postcard') ? postcardSection(st, lastMon) : null,
    isOn('loop') && st.plan ? h('div', { class: 'btn-row' }, h('button', { class: 'btn small', type: 'button', onclick: () => reviewSheet(mon) }, 'Review the week · 1 min'),
      h('button', { class: 'btn plain small', type: 'button', onclick: () => update(x => { x.ui = { ...(x.ui || {}), reviewDone: mon }; }) }, 'Not now'))
      : h('button', { class: 'btn plain small', type: 'button', onclick: () => update(x => { x.ui = { ...(x.ui || {}), reviewDone: mon }; }) }, 'Got it'));
}

// What to wear: filled in once the forecast arrives (cached for an hour). Quietly
// absent offline or if the forecast can't be read.
function fillWear(root) {
  const slots = [...root.querySelectorAll('.wear[data-date]')], st = get();
  if (!slots.length || st.prefs?.weather === false) return;
  forecast().then(data => {
    for (const el of slots) {
      const w = runWindow(data, el.dataset.date);
      if (!w) continue;
      const a = advice(w.hrs, el.dataset.type);
      const ha = isOn('heat') ? heatAdjust(a) : null;
      const sun = isOn('air') ? sunTimes(el.dataset.date) : null;
      const endH = w.from + 1.5, setH = sun ? +sun.set.slice(0, 2) + +sun.set.slice(3) / 60 : null;
      const dark = sun && (endH > setH || w.from < +sun.rise.slice(0, 2));
      // One line: temperature and what to wear. Tap for all of it.
      const more = h('div', { class: 'wear-more', hidden: true },
        h('div', { class: 'wear-kit' }, ...a.wear.replace(/[.\s]+$/, '').split(', ').map(x => h('span', {}, x[0].toUpperCase() + x.slice(1)))),
        h('div', { class: 'wear-note' }, `Feels ${a.feels}° · ${a.rain}% rain · wind ${a.wind} km/h`),
        ...(a.note ? [h('div', { class: 'wear-note' }, a.note)] : []),
        ...(ha ? [h('div', { class: 'wear-note' }, `Run by effort today: ${ha.lo}–${ha.hi} s/km slower than usual is the same work (${ha.why}).`)] : []),
        ...(sun ? [h('div', { class: 'wear-note' }, dark && st.prefs?.darkTips !== false ? `Sunset ${sun.set}. Careful when running in the dark, and take your phone.` : dark ? `Sunset ${sun.set}.` : `Light until ${sun.set}.`)] : []),
        h('div', { class: 'wear-note aq' }));
      const short = a.wear.replace(/[.\s]+$/, '') + (ha ? ' · hot: by effort' : '');
      const line = h('button', { class: 'wear-top', type: 'button', 'aria-expanded': 'false', onclick: () => { const on = line.getAttribute('aria-expanded') !== 'true'; line.setAttribute('aria-expanded', String(on)); line.querySelector('.wear-what').textContent = on ? 'What to wear' : short; fold(more, on); } },
        icon(a.icon), h('b', {}, `${a.temp}°`), h('span', { class: 'wear-what' }, short), icon('chev', 'chev'));
      el.replaceChildren(line, more);
      el.classList.add('on');
      if (isOn('air')) airQuality().then(aq => {
        const vals = w.hrs.map(x => aq[x.t]).filter(v => v != null);
        if (!vals.length) return;
        const v = Math.max(...vals), word = aqiWord(v);
        if (v > 60) el.querySelector('.aq').textContent = `Air quality ${word} (${v}): an easy run is better than a hard one today, or go indoors.`;
      }, () => {});
    }
  }, () => {});
}

// The monthly check-up opens by itself once, the first time Today shows in a new month.
function showCheckup(st, today) {
  if (!isOn('energy') || !checkupDue(st, today) || st.ui?.checkupShown === today.slice(0, 7)) return;
  setTimeout(() => { if (document.querySelector('.overlay') || get().ui?.checkupShown === today.slice(0, 7) || (location.hash || '#today') !== '#today') return; energySheet(); }, 1400);
}

// A run the app hasn't shown yet opens its summary once, the first time the app opens after it.
function showNewRun(st) {
  const newest = [...st.runs].sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date))[0];
  if (!newest || st.ui?.seenRun === newest.id) return;
  const first = !st.ui?.seenRun;
  setTimeout(() => {
    update(x => { x.ui = { ...(x.ui || {}), seenRun: newest.id }; });
    if (!first && newest.source === 'apple' && Date.now() - new Date(newest.start || newest.date).getTime() < 36 * 3600e3) openRun(newest.id);
  }, 600);
}

function restHero(st, today, rd) {
  const next = allSessions(st.plan).find(s => s.date > today && !s.noRun);
  const before = st.plan.start > today;
  const inDays = next ? daysBetween(today, next.date) : null;
  return h('div', { class: 'hero rest' },
    h('div', { class: 'kicker' }, before ? 'Your plan starts ' + fmtDate(st.plan.start, { day: true }) : 'Rest day'),
    h('h3', {}, before ? 'Get ready' : 'Recover well'),
    !before && holiday(today) ? h('div', { class: 'purpose' }, `${holiday(today)}: enjoy it.`) : null,
    next ? h('button', { class: 'hero-next', type: 'button', onclick: () => openSession(next.id) },
      h('span', {}, inDays === 1 ? 'Tomorrow' : fmtDate(next.date, { day: true })), h('b', {}, next.title), icon('chev')) : h('div', { class: 'why' }, 'Nothing else planned.'),
    readyLine(st, rd, today));
}

function weekCard(st, wk, today) {
  // Rest for an injury or illness comes off the total, so it never looks like a missed run.
  const runs = wk.sessions.filter(counts).sort((a, b) => a.date.localeCompare(b.date));
  const resting = wk.sessions.filter(s => !s.noRun && !counts(s)), total = Math.round(plannedMins(wk));
  const done = runs.filter(s => s.done).length;
  // Minutes done: the logged run's time where there is one, else the planned time.
  const doneMins = Math.round(runs.filter(s => s.done).reduce((a, s) => { const r = s.runId && st.runs.find(x => x.id === s.runId); return a + (r ? r.duration / 60 : s.mins); }, 0));
  const bar = h('div', { class: 'wk2-bar', 'aria-hidden': 'true' }, ...runs.map(s => h('span', { style: { flex: String(s.mins || 1) } }, h('i', { class: (s.done ? 'on' : s.partial ? 'half' : '') + (s.id === justTicked ? ' just' : '') }))));
  const days = h('div', { class: 'wk2-days', 'aria-hidden': 'true' });
  for (let i = 0; i < 7; i++) {
    const date = addDays(wk.monday, i);
    const s0 = wk.sessions.find(s => s.date === date && !s.noRun);
    const missed = s0 && !s0.done && !s0.skipped && date < today;
    const mk = !s0 ? h('span', { class: 'm-rest' }, '·') : s0.done ? icon('check') : s0.skipped ? icon('minus') : missed ? icon('x') : h('i', { class: 'm-plan k-' + kindOf(s0) });
    days.append(h('span', { class: 'wk2-d' + (date === today ? ' today' : '') + (s0?.done ? ' is-done' : '') + (missed ? ' miss' : '') + (s0?.done && s0.id === justTicked ? ' just' : '') },
      h('span', { class: 'dn' }, DAY_NAMES[parseYmd(date).getDay()].slice(0, 1)), h('b', {}, parseYmd(date).getDate()), h('span', { class: 'mk' }, mk)));
  }
  const kinds = [...new Set(runs.map(kindOf))];
  const KIND = { easy: 'Easy', long: 'Long', quality: 'Hard', test: 'Test' };
  return h('button', { class: 'week-card wk2', type: 'button', 'aria-label': `Week ${wk.n}: ${done} of ${runs.length} runs done, ${doneMins} of ${total} minutes${resting.length ? `, ${resting.length} resting` : ''}. Open the week.`, onclick: () => weekSheet(wk.n) },
    h('div', { class: 'wk2-top' }, h('b', {}, doneMins), h('span', {}, runs.length ? `of ${total} min · ${done} of ${runs.length} runs` : 'min · a week to rest')),
    runs.length ? bar : null,
    days,
    h('div', { class: 'wk2-legend', 'aria-hidden': 'true' }, ...kinds.map(k => h('span', {}, h('i', { class: 'm-plan k-' + k }), KIND[k] || k)), h('span', {}, icon('check'), 'Done'), resting.length ? h('span', {}, icon('minus'), `${resting.length} resting`) : null, icon('chev', 'chev')));
}

// What the session is for, in one line. After it: how the week stands.
const PURPOSE = {
  easy: 'Builds the aerobic base the half is built on.', easy_strides: 'Easy running, plus a few quick strides for form.',
  long: 'Builds the endurance for 21 km, a little each week.', long_rp: 'Practises goal pace on tired legs, like the race.',
  recovery: 'Keeps your legs moving without adding fatigue.', runwalk: 'Builds time on your feet while bones and tendons catch up.',
  fartlek: 'A first taste of faster running, by feel.', interval: 'Raises your top-end engine (VO2max).',
  threshold: 'Lifts the pace you can hold before you tire.', reps: 'Speed and form, so race pace feels easier.',
  hills: 'Builds power and good form, gently.', tt: 'Measures your progress and resets your paces.',
  race: 'What the whole plan has built towards.', shakeout: 'Keeps your legs loose before the race.',
  strength: 'Makes you more efficient and harder to injure.',
};
function purposeLine(st, s, today) {
  if (s.done) {
    const wk = weekOf(st.plan, today); if (!wk) return null;
    const runs = wk.sessions.filter(counts);
    return runs.length ? h('div', { class: 'purpose' }, `Week ${wk.n}: ${runs.filter(x => x.done).length} of ${runs.length} runs done.`) : null;
  }
  return PURPOSE[s.type] && !s.skipped ? h('div', { class: 'purpose' }, PURPOSE[s.type]) : null;
}

// The easy range for this runner: their plan's own easy heart rate, else zone 2.
function easyHR(st) {
  if (st.plan?.easyHR) return st.plan.easyHR;
  const z = hrZones(st.profile);
  return z ? { lo: z[1].lo, hi: z[1].hi } : null;
}

// An easy run's targets as two boxes: pace and heart rate.
function targetBoxes(s, st) {
  if (s.parts.length !== 1 || s.parts[0].pace !== 'E' || st.prefs?.treadmill) return null;
  const p = st.profile?.vdot ? paces(st.profile.vdot) : null, hr = easyHR(st);
  const boxes = [p ? ['Pace', `${fmtPace(p.E[1], false)}–${fmtPace(p.E[0], false)}`, 'per km'] : null, hr ? ['Heart rate', `${hr.lo}–${hr.hi}`, 'bpm, zone 2'] : null].filter(Boolean);
  if (!boxes.length) return null;
  return h('div', { class: 'hero-boxes' }, ...boxes.map(([l, v, u]) => h('div', {}, h('span', {}, l), h('b', {}, v), h('small', {}, u))));
}

// After an easy run: one line on whether the heart rate was right.
function afterLine(st, s, run) {
  if (!run.avgHR || isHard(s) || calm(st, ymd())) return null;
  const hr = easyHR(st); if (!hr) return null;
  const a = Math.round(run.avgHR);
  const text = a > hr.hi + 3 ? `Average ${a} bpm, above your easy range (${hr.lo}–${hr.hi}). Next time, slow down a little.`
    : a < hr.lo - 10 ? `Average ${a} bpm, under your easy range: very relaxed, which is fine.`
    : `Average ${a} bpm, inside your easy range. Exactly right.`;
  return h('div', { class: 'purpose after' }, text);
}

// When nothing is wrong, readiness still says what it read.
function readyFacts(st, today) {
  if (calm(st, today)) return 'Sleep and resting heart rate look normal';
  const sl = st.metrics.find(m => m.kind === 'sleep' && m.date === today);
  let rhr = null;
  for (const m of st.metrics) if (m.kind === 'rhr' && m.date <= today && daysBetween(m.date, today) <= 1 && (!rhr || m.date > rhr.date)) rhr = m;
  const bits = [];
  if (sl) { const m = Math.round(sl.value * 60); bits.push(`Slept ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`); }
  if (rhr) bits.push(`resting HR ${Math.round(rhr.value)}, normal`);
  return bits.join(' · ') || null;
}

const HOLIDAYS = { '12-25': 'Christmas Day', '12-26': 'Boxing Day', '01-01': 'New Year\u2019s Day' };
const holiday = d => HOLIDAYS[d.slice(5)] || null;

// The next three days, as three small cards.
function comingUp(st, today) {
  if (!st.plan) return null;
  const all = allSessions(st.plan);
  const last = all.reduce((m, s) => s.date > m ? s.date : m, '');
  const hr = easyHR(st);
  const cells = [];
  for (let i = 1; i <= 3; i++) {
    const d = addDays(today, i);
    if (d > last) break;
    const ss = all.filter(s => s.date === d), run = ss.find(s => !s.noRun), other = ss.find(s => s.noRun), s = run || other;
    const meta = run ? (run.done ? 'Done' : run.skipped ? (run.skipped === 'ill' ? 'Resting: ill' : run.skipped === 'injured' ? 'Resting: injured' : 'Skipped') : /^long/.test(run.type) ? 'Easy, longest this week' : run.parts.length === 1 && run.parts[0].pace === 'E' && hr ? `${hr.lo}–${hr.hi} bpm` : SESSION_INFO[run.type]?.rpe || `${run.mins} min`)
      : other ? (['ill', 'injured'].includes(other.skipped) ? 'Resting' : 'No run') : holiday(d) || 'Recover';
    const kids = [h('span', { class: 'cu-day' }, i === 1 ? 'Tomorrow' : `${DAY_NAMES[parseYmd(d).getDay()]} ${parseYmd(d).getDate()}`), h('i', { class: 'm-plan k-' + (run ? kindOf(run) : 'rest') }), h('b', { class: s?.skipped ? 'struck' : '' }, run ? run.title : other ? other.title : 'Rest'), h('small', {}, meta)];
    cells.push(s ? h('button', { class: 'cu', type: 'button', onclick: () => openSession(s.id) }, ...kids) : h('div', { class: 'cu' }, ...kids));
  }
  if (!cells.length) return null;
  return h('div', { class: 'section' },
    h('div', { class: 'sec-head' }, h('h2', {}, 'Coming up'), h('a', { class: 'sec-link', href: '#plan/weeks' }, 'Plan')),
    h('div', { class: 'cu-row' }, ...cells));
}

// The 5K-test question, answered in its card.
let ttDone = null;
function ttCard(today) {
  const pick = n => {
    let first = null;
    update(x => {
      x.prefs = { ...(x.prefs || {}), ttEvery: n };
      scheduleTimeTrials(x.plan, n, ymd());
      first = allSessions(x.plan).filter(q => q.autoTT && q.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0]?.date || null;
      ttDone = { n, first, at: Date.now() };
    });
    haptic('success');
  };
  const later = () => { update(x => { x.ui = { ...(x.ui || {}), ttLater: addDays(today, 28) }; }); toast('Asked again in 4 weeks'); };
  return h('div', { class: 'card ask-card' },
    h('div', { class: 'ask-top' }, tile('trophy', 'orange'), h('div', {}, h('b', {}, 'How often do you want a 5K test?'), h('p', {}, 'A short time trial shows when your paces should change. The app puts each one on the best day.'))),
    h('div', { class: 'ask-chips' }, ...TT_CHOICES.filter(([n]) => n === 4 || n === 6).map(([n]) => h('button', { class: 'chip', type: 'button', 'aria-label': `Every ${n} weeks`, onclick: () => pick(n) }, `${n} weeks`)),
      h('button', { class: 'chip', type: 'button', onclick: later }, 'Not now')));
}
function ttDoneCard(d) {
  const undo = () => { ttDone = null; update(x => { scheduleTimeTrials(x.plan, 0, ymd()); if (x.prefs) delete x.prefs.ttEvery; }); };
  return h('div', { class: 'card ask-card done' },
    h('div', { class: 'ask-top' }, tile('check', 'green'), h('div', {}, h('b', {}, `5K test every ${d.n} weeks`), h('p', {}, d.first ? `The first is on ${fmtDate(d.first, { day: true })}. Change it any time in Plan.` : 'None fits yet: one goes in as soon as a week allows.'))),
    h('button', { class: 'btn plain', type: 'button', onclick: undo }, 'Undo'));
}

// Tips: one small row each at the bottom, opened with a tap.
function goodToKnow(tips) {
  return h('div', { class: 'section gtk' }, h('h2', {}, 'Good to know'), list(...tips.map(t => {
    const more = h('div', { class: 'gtk-more', hidden: true }, h('p', {}, t.text), h('button', { class: 'btn plain', type: 'button', onclick: () => { t.hide(); toast('Hidden until Monday'); } }, 'Hide for this week'));
    const btn = h('button', { class: 'gtk-row', type: 'button', 'aria-expanded': 'false', onclick: () => { const on = btn.getAttribute('aria-expanded') !== 'true'; btn.setAttribute('aria-expanded', String(on)); fold(more, on); } },
      tile(t.icon, t.tone), h('span', {}, t.title), icon('chev', 'chev'));
    return h('div', {}, btn, more);
  })));
}

// The streak: a blue flame and the number of weeks.
export function streakBadge(sk) {
  if (!sk.weeks && !sk.best) return null;
  // The flame grows a little with each week the streak keeps going (up to 10 weeks),
  // and flares up once each time the app is opened.
  const el = h('button', { class: 'streak' + (sk.weeks ? '' : ' cold') + (sk.thisWeek ? ' lit' : '') + (sk.weeks && !flared ? ' ignite' : ''), type: 'button', 'aria-label': `Streak: ${sk.weeks} weeks`, onclick: () => streakSheet(sk) },
    h('span', { class: 'flame' }, icon('flame')), h('b', {}, sk.weeks), h('span', {}, sk.weeks === 1 ? 'week' : 'weeks'));
  el.style.setProperty('--grow', (1 + Math.min(sk.weeks, 10) * 0.025).toFixed(3));
  if (sk.weeks) flared = true;
  return el;
}
let flared = false;

function streakSheet(sk) {
  sheet('Your streak', () => h('div', { class: 'streak-sheet' },
    h('div', { class: 'streak big' + (sk.weeks ? '' : ' cold') + ' lit' }, h('span', { class: 'flame' }, icon('flame')), h('b', {}, sk.weeks), h('span', {}, sk.weeks === 1 ? 'week' : 'weeks')),
    h('p', { class: 'lead' }, sk.weeks ? `${sk.weeks} week${sk.weeks === 1 ? '' : 's'} in a row.` : 'Keep this week\u2019s runs and it starts again.',
      sk.thisWeek ? ' This week already counts.' : sk.weeks ? ' Keep it going: this week counts once you\u2019ve done most of its runs.' : ''),
    list(row({ title: 'Best streak', val: `${sk.best} week${sk.best === 1 ? '' : 's'}` })),
    h('p', { class: 'small muted' }, 'A week counts when you run at least 4 in 5 of its planned runs. Rest days never break it, and a week with an injury or illness is paused, not lost.')));
}

// The one card that most needs you, if any.
function needsYou(st, today) {
  const bk = backupRow(st, today);
  if (bk) return bk;
  if (native && st.sync?.health && st.plan && !st.ui?.notifyAsked) return row({ left: tile('check', 'green'), title: 'Tell me when a run is ticked off',
    meta: 'A notification when your Watch run counts for the plan.', onclick: async () => {
      const ok = await call('notify.authorize').catch(() => false);
      update(x => { x.ui = { ...(x.ui || {}), notifyAsked: true }; });
      toast(ok ? 'Notifications on' : 'Off for now. Turn them on in the iPhone Settings app, under Notifications.');
    } });
  if (ttDone && Date.now() - ttDone.at < 5 * 60e3 && st.prefs?.ttEvery === ttDone.n) return ttDoneCard(ttDone);
  // Only ask when the plan has no time trials of its own coming up (most put one in each lighter week).
  if (st.plan && st.prefs?.ttEvery == null && !(st.ui?.ttLater > today) && st.plan.weeks.length >= 8
    && !allSessions(st.plan).some(q => q.type === 'tt' && !q.autoTT && q.date >= today)) return ttCard(today);
  const ur = unrated(st, today);
  const heroRun = sessionsOn(st.plan, today).find(s => s.runId)?.runId;
  if (ur && ur.id !== heroRun && toReview(st)?.id !== ur.id) return row({ left: tile('gauge', 'orange'), title: `How did ${ur.date === today ? 'today' : ur.date === addDays(today, -1) ? 'yesterday' : fmtDate(ur.date, { day: true })}’s run feel?`,
    meta: `${ur.distance ? (ur.distance / 1000).toFixed(1) + ' km, ' : ''}${fmtTime(ur.duration)}. One tap keeps your effort score honest.`, onclick: () => rateSheet(ur.id) });
  const zc = zoneCheck(st);
  if (zc?.needsFix && zc.issues.length) return row({ left: tile('heart', 'red'), title: 'Your heart-rate zones look too low', meta: `Suggested max ${zc.suggestedMax}. Tap to see why.`, onclick: () => { location.hash = '#progress/health'; } });
  const eh = easyTooHard(st, 28, today);
  if (eh && eh.over / eh.total >= 0.4 && eh.total >= 3) return row({ left: tile('heart', 'red'), title: 'Easy runs are too hard', meta: `${eh.over} of your last ${eh.total} averaged above ${eh.cut} bpm. Slow down.` });
  const missed = allSessions(st.plan).filter(s => !s.noRun && !s.done && !s.skipped && !s.partial && s.date < today && daysBetween(s.date, today) <= 14);
  if (missed.length >= 3 && !st.plan.custom) return row({ left: tile('x', 'gray'), title: `${missed.length} runs missed in 2 weeks`, meta: 'Rebuild from this week so the plan fits.', onclick: () => rebuildSheet() });
  const rc = runCountAdvice(st, today);
  if (rc?.action === 'add') return row({ left: tile('plus', 'green'), title: 'Ready for one more run a week', meta: rc.why, onclick: () => addRunDaySheet() });
  if (rc?.action === 'drop') return row({ left: tile('moon', 'indigo'), title: 'Ease off this week', meta: rc.why });
  if (st.runs.length && (!st.profile.lastBackup || daysBetween(st.profile.lastBackup, today) > (native ? 30 : 14)) && !(native && !st.profile.lastBackup && st.plan && daysBetween(st.plan.start, today) < 14))
    return row({ left: tile('import', 'blue'), title: 'Back up your data', meta: native ? 'It lives only on this iPhone.' : 'It lives only in this browser.', onclick: downloadBackup });
  return onThisDay(st, today);
}

export function rebuildSheet() {
  sheet('Rebuild plan from this week', s => h('div', {},
    h('p', {}, 'The plan keeps your past weeks and ticks. From this Monday it is rebuilt from what your log says you can do now: your longest run in the last 30 days and your typical run length. The race date stays the same.'),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => {
      try { update(x => { x.plan = rebuildFrom(x.plan, x); if (x.prefs?.ttEvery) scheduleTimeTrials(x.plan, x.prefs.ttEvery, ymd()); }); s.close(); toast('Plan rebuilt from this week'); }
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
      update(x => { x.plan.input.runDays = [...days, d]; x.profile.runCountChanged = ymd(); x.plan = rebuildFrom(x.plan, x); if (x.prefs?.ttEvery) scheduleTimeTrials(x.plan, x.prefs.ttEvery, ymd()); });
      s.close(); toast(`Added a run on ${DAY_NAMES[d]}s`);
    } })))));
}

/** Something new waits in Progress → Journey: last week's look back (Mon–Wed) or last month's recap (first days). */
export function journeyNews(st, today = ymd()) {
  const mon = mondayOf(today);
  const week = daysBetween(mon, today) <= 2 && st.ui?.reviewDone !== mon && st.runs.some(r => r.date >= addDays(mon, -7) && r.date < mon);
  const prevYm = (() => { const d = parseYmd(today.slice(0, 8) + '01'); d.setMonth(d.getMonth() - 1); return ymd(d).slice(0, 7); })();
  const month = +today.slice(8) <= 4 && st.ui?.recapDone !== prevYm && st.runs.some(r => r.date.slice(0, 7) === prevYm);
  return { week, month, prevYm, any: week || month };
}
