import { scheduleTimeTrials } from '../timetrials.js';
import { get, update } from '../store.js';
import { h, icon, row, section, list, sheet, toast, tile } from '../ui.js';
import { sessionsOn, weekOf, allSessions, GOALS, SESSION_INFO, rebuildFrom, phaseName } from '../plan.js';
import { readiness, hrZones } from '../science.js';
import { zoneCheck, easyTooHard, runCountAdvice, weekStreak, highlights } from '../analysis.js';
import { weeklyEffort } from '../effort.js';
import { illSheet, openSession, openRun, partText, logRunSheet, checkinSheet, importSheet, isHard, downloadBackup, markSession, justTicked, watchTicks } from './common.js';
import { native, call } from '../native.js';
import { startOnboarding } from './onboarding.js';
import { ttSheet } from './plan.js';
import { trackRing, kindOf, stageBar } from './widgets.js';
import { rateRow, rateSheet, unrated } from './effort.js';
import { startWorkout } from './workout.js';
import { forecast, runWindow, advice, sunTimes, airQuality, aqiWord } from '../weather.js';
import { heatAdjust } from '../guards.js';
import { ymd, fmtDate, addDays, daysBetween, DAY_NAMES, fmtTime, parseYmd, mondayOf, MONTHS } from '../util.js';
import { recapSheet } from './progress.js';
import { safetyCards, splitLine, calm, wordsOnly } from './safety.js';
import { isOn } from '../features.js';
import { reviewSheet, backupRow, crossSheet, feedbackLine } from './review.js';
import { cueFor } from './runextras.js';
import { racePackSheet } from './race.js';
import { postcardSection, onThisDay, todaysArm } from './lab.js';
import { toneLine, whyBtn, sharePlan } from './extras.js';
import { lighterSheet, lightWord } from './lighter.js';
import { readinessSplit } from '../guards.js';
import { roll } from '../motion.js';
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
  const countdown = G?.race && g.date && g.date >= today ? ` · ${G.label.replace(/^Solo /, '').replace(/ marathon$/i, '')} in ${daysBetween(today, g.date)} days` : '';
  root.append(h('div', { class: 'nav' },
    h('div', {}, h('h1', {}, 'Today'), h('div', { class: 'sub' }, `${DAY_NAMES[d.getDay()]} ${fmtDate(today)}${countdown}`))));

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

  // Monday to Wednesday: a short look back at last week, until dismissed.
  const rv = weekReview(st, today);
  if (rv) root.append(rv);
  // First days of a month: last month's recap, one tap away.
  const prevYm = (() => { const d = parseYmd(today.slice(0, 8) + '01'); d.setMonth(d.getMonth() - 1); return ymd(d).slice(0, 7); })();
  if (+today.slice(8) <= 4 && st.ui?.recapDone !== prevYm && st.runs.some(r => r.date.slice(0, 7) === prevYm)) {
    root.append(h('div', { class: 'list', style: { marginBottom: '12px' } }, row({ left: tile('star', 'orange'), title: `Your ${parseYmd(prevYm + '-01').toLocaleDateString('en-GB', { month: 'long' })} in running`, meta: 'The month in numbers', onclick: () => { update(x => { x.ui = { ...(x.ui || {}), recapDone: prevYm }; }); recapSheet(prevYm); } })));
  }

  // The last two weeks before the race, and a few days after: the race pack.
  const rd2 = g?.date && G?.race ? daysBetween(today, g.date) : null;
  if (isOn('race') && rd2 != null && rd2 <= 14 && rd2 >= -3) root.append(section('', list(row({ left: tile('trophy', 'red'), title: rd2 > 0 ? `Race in ${rd2} day${rd2 === 1 ? '' : 's'}: your race pack` : rd2 === 0 ? 'Race day: your pacing card' : 'How did the race go?', meta: rd2 >= 0 ? 'Taper, checklist, pacing and a card for family' : 'A short debrief, and what next', onclick: racePackSheet }))));

  // Safety first: bone pain always, then at most two other cards.
  for (const c of safetyCards(st, today)) root.append(section('', c));

  // 2. The week, with the streak.
  const wk = weekOf(st.plan, today);
  if (wk) root.append(section(`Week ${wk.n} of ${st.plan.weeks.length} · ${phaseName(wk)}${wk.busy ? ' · busy week' : wk.travel ? ' · travel week' : ''}`, weekCard(st, wk, today)));

  // 3. One thing that needs you, at most.
  const need = needsYou(st, today);
  if (need) root.append(section('', list(need)));

  showNewRun(st);
  fillWear(root);

  // 4. The next few days.
  const upcoming = allSessions(st.plan).filter(s => s.date > today && !s.noRun).slice(0, 3);
  if (upcoming.length) root.append(section('Coming up', list(...upcoming.map(s => {
    const n = daysBetween(today, s.date), k = kindOf(s);
    const [ic, tone] = { easy: ['run', 'green'], long: ['run', 'blue'], quality: ['bolt', 'orange'], test: ['trophy', 'orange'], race: ['trophy', 'red'] }[k] || ['run', 'green'];
    return row({ left: tile(ic, tone), title: s.title, meta: n === 1 ? 'Tomorrow' : fmtDate(s.date, { day: true }), val: s.type === 'race' ? 'Race' : /\d\s*min/.test(s.title) ? null : `${Math.round(s.mins)} min`, onclick: () => openSession(s.id) });
  }))));

  if (native) {
    const last = st.sync?.health;
    root.append(h('div', { class: 'sync-line small muted' },
      last ? `Apple Health read ${daysBetween(last.slice(0, 10), today) === 0 ? 'at' : fmtDate(last.slice(0, 10), { day: true }) + ','} ${new Date(last).toTimeString().slice(0, 5)} · pull down to refresh` : 'Runs come from Apple Health.',
      watchTicks(st) ? null : h('button', { class: 'btn plain', type: 'button', onclick: () => logRunSheet({ date: today }) }, 'Add a run by hand'),
      isOn('cross') ? h('button', { class: 'btn plain', type: 'button', onclick: crossSheet }, 'Other sport') : null));
  } else root.append(section('', h('div', { class: 'btn-row equal' },
    h('button', { class: 'btn secondary', type: 'button', onclick: () => logRunSheet({ date: today }) }, icon('plus'), 'Log a run'),
    h('button', { class: 'btn secondary', type: 'button', onclick: importSheet }, icon('import'), 'Import'),
    isOn('cross') ? h('button', { class: 'btn secondary', type: 'button', onclick: crossSheet }, icon('plus'), 'Other sport') : null)));
}

// Readiness as one line of advice on the session itself.
const ADVICE = { green: ['good', 'Go as planned'], amber: ['warn', 'Keep it easy today'], red: ['bad', 'Rest, or go very easy'] };
function readyLine(st, rd, today, { hard } = {}) {
  let [tone, text] = rd.level === 'amber' && !hard ? ['warn', 'Go as planned, gently'] : ADVICE[rd.level];
  // Two questions, not one: amber means "easy is fine", not "rest".
  if (isOn('split') && hard && rd.level === 'amber') text = 'Run easy: not a day to go hard';
  const sp = isOn('split') ? readinessSplit(st, rd, today) : null;
  const why = rd.reasons.length ? (calm(st, today) ? wordsOnly(rd.reasons[0]) : rd.reasons[0]) : sp?.calibrating != null ? `Calibrating: ${sp.calibrating} of 14 nights` : null;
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

function sessionHero(st, s, today, rd) {
  const info = SESSION_INFO[s.type] || {};
  const run = s.runId && st.runs.find(r => r.id === s.runId);
  const auto = watchTicks(st);
  return h('div', { class: 'hero' + (s.done ? ' done' : ''), style: { marginBottom: '10px' } },
    h('div', { class: 'kicker' }, s.light ? (s.done ? 'Done · lighter run' : s.partial ? 'Partly done · lighter run' : `Lighter run · ${lightWord(s.light.why)}`) : s.done ? 'Done' : s.partial ? 'Partly done' : s.skipped === 'ill' ? 'Paused: ill' : s.skipped ? 'Skipped' : (isHard(s) ? 'Today · quality session' : 'Today')),
    h('h3', {}, s.title),
    s.noRun ? h('div', { class: 'why' }, s.parts[0]?.label) : null,
    run ? h('div', { class: 'hero-result' },
      ...[[run.distance ? (run.distance / 1000).toFixed(2) : null, 'km'], [fmtTime(run.duration), 'time'], [run.avgHR ? Math.round(run.avgHR) : null, 'bpm']]
        .filter(([v]) => v).map(([v, l]) => h('div', {}, rolled.has(run.id) ? h('b', {}, v) : roll(h('b'), v), h('span', {}, l)))) : null,
    run ? (rolled.add(run.id), null) : null,
    run && !run.rpe && toReview(st)?.id !== run.id ? rateRow(run.id) : null,
    !s.noRun && !s.done ? stageBar(s) : null,
    // One part: just the target. Several: the steps.
    !s.noRun && !s.done && s.parts.length === 1 ? h('div', { class: 'hero-target' }, partText(s.parts[0], st)[1]) : null,
    !s.noRun && !s.done && s.parts.length > 1 ? h('ul', { class: 'parts' }, ...s.parts.map(p => { const [l, r] = partText(p, st); return h('li', {}, h('span', {}, l), h('span', {}, r)); })) : null,
    !s.noRun && !s.done && (s.note || info.feel) ? h('div', { class: 'why small-why' }, s.note || info.feel) : null,
    !s.noRun && !s.done && s.date === ymd() && todaysArm(st)?.arm ? h('div', { class: 'why small-why lab-line' }, `Experiment: ${todaysArm(st).arm === 'A' ? todaysArm(st).exp.A : todaysArm(st).exp.B} today`) : null,
    !s.noRun && !s.done && isHard(s) && cueFor(st) ? h('div', { class: 'why small-why cue-line' }, icon('pin'), ` ${cueFor(st).name}: ${cueFor(st).cue}`) : null,
    !s.noRun && !s.done ? h('div', { class: 'wear', 'data-date': s.date, 'data-type': s.type }) : null,
    !s.noRun && !s.done && !s.skipped ? readyLine(st, rd, today, { hard: isHard(s) }) : null,
    h('div', { class: 'actions' },
      !native && !s.done && !s.noRun ? h('button', { class: 'btn', type: 'button', onclick: () => logRunSheet({ date: today, sessionId: s.id, kind: s.type === 'tt' ? 'time trial' : s.type === 'race' ? 'race' : 'run' }) }, 'Log run') : null,
      isOn('lighter') && !s.noRun && !s.done && !s.skipped && s.type !== 'strength' ? h('button', { class: 'btn secondary', type: 'button', onclick: () => lighterSheet(s.id) }, icon('moon'), s.light ? 'Lighter' : s.partial ? 'Count as lighter' : 'Make lighter') : null,
      isOn('share') && !s.noRun && !s.done && s.type !== 'strength' && s.date === today ? h('button', { class: 'btn secondary', type: 'button', onclick: () => sharePlan(s, st) }, icon('share'), 'Share') : null,
      s.type === 'strength' && !s.done ? h('button', { class: 'btn', type: 'button', onclick: () => startWorkout(s, { onFinish: r => markSession(s.id, { done: true, skipped: false, log: r }) }) }, icon('play'), 'Start') : null,
      !s.done && (s.noRun || !auto) ? h('button', { class: 'btn secondary', type: 'button', onclick: () => markSession(s.id, { done: true, skipped: false }) }, icon('check'), 'Done') : null,
      run ? h('button', { class: 'btn secondary', type: 'button', onclick: () => openRun(run.id) }, 'Run summary') : null,
      h('button', { class: 'btn ' + (run ? 'plain' : 'secondary'), type: 'button', onclick: () => openSession(s.id) }, 'Details')),
    auto && !s.done && !s.noRun ? h('div', { class: 'hero-foot' }, icon('run'), 'On your Watch: Workout app → this session. It ticks off when you finish.') : null);
}

// Last week in three lines: what you did against the plan, the streak, one thing worth knowing.
export function weekReview(st, today) {
  const mon = mondayOf(today);
  if (daysBetween(mon, today) > 2 || st.ui?.reviewDone === mon) return null;
  const lastMon = addDays(mon, -7), sun = addDays(mon, -1);
  const runs = st.runs.filter(r => r.date >= lastMon && r.date <= sun);
  const planned = allSessions(st.plan).filter(s => s.date >= lastMon && s.date <= sun && !s.noRun);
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
  const slots = [...root.querySelectorAll('.wear[data-date]')];
  if (!slots.length || get().prefs?.weather === false) return;
  forecast().then(data => {
    for (const el of slots) {
      const w = runWindow(data, el.dataset.date);
      if (!w) continue;
      const a = advice(w.hrs, el.dataset.type);
      const ha = isOn('heat') ? heatAdjust(a) : null;
      const sun = isOn('air') ? sunTimes(el.dataset.date) : null;
      const endH = w.from + 1.5, setH = sun ? +sun.set.slice(0, 2) + +sun.set.slice(3) / 60 : null;
      const dark = sun && (endH > setH || w.from < +sun.rise.slice(0, 2));
      el.replaceChildren(
        h('div', { class: 'wear-top' }, icon(a.icon), h('b', {}, `${a.temp}°`), h('span', {}, `feels ${a.feels}° · ${a.rain}% rain · wind ${a.wind} km/h`)),
        h('div', { class: 'wear-what' }, a.wear),
        ...(a.note ? [h('div', { class: 'wear-note' }, a.note)] : []),
        ...(ha ? [h('div', { class: 'wear-note' }, `Run by effort today: ${ha.lo}–${ha.hi} s/km slower than usual is the same work (${ha.why}).`)] : []),
        ...(sun ? [h('div', { class: 'wear-note' }, dark ? `Sunset ${sun.set}: wear lights or something bright, and stick to lit paths.` : `Light until ${sun.set}.`)] : []),
        h('div', { class: 'wear-note aq' }));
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
    next ? h('button', { class: 'hero-next', type: 'button', onclick: () => openSession(next.id) },
      h('span', {}, inDays === 1 ? 'Tomorrow' : fmtDate(next.date, { day: true })), h('b', {}, next.title), icon('chev')) : h('div', { class: 'why' }, 'Nothing else planned.'),
    readyLine(st, rd, today));
}

function weekCard(st, wk, today) {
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
  const sk = weekStreak(st, today);
  return h('div', { class: 'week-card' },
    h('div', { class: 'wc-top' }, trackRing(doneMins, wk.mins, { complete: runs.length > 0 && runs.every(s => s.done) }),
      // Values first, labels second (Refactoring UI): "2 of 4 runs done", not "Runs: 2/4".
      h('div', { class: 'wc-facts' },
        h('div', {}, h('b', {}, `${runs.filter(s => s.done).length} of ${runs.length}`), h('span', {}, 'runs done')),
        longS ? h('div', {}, h('b', {}, `${longS.mins} min`), h('span', {}, 'long run, ' + DAY_NAMES[parseYmd(longS.date).getDay()])) : null),
      streakBadge(sk)),
    strip);
}

// The streak: a blue flame and the number of weeks.
export function streakBadge(sk) {
  if (!sk.weeks && !sk.best) return null;
  return h('button', { class: 'streak' + (sk.weeks ? '' : ' cold') + (sk.thisWeek ? ' lit' : ''), type: 'button', 'aria-label': `Streak: ${sk.weeks} weeks`, onclick: () => streakSheet(sk) },
    h('span', { class: 'flame' }, icon('flame')), h('b', {}, sk.weeks), h('span', {}, sk.weeks === 1 ? 'week' : 'weeks'));
}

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
  if (st.plan && st.prefs?.ttEvery == null && st.plan.weeks.length >= 8) return row({ left: tile('trophy', 'orange'), title: 'How often do you want a 5K test?', meta: 'The app puts each one on the best day.', onclick: () => ttSheet() });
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
