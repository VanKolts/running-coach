// Pieces several tabs share: pace text, the session sheet, the run sheet,
// the log-a-run form, imports and the daily check-in.

import { scheduleTimeTrials } from '../timetrials.js';
import { runChoices, easedText, easingLine } from './comeback.js';
import { noHops } from '../comeback.js';
import { exportMarkdown } from '../export.js';
import { refreshFitness } from '../fitness.js';
import { matchRoute, runsOn, routeNote, newRoute, routeOverlap, runsPartlyOn, overlapText } from '../routes.js';
import { runEffort } from '../effort.js';
import { rateRow } from './effort.js';
import { startWorkout, strengthStage, workoutSteps } from './workout.js';
import { warmupSheet, warmupMins } from './warmup.js';
import { get, update, addRuns, addMetrics, latestMetric, importJSON, exportJSON } from '../store.js';
import { h, icon, row, section, list, sheet, toast, seg, chips, inputRow, zoneBar, lineChart, confirmSheet, countUp, md, burst, expandable, tile } from '../ui.js';
import { stageBar, shareRun } from './widgets.js';
import { paces, hrZones, zoneOf, runZones, vdotFromRace, predictTime, spikeFor, spikeLabel, efficiencyFactor, decoupling, PACE_NAMES } from '../science.js';
import { SESSION_INFO, GOALS, findSession, allSessions, sessionsOn, autoLink, completes, HARD_TYPES, phaseName } from '../plan.js';
import { pacingAnalysis, compareRuns, bestComparable, projection } from '../analysis.js';
import { importAppleHealth, importGpxFile, runFromHealthKit, applyAppleZones } from '../importers.js';
import { native, call, healthSync, haptic, shareFile } from '../native.js';
import { refreshProfile, healthFacts } from '../fromhealth.js';
import { isPlanFile, planFromFile, relinkRuns, planSummary } from '../customplan.js';
import { STRENGTH } from '../learn.js';
import { ymd, fmtDate, fmtTime, fmtPace, fmtKm, fmtMins, parseTime, uuid, addDays, daysBetween, round, mean } from '../util.js';
import { isOn } from '../features.js';
import { neckBlock, logChange } from './safety.js';
import { painSheet } from './pain.js';
import { painAdvice } from '../pain.js';
import { skipSheet, kmh } from './review.js';
import { runExtras, paceRoute } from './runextras.js';
import { coachNoteCard, flatLine, flatSplits, photoSection, postcardSheet, pastYouCard, checkpointsSection, strengthLegSection } from './ideas.js';
import { soreFor } from '../ideas.js';
import { parseFeel } from './extras.js';
import { lighterSheet } from './lighter.js';
import { durationWheels, distanceWheels, wheel, dial, runAlong, confetti, roll } from '../motion.js';

// ---------- paces ----------
export function goalPace(st = get()) {
  const g = st.goal, G = g && GOALS[g.type];
  if (!G?.distance) return null;
  if (g.targetSec) return g.targetSec / (G.distance / 1000);
  if (st.profile?.vdot) return predictTime(st.profile.vdot, G.distance) / (G.distance / 1000);
  return null;
}

export function paceText(key, st = get()) {
  if (!key) return '';
  if (key === 'TT') return 'all out, even pace';
  const z = hrZones(st.profile);
  const own = st.plan?.easyHR; // your own plan's easy heart rate wins over the app's zones
  const zr = n => n === 2 && own ? `${own.lo}–${own.hi} bpm` : z ? `${z[n - 1].lo}–${z[n - 1].hi} bpm` : `zone ${n}`;
  if (key === 'G') { const p = goalPace(st); return p ? `${fmtPace(p)} (goal pace)` : 'goal race pace'; }
  const p = st.profile?.vdot ? paces(st.profile.vdot) : null;
  if (key === 'E') return p ? `${fmtPace(p.E[1], false)}–${fmtPace(p.E[0])}${st.prefs?.treadmill && isOn('modes', st) ? ` (${kmh(p.E[0])}–${kmh(p.E[1]).replace(' km/h', '')} km/h)`.replace(/ km\/h–/, '–') : ''} or ${zr(2)}` : `easy, ${zr(2)}`;
  if (!p) return { T: 'comfortably hard (7/10)', I: 'hard (8–9/10)', R: 'fast and relaxed', M: 'marathon effort', HM: 'half marathon effort' }[key] || key;
  return fmtPace(p[key]) + (st.prefs?.treadmill && isOn('modes', st) ? ` (${kmh(p[key])})` : '');
}

export function partText(part, st = get()) {
  let left = part.label, right = '';
  if (part.reps) left = `${part.label}: ${part.reps} × ${part.work}${part.rec ? `, ${part.rec}` : ''}`;
  else if (part.mins) left = `${part.label} ${part.mins} min`;
  else if (part.dist) left = `${part.label} ${part.dist >= 1000 ? (part.dist / 1000).toFixed(part.dist % 1000 ? 1 : 0) + ' km' : part.dist + ' m'}`;
  if (part.pace) {
    right = paceText(part.pace, st);
    if (part.pace === 'R' && /400 m/.test(part.work || '') && st.profile?.vdot) right = `${fmtTime(paces(st.profile.vdot).R * 0.4)} per 400 m`;
  }
  return [left, right];
}

export const typeName = s => SESSION_INFO[s.type]?.name || s.type;
export const isHard = s => HARD_TYPES.has(s.type);
// In the iPhone app with Apple Health connected and the Watch on, only Watch runs tick
// sessions off: no ticking by hand.
export const watchTicks = st => native && !!st.sync?.health && st.sync?.watch !== false;

// ---------- strength ----------
function strengthBlock(session, st, closeSheet) {
  const p = st.profile || {};
  const stage = STRENGTH?.stages?.[strengthStage(session, st)];
  if (!stage) return h('p', {}, session.parts[0]?.label || '');
  const steps = workoutSteps(session, st);
  const healing = noHops(st, session.date);
  const names = new Set(steps.map(e => e.name)), core = /core only/i.test(session.title);
  const sore = core ? [] : soreFor(st, session.date).map(q => ({ where: q.niggle.where, out: stage.exercises.map(e => e.name).filter(n => q.out.includes(n) && !names.has(n)) })).filter(q => q.out.length);
  const dropped = (p.softGround === false || healing) && stage.exercises.some(e => /hop|jump|bound|plyo/i.test(e.name));
  const rows = steps.map(e => {
    const g = e.guide || {};
    const body = h('div', { class: 'ex-guide' },
      g.why ? h('p', {}, g.why) : null,
      g.steps?.length ? h('ol', {}, ...g.steps.map(x => h('li', {}, x))) : null,
      g.mistakes?.length ? h('div', { class: 'wo-avoid' }, h('b', {}, 'Avoid'), h('ul', {}, ...g.mistakes.map(x => h('li', {}, x)))) : null,
      g.easier || g.harder ? h('p', { class: 'small muted' }, [g.easier && `Easier: ${g.easier}`, g.harder && `Harder: ${g.harder}`].filter(Boolean).join(' ')) : null);
    return h('details', { class: 'ex-row' },
      h('summary', {}, h('div', { class: 'main' }, h('div', { class: 'title' }, e.name), h('div', { class: 'meta' }, `${e.sets} × ${e.reps}`)),
        e.kg ? h('div', { class: 'val' }, `${e.kg} kg${e.perHand ? ' each' : ''}`) : null),
      body);
  });
  return h('div', {},
    ...sore.map(q => h('div', { class: 'infobox', style: { marginBottom: '14px' } }, h('b', {}, `Left out to rest your ${q.where}: `), q.out.join(', ') + '. They come back when you mark it gone or it calms down.')),
    !steps.length ? h('p', { class: 'muted' }, 'Nothing left today that doesn\u2019t load the injury. Rest instead.') :
    !session.done ? h('button', { class: 'btn block', type: 'button', style: { margin: '4px 0 14px' }, onclick: () => { closeSheet?.(); startWorkout(session, { onFinish: r => strengthDone(session, r) }); } }, icon('play'), 'Start workout') : null,
    section(/core only/i.test(session.title) ? 'Core · about 5 min' : `${stage.name} · about 20 min`, h('div', { class: 'list ex-list' }, ...rows)),
    h('p', { class: 'foot small muted' }, 'Tap an exercise for how to do it. ' + (dropped ? (healing ? 'Hops are left out while your injury settles. ' : 'Hops are left out: no soft ground. ') : '') + 'Rest 60–90 s between sets; finish each set with 2–3 reps to spare.'),
    null);
}

// ---------- strength in Apple Health ----------
// A finished strength session is ticked off and, in the iPhone app, saved to Apple
// Health as a strength workout, so it shows in the Fitness app. Energy: resistance
// training with several exercises is about 3.5 METs (2024 Adult Compendium of Physical
// Activities); active energy leaves out the resting 1 MET.
export function strengthDone(session, r) {
  markSession(session.id, { done: true, skipped: false, log: { mins: r.mins, sets: r.sets } });
  const st = get();
  if (!native || st.prefs?.healthWrite === false || !r.start || !r.end || r.end - r.start < 60000) return;
  const kg = latestMetric('weight')?.value || st.profile?.weight || null;
  const kcal = kg ? Math.round((3.5 - 1) * kg * (r.end - r.start) / 3600000) : null;
  call('health.saveStrength', { start: r.start, end: r.end, kcal, name: 'Run Coach' })
    .then(res => { if (res?.result === 'saved') toast('Saved to Apple Health and Fitness'); })
    .catch(e => toast('Apple Health: ' + e.message));
}

// A strength workout recorded on the Watch (in the Workout app) ticks off that day's
// strength session. Only sessions not already done, and only within the last 2 weeks.
export async function tickStrengthFromHealth() {
  if (!native || !get().plan) return 0;
  const res = await call('health.strength', { since: Date.now() - 14 * 864e5 }).catch(() => null);
  const ws = (res?.workouts || []).filter(w => !w.mine && w.duration >= 5 * 60);
  let n = 0;
  if (!ws.length) return 0;
  update(x => {
    for (const w of ws) {
      const day = ymd(new Date(w.start));
      for (const wk of x.plan.weeks) for (const se of wk.sessions)
        if (se.type === 'strength' && se.date === day && !se.done && !se.skipped) { se.done = true; se.log = { mins: Math.round(w.duration / 60), from: 'watch' }; n++; }
    }
  });
  return n;
}

// ---------- ticking sessions, with undo ----------
// Reversible actions get an Undo, not a confirm step. The message says where the
// week stands, which is the feedback that matters (not points or confetti).
// The session just ticked: views draw its tick with a pop, and it gets a small burst.
export let justTicked = null;
export function markSession(id, patch) {
  const f0 = findSession(get().plan, id);
  if (!f0) return;
  const before = { done: !!f0.session.done, skipped: f0.session.skipped || false, partial: !!f0.session.partial };
  // Running a day or two early is normal; ticking off runs further ahead is a slip.
  if (patch.done && daysBetween(ymd(), f0.session.date) > 2 && !f0.session.noRun) {
    toast(`That run is on ${fmtDate(f0.session.date)}. Tick it off once you've run it.`);
    return;
  }
  if (patch.done) patch = { ...patch, partial: false };
  justTicked = patch.done ? id : null;
  update(() => Object.assign(f0.session, patch));
  haptic(patch.done ? 'success' : 'light');
  if (patch.done) setTimeout(() => {
    document.querySelectorAll('.just').forEach(el => burst(el, { n: 9, spread: 28, size: 5 }));
    // The week ring takes a lap: it pops, and dots fly off the runner.
    const c = document.querySelector('.week-card');
    if (c) { c.classList.remove('celebrate'); void c.offsetWidth; c.classList.add('celebrate'); setTimeout(() => burst(c.querySelector('.tr-tip') || c.querySelector('.ring-wrap'), { n: 12, spread: 40, size: 5 }), 1000); }
  }, 40);
  setTimeout(() => { if (justTicked === id) justTicked = null; }, 1200);
  const f = findSession(get().plan, id);
  const runs = f.week.sessions.filter(x => !x.noRun);
  const n = runs.filter(x => x.done).length;
  const msg = patch.done
    ? (f.session.noRun ? 'Done' : n === runs.length ? `Week ${f.week.n} complete: all ${n} runs` : `Done · ${n} of ${runs.length} runs this week`)
    : patch.skipped ? 'Skipped. The plan carries on as normal.' : patch.skipped === false ? 'Back in the plan' : 'Marked not done';
  toast(msg, { action: 'Undo', onAction: () => { const g = findSession(get().plan, id); if (g) update(() => Object.assign(g.session, before)); } });
  if (patch.done && n === runs.length && !f.session.noRun) { document.dispatchEvent(new CustomEvent('week-complete', { detail: f.week.n })); setTimeout(() => haptic('heavy'), 180); }
}

// ---------- the session sheet ----------
/** What a run came to, the number that matters first: pace and time for a hard run, heart rate and time for an easy one. */
export function actualStats(run, hard) {
  const pace = run.distance ? fmtPace(run.duration / (run.distance / 1000), false) : null, hr = run.avgHR ? Math.round(run.avgHR) : null;
  const P = pace && [pace, 'per km'], H = hr && [hr, 'bpm'], T = [fmtTime(run.duration), 'time'], D = run.distance && [(run.distance / 1000).toFixed(2), 'km'];
  const all = (hard ? [P, T, D, H] : [H, T, D, P]).filter(Boolean);
  return h('div', { class: 'act-stats' }, ...all.map(([v, l], i) => h('div', { class: i < 2 ? 'big' : '' }, h('b', {}, String(v)), h('span', {}, l))));
}

export function openSession(id) {
  sheet('Session', s => {
    const st = get();
    const found = findSession(st.plan, id);
    if (!found) return h('p', {}, 'This session is no longer in the plan.');
    const { session: se, week } = found;
    s.setTitle(typeName(se));
    const info = SESSION_INFO[se.type] || {};
    const z = hrZones(st.profile);
    const run = se.runId ? st.runs.find(r => r.id === se.runId) : null;
    const status = se.light ? `${se.done ? 'Done' : se.partial ? 'Partly done' : 'Planned'}, lighter (${se.light.from} min planned)` : se.done ? 'Done' : se.partial ? 'Partly done: the run was well short of the planned time' : se.skipped ? 'Skipped' : se.date < ymd() ? 'Missed' : se.date === ymd() ? 'Today' : 'Planned';
    const act = fn => () => { update(fn); s.refresh(); };
    return h('div', {},
      h('div', { class: 'hero' + (se.done ? ' done' : '') },
        h('div', { class: 'kicker' }, `${fmtDate(se.date, { day: true })} · week ${week.n}, ${phaseName(week)} · ${status}`),
        h('h3', {}, se.title),
        run ? actualStats(run, isHard(se)) : null,
        se.noRun || run ? null : stageBar(se),
        se.noRun || run ? null : h('ul', { class: 'parts' }, ...se.parts.map(p => { const [l, r] = partText(p, st); return h('li', {}, h('span', {}, l), h('span', {}, r)); })),
        info.feel && !run ? h('div', { class: 'why' }, info.feel) : null),
      run ? h('button', { class: 'btn block', type: 'button', style: { margin: '4px 0 6px' }, onclick: () => s.then(() => openRun(run.id)) }, 'Run summary') : null,
      se.type === 'strength' ? strengthBlock(se, st, () => s.close()) : null,
      se.type === 'strength' ? strengthLegSection(se, st) : null,
      isOn('warmup') && isHard(se) && !se.done && se.type !== 'race' ? list(row({ left: tile('play', 'orange'), title: 'Warm-up drills', meta: `About ${warmupMins()} min after the easy jog, spoken and timed`, onclick: () => { s.close(); warmupSheet(); } })) : null,
      se.note ? section('From your plan', h('div', { class: 'card' }, h('p', { style: { margin: 0 } }, se.note))) : null,
      easedText(se) && !se.done ? section('Changed', h('div', { class: 'card' }, h('p', { style: { margin: 0 } }, easedText(se)))) : null,
      se.why ? section('Why this length', h('div', { class: 'card' }, h('p', { style: { margin: 0 } }, se.why))) : null,
      section('Why it is in your plan', h('div', { class: 'card' },
        h('p', { style: { margin: '0 0 8px' } }, info.why || ''),
        info.zone ? h('p', { class: 'small', style: { margin: '0 0 4px' } }, h('b', {}, 'Target: '), info.zone + (z && /Zone (\d)/.test(info.zone) ? ` (${(() => { const n = +info.zone.match(/Zone (\d)/)[1]; const own = st.plan?.easyHR; return n === 2 && own ? `${own.lo}–${own.hi} bpm, your plan` : `${z[n - 1].lo}–${z[n - 1].hi} bpm`; })()})` : '') + (info.rpe ? ` · effort ${info.rpe}` : '')) : null,
        info.src ? h('p', { class: 'small muted', style: { margin: 0 } }, 'Evidence: ' + info.src) : null)),
      h('div', { class: 'btn-row' },
        !se.done && !se.noRun && !watchTicks(get()) ? h('button', { class: 'btn', type: 'button', onclick: () => logRunSheet({ date: se.date, sessionId: se.id, kind: se.type === 'tt' ? 'time trial' : se.type === 'race' ? 'race' : 'run' }) }, icon('plus'), 'Log this run') : null,
        !se.done ? ((se.noRun || !watchTicks(get())) ? h('button', { class: 'btn secondary', type: 'button', onclick: () => { markSession(se.id, { done: true, skipped: false, partial: false }); s.refresh(); } }, icon('check'), 'Mark done') : null) : h('button', { class: 'btn secondary', type: 'button', onclick: act(() => { se.done = false; if (se.runId) { const r = get().runs.find(x => x.id === se.runId); if (r) r.sessionId = null; } se.runId = null; }) }, 'Undo done'),
        !se.done && !se.skipped ? h('button', { class: 'btn plain', type: 'button', onclick: () => { if (isOn('reasons') && !se.noRun) { s.close(); skipSheet(se.id); } else { markSession(se.id, { skipped: true }); s.refresh(); } } }, 'Skip') : null,
        isOn('lighter') && !se.done && !se.skipped && !se.noRun && se.type !== 'strength' && (se.date >= ymd() || se.partial) ? h('button', { class: 'btn plain', type: 'button', onclick: () => { s.close(); lighterSheet(se.id); } }, se.light ? 'Lighter run' : se.partial ? 'Count as a lighter run' : 'Make lighter') : null,
        !se.done && !se.skipped && !se.noRun ? h('button', { class: 'btn plain', type: 'button', onclick: () => { s.close(); illSheet(se.date); } }, 'I\u2019m ill') : null,
        ...runChoices(se, () => s.close()).map(([label, , fn]) => h('button', { class: 'btn plain', type: 'button', onclick: fn }, label)),
        se.skipped ? h('button', { class: 'btn plain', type: 'button', onclick: () => { markSession(se.id, { skipped: false }); s.refresh(); } }, 'Unskip') : null),
      !se.done && !se.skipped && !se.noRun && se.type !== 'race' && addDays(week.monday, 6) >= ymd() ? list(row({ left: tile('today', 'green'), title: 'Move to another day', meta: 'Or swap it with another run this week', onclick: () => s.then(() => import('./plan.js').then(m => m.moveSheet(se.id))) })) : null,
    );
  });
}

// Time in each zone as five even rows: the zone, its limits, a bar and the time.
const ZONE_NAMES = ['Recovery', 'Easy', 'Steady', 'Threshold', 'Hard'];
function zoneRows(zs, z, r) {
  const at = z.apple && r.apz?.at?.length === 4 ? r.apz.at : z.slice(1).map(q => q.lo), max = Math.max(...zs, 1);
  const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  return h('div', { class: 'z-rows' }, ...zs.map((v, i) => h('div', { class: 'z-row' },
    h('span', { class: `zpill z${i + 1}` }, `Z${i + 1}`),
    h('span', { class: 'zr-name' }, ZONE_NAMES[i], h('small', {}, i === 0 ? `under ${at[0]}` : i === 4 ? `${at[3]}+` : `${at[i - 1]}\u2013${at[i] - 1}`)),
    h('span', { class: 'zr-bar', 'aria-hidden': 'true' }, h('i', { class: 'z' + (i + 1), style: { width: Math.round(100 * v / max) + '%' } })),
    h('b', {}, clock(Math.round(v))))));
}

// ---------- the run sheet ----------
export function openRun(id) {
  sheet('Run', s => {
    const st = get();
    const r = st.runs.find(x => x.id === id);
    if (!r) return h('p', {}, 'This run was deleted.');
    s.setTitle(fmtDate(r.date, { day: true, year: true }));
    const z = hrZones(st.profile);
    const pace = r.distance ? r.duration / (r.distance / 1000) : null;
    const zs = runZones(r, z);
    const pa = pacingAnalysis(r);
    const sp = spikeFor(r, st.runs);
    const spl = spikeLabel(sp?.ratio);
    const ef = efficiencyFactor(r), dc = decoupling(r);
    const efs = st.runs.filter(x => x.id !== r.id && x.avgHR && x.distance && daysBetween(x.date, r.date) >= 0 && daysBetween(x.date, r.date) <= 60).map(efficiencyFactor);
    const cmp = bestComparable(r, st.runs.filter(x => x.date < r.date));
    const cr = cmp ? compareRuns(r, cmp) : null;
    const session = r.sessionId ? findSession(st.plan, r.sessionId)?.session : null;
    const isEffort = r.kind === 'race' || r.kind === 'time trial';
    const v = isEffort && r.distance >= 1500 ? vdotFromRace(r.distance, r.duration) : null;
    const proj = isEffort ? projection(st) : null;
    const test = proj?.tests.find(t => t.run.id === r.id);

    const kids = [];
    // One headline number, three that matter, the rest in a line: not six equal boxes.
    const tags = [r.kind && r.kind !== 'run' ? r.kind : null, session ? typeName(session) : null, r.rpe ? `effort ${r.rpe}/10` : null, r.indoor ? 'indoor' : null, r.source === 'apple' ? 'Apple Watch' : r.source === 'gpx' ? 'GPX' : r.source === 'demo' ? 'demo' : 'manual'].filter(Boolean);
    const distEl = h('b', {}, r.distance ? '0.00' : fmtTime(r.duration));
    if (r.distance) countUp(distEl, r.distance / 1000, x => x.toFixed(2), 700);
    const zn = r.avgHR && z ? zoneOf(r.avgHR, z) : null;
    const extra = [r.maxHR ? `max ${r.maxHR} bpm` : null, r.cadence ? `${r.cadence} steps/min` : null, r.elevGain != null ? `${Math.round(r.elevGain)} m climb` : null].filter(Boolean);
    kids.push(h('div', { class: 'run-hero' + (r.route?.length > 5 ? ' with-route' : '') },
      r.route?.length > 5 ? h('div', { class: 'rh-route' }, routeSvg(r.route)) : null,
      h('div', { class: 'rh-tags' }, ...tags.map(t => h('span', {}, t))),
      h('div', { class: 'rh-big' }, distEl, r.distance ? h('small', {}, 'km') : null),
      h('div', { class: 'rh-row' },
        r.distance ? h('div', {}, h('b', {}, fmtTime(r.duration)), h('span', {}, 'time')) : null,
        pace ? h('div', {}, h('b', {}, fmtPace(pace, false)), h('span', {}, 'per km')) : null,
        r.avgHR ? h('div', {}, h('b', { class: 'hr-num' }, beatingHeart(r.avgHR), String(r.avgHR)), h('span', {}, zn ? `bpm · zone ${zn}` : 'bpm avg')) : null),
      extra.length ? h('div', { class: 'rh-extra' }, extra.join(' · ')) : null));
    const story = runStory(r, st, session, zs, z);
    if (story) kids.push(h('p', { class: 'run-story' }, story));
    const note = coachNoteCard(r, st, session, s);
    if (note) kids.push(note);
    if (r.notes) kids.push(h('blockquote', { class: 'run-note' }, r.notes));

    // How it went: against the plan, the effort it cost, and how it felt.
    const ep = runEffort(r, st.profile || {});
    const planLine = session ? (session.done ? `Counts for ${session.title}` : session.partial ? `Partly done: ${session.title} was ${session.mins} min` : `For ${session.title}`) : null;
    kids.push(h('div', { class: 'card how-went' },
      planLine ? h('div', { class: 'hw-plan' + (session.partial ? ' partial' : '') }, icon(session.done ? 'check' : 'minus'), planLine) : null,
      h('div', { class: 'hw-effort' }, h('b', {}, ep.pts), h('span', {}, ' effort points'), h('em', {}, ep.from.length ? 'from ' + ep.from.join(' and ') : 'estimated from time')),
      flatLine(r, st),
      rateRow(r.id)));
    if (r.route?.length > 5) { kids.push(routeCard(r, st)); const pr = paceRoute(r); if (pr) kids.push(pr); }
    else if (r.routeId && matchRoute(r, st.routes)) kids.push(routeCard(r, st));
    kids.push(...runExtras(r, st, s));
    const ph = photoSection(r, st, () => s.refresh());
    if (ph) kids.push(ph);

    if (zs) {
      kids.push(section('Time in each heart-rate zone', h('div', { class: 'card' }, zoneBar(zs),
        zoneRows(zs, z, r)),
        h('div', { class: 'foot' }, z.apple && r.apz ? 'Read from Apple Health: the same zones and times as the Fitness app.' : 'Worked out from this run\u2019s heart-rate readings.')));
    } else if (r.avgHR && z) {
      kids.push(section('Heart rate', h('div', { class: 'card small' }, `Average ${r.avgHR} bpm is zone ${zoneOf(r.avgHR, z)} (${z[zoneOf(r.avgHR, z) - 1].lo}–${z[zoneOf(r.avgHR, z) - 1].hi}).${native ? '' : ' Import the run from Apple Health with heart-rate detail to see time in each zone.'}`)));
    }

    if (r.samples?.length > 10) {
      const hrPts = r.samples.filter(p => p.hr).map(p => ({ x: p.t / 60, y: p.hr }));
      const speed = [];
      for (let i = 5; i < r.samples.length; i += 3) {
        const a = r.samples[i - 5], b = r.samples[i];
        if (a.d != null && b.d != null && b.t > a.t && b.d > a.d) speed.push({ x: b.t / 60, y: (b.t - a.t) / ((b.d - a.d) / 1000) });
      }
      if (hrPts.length > 5) kids.push(section('Heart rate over the run', h('div', { class: 'card' }, expandable('Heart rate over the run', o => lineChart([{ points: hrPts }], { xFmt: v => Math.round(v) + "'", tipX: v => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')} in`, yFmt: v => Math.round(v) + ' bpm', label: 'heart rate over time', ...o })))));
      const sm = speed.filter(p => p.y > 120 && p.y < 900);
      if (sm.length > 5) kids.push(section('Pace over the run', h('div', { class: 'card' }, expandable('Pace over the run', o => lineChart([{ points: sm, color: 'var(--z4)' }], { invert: true, xFmt: v => Math.round(v) + "'", tipX: v => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')} in`, yFmt: v => fmtTime(v) + '/km', yNice: [5, 10, 15, 30, 60, 120], label: 'pace over time', ...o })))));
    }

    if (r.splits?.length) {
      const secs = r.splits.map(sp => sp.sec / (sp.km || 1));
      const mn = Math.min(...secs), mx = Math.max(...secs);
      kids.push(section('Splits', h('div', { class: 'card' }, h('table', { class: 't' },
        h('thead', {}, h('tr', {}, h('th', {}, 'km'), h('th', {}, 'Pace'), h('th', {}, ''), h('th', { class: 'n' }, 'HR'))),
        h('tbody', {}, ...r.splits.map((sp, i) => {
          const sec = sp.sec / (sp.km || 1);
          const k = mx > mn ? (mx - sec) / (mx - mn) : 1;
          const tone = sec === mn ? 'var(--accent)' : k > 0.66 ? 'var(--navy)' : k > 0.33 ? 'var(--z4)' : 'var(--z2)';
          return h('tr', { class: sec === mn ? 'fastest' : '' }, h('td', {}, sp.km < 0.99 ? (sp.km).toFixed(2) : i + 1), h('td', { class: 'n' }, fmtTime(sec)),
            h('td', { style: { width: '45%' } }, h('div', { class: 'split-bar', style: { background: tone, width: (30 + 70 * k) + '%', animationDelay: (i * 50) + 'ms' } })),
            h('td', { class: 'n' }, sp.hr || ''));
        }))))));
    }
    const fs = flatSplits(r, st);
    if (fs) kids.push(fs);
    if (pa) {
      kids.push(section('Pacing', h('div', { class: 'card' },
        pa.even ? h('p', { style: { margin: 0 } }, 'Even pacing: your km splits varied by under 1.5%. That is how best times are run.')
          : h('div', {}, h('ul', { style: { margin: '0 0 8px', paddingLeft: '20px' } }, ...pa.notes.map(n => h('li', {}, n))),
            h('p', { style: { margin: '0 0 6px' } }, h('b', {}, 'With even pacing: '), `about ${fmtTime(pa.evenTime[0])}–${fmtTime(pa.evenTime[1])} on the same fitness (${pa.saveLo}–${pa.saveHi} s faster).`),
            h('p', { class: 'small muted', style: { margin: 0 } }, pa.plan)))));
    }
    // Numbers that say something about fitness and risk.
    const insight = [];
    if (spl) insight.push(row({ title: spl.text, meta: `${Math.round(sp.ratio * 100)}% longer than your longest run in the 30 days before (${r.distance ? fmtKm(sp.prevLongest) : fmtMins(sp.prevLongest / 180)}). Frandsen et al. 2025: ${spl.risk}.`, left: h('span', { class: 'badge warn' }, '!') }));
    else if (sp) insight.push(row({ title: 'No distance spike', meta: `Within 10% of your longest run in the previous 30 days.` }));
    if (ef) insight.push(row({ title: 'Efficiency factor', meta: 'Metres per minute per heartbeat. Higher at the same effort means fitter.', val: `${ef.toFixed(2)}${efs.length >= 3 ? ` (60-day avg ${mean(efs).toFixed(2)})` : ''}` }));
    if (dc != null) insight.push(row({ title: 'Aerobic decoupling', meta: dc < 0.05 ? 'Under 5%: heart rate stayed in step with pace. Good durability.' : 'Over 5%: heart rate drifted up at the same pace. Normal on longer or hotter runs; it falls as your base grows.', val: `${(dc * 100).toFixed(1)}%` }));
    if (v) insight.push(row({ title: 'Fitness score (VDOT)', meta: `Equivalent to a ${fmtTime(predictTime(v, 5000))} 5K, ${fmtTime(predictTime(v, 10000))} 10K, ${fmtTime(predictTime(v, 21097.5))} half.`, val: v.toFixed(1) }));
    if (test) insight.push(row({ title: 'Against your projection', meta: `Expected about ${fmtTime(test.expected)} here; this run was worth ${fmtTime(test.equiv)}.`, val: test.status }));
    if (r.groundContact || r.vertOsc || r.strideLength || r.power) insight.push(row({ title: 'Running form', meta: [r.groundContact ? `ground contact ${r.groundContact} ms` : null, r.vertOsc ? `vertical oscillation ${r.vertOsc} cm` : null, r.strideLength ? `stride ${r.strideLength} m` : null, r.power ? `power ${r.power} W` : null].filter(Boolean).join(' · ') }));
    if (insight.length) kids.push(section('What the numbers say', list(...insight)));
    if (cr && cr.reasons.length) kids.push(section(`Compared with ${fmtDate(cmp.date, { year: true })} (${fmtKm(cmp.distance, 2)} in ${fmtTime(cmp.duration)})`, h('div', { class: 'card' }, h('ul', { style: { margin: 0, paddingLeft: '20px' } }, ...cr.reasons.map(t => h('li', {}, t))))));

    kids.push(h('div', { class: 'btn-row' },
      h('button', { class: 'btn secondary', type: 'button', onclick: async () => { if (isOn('postcards')) { postcardSheet(r, (rr, o) => shareRun(rr, { ...o, zone: zn })); return; } const res = await shareRun(r, { zone: zn }); if (res === 'saved') toast('Image saved'); } }, icon('share'), 'Share'),
      h('button', { class: 'btn secondary', type: 'button', onclick: () => logRunSheet({ edit: r.id }) }, 'Edit'),
      h('button', { class: 'btn danger', type: 'button', onclick: () => {
        // Delete at once, with Undo: kinder than a confirm step for something reversible.
        const snap = JSON.parse(JSON.stringify(r));
        const linked = [];
        update(x => { x.runs = x.runs.filter(y => y.id !== r.id); refreshFitness(x); for (const w of x.plan?.weeks || []) for (const se of w.sessions) if (se.runId === r.id) { linked.push({ id: se.id, done: se.done }); se.runId = null; se.done = false; se.partial = false; } });
        s.close();
        toast('Run deleted', { action: 'Undo', onAction: () => update(x => {
          x.runs.push(snap); x.runs.sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date));
          for (const l of linked) { const g = findSession(x.plan, l.id); if (g) { g.session.runId = snap.id; g.session.done = l.done; } }
        }) });
      } }, 'Delete')));
    return h('div', {}, ...kids);
  });
}

// One or two plain sentences about a run, worked out on the phone: what kind of run it
// was by heart rate, and anything notable (longest in a while, easy run run too hard).
export function runStory(r, st, session, zs, z) {
  const out = [];
  let kind = null;
  const cover = zs ? zs.reduce((a, b) => a + b, 0) / (r.duration || 1) : 0;
  if (zs && (cover < 0.5 || cover > 1.25)) zs = null; // samples that don't match the run
  if (r.kind === 'race' || r.kind === 'time trial') kind = r.kind === 'race' ? 'A race' : 'A time trial';
  else if (zs) {
    const t = zs.reduce((a, b) => a + b, 0) || 1, easy = (zs[0] + zs[1]) / t, hard = (zs[3] + zs[4]) / t;
    kind = hard >= 0.4 ? 'A hard effort' : easy >= 0.75 ? 'An easy run' : easy >= 0.4 ? 'A steady run' : 'A solid workout';
    if (session && !HARD_TYPES.has(session.type) && easy < 0.6) out.push(`Only ${Math.round(easy * 100)}% of it was in zones 1\u20132: slow down a little next time to keep easy days easy.`);
  } else if (r.avgHR && z && !kind) {
    const zn = zoneOf(r.avgHR, z);
    kind = zn >= 4 ? 'A hard effort' : zn <= 2 ? 'An easy run' : 'A steady run';
  }
  if (r.distance) {
    const before = st.runs.filter(x => x.id !== r.id && x.date < r.date && x.distance);
    const longer = before.filter(x => x.distance >= r.distance).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!longer && before.length >= 3) out.unshift('Your longest run yet.');
    else if (longer) { const w = Math.floor(daysBetween(longer.date, r.date) / 7); if (w >= 4) out.unshift(`Your longest run in ${w} weeks.`); }
  }
  if (!kind && !out.length) return null;
  return [kind ? kind + '.' : null, ...out].filter(Boolean).join(' ');
}

// ---------- feeling ill ----------
// Pause the runs for a few days. Skipped as 'ill', so the streak is frozen, not broken,
// and missed-run advice ignores them. Undo puts them all back.
export function illSheet(from = ymd()) {
  const pause = days => {
    const to = addDays(from, days - 1), ids = [];
    update(x => { for (const w of x.plan?.weeks || []) for (const se of w.sessions) if (!se.done && !se.skipped && se.date >= from && se.date <= to) { se.skipped = 'ill'; ids.push(se.id); } });
    haptic('light');
    toast(ids.length ? `${ids.length} session${ids.length === 1 ? '' : 's'} paused. ${easingLine() || 'Your streak is safe.'}` : 'Nothing planned in those days', ids.length ? { action: 'Undo', onAction: () => update(x => { for (const w of x.plan.weeks) for (const se of w.sessions) if (ids.includes(se.id)) se.skipped = false; }) } : {});
  };
  sheet('Feeling ill?', s => h('div', {},
    isOn('neck') ? neckBlock(r => { update(x => { x.illness = { date: from, level: r.level, days: r.days }; }); }) : null,
    isOn('neck') ? null : h('div', { class: 'card small' },
      h('p', { style: { marginTop: 0 } }, h('b', {}, 'Above the neck only'), ' (runny nose, sneezing, a mild sore throat): an easy, shorter run is fine if you feel up to it. Stop if you feel worse.'),
      h('p', { style: { margin: 0 } }, h('b', {}, 'Below the neck'), ' (fever, chest, aching muscles, an upset stomach): no running until a day after the fever has gone.')),
    section('Pause my runs', list(...[[1, 'Today'], [3, '3 days'], [7, 'A week']].map(([d, t]) => row({ title: t, meta: d === 1 ? 'Back tomorrow' : `Until ${fmtDate(addDays(from, d - 1), { day: true })}`, onclick: () => { s.close(); pause(d); } })))),
    section('Only a cold?', list(row({ title: 'Keep running, easy only', meta: 'Nose or throat only: hard runs and sprints come out for 3 days', onclick: () => { s.close(); update(x => { x.mild = { date: from, days: 3 }; }); toast('Easy runs only for 3 days', { action: 'Undo', onAction: () => update(x => { delete x.mild; }) }); } }))),
    h('p', { class: 'small muted' }, 'Afterwards the plan starts you back on easy runs, longer the longer you were off, and moves any time trial later.')));
}

// ---------- saved routes ----------
export const runIsHard = (r, st) => r.kind === 'race' || r.kind === 'time trial' || (r.sessionId && HARD_TYPES.has(findSession(st.plan, r.sessionId)?.session.type));

function routeCard(r, st) {
  const rt = matchRoute(r, st.routes);
  if (!rt) {
    // Part of a saved route, or all of one inside a longer run: show it with that route
    // rather than inviting a near-copy. Saving it as its own route stays possible.
    const o = routeOverlap(r, st.routes);
    if (o) return h('div', { class: 'list', style: { margin: '12px 0' } },
      row({ left: tile('map', 'teal'), title: o.route.name, meta: `${overlapText(o, { short: true })}. Listed with this route; times are only compared on full runs.`, onclick: () => routeSheet(o.route.id) }),
      row({ left: tile('plus', 'gray'), title: 'Save as its own route', meta: 'Only if you run this exact way often', onclick: () => saveRouteSheet(r, o) }));
    return h('div', { class: 'list', style: { margin: '12px 0' } }, row({ left: tile('map', 'teal'), title: 'Save this route', meta: 'Recognise it next time you run it', onclick: () => saveRouteSheet(r) }));
  }
  const others = runsOn(st, rt).map(x => ({ ...x, hard: runIsHard(x, st) }));
  const hard = runIsHard(r, st);
  const n = routeNote(r, rt, others, hard);
  const ord = k => k + (k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th');
  let line;
  if (hard) line = n.best ? (n.diff < 0 ? `Your fastest hard effort here, ${fmtTime(-n.diff)} quicker than before.` : n.diff === 0 ? 'Equal to your best here.' : `${fmtTime(n.diff)} off your best here (${fmtTime(n.best.duration)}, ${fmtDate(n.best.date)}).`) : 'Your first hard effort here: the time to compare against next time.';
  else line = n.pace ? `Usually ${fmtPace(n.pace[0], false)}–${fmtPace(n.pace[1], false)} /km here${n.hr ? ` at ${Math.round(n.hr[0])}–${Math.round(n.hr[1])} bpm` : ''}. Easy days aren’t races: slower is fine.` : 'Run it a few more times to see your usual pace here.';
  return h('div', { class: 'list', style: { margin: '12px 0' } }, row({ left: tile('map', 'teal'), title: rt.name, meta: `${ord(n.nth)} run here · ${line}`, onclick: () => routeSheet(rt.id) }));
}

export function saveRouteSheet(r, overlap = routeOverlap(r, get().routes)) {
  const input = h('input', { type: 'text', maxlength: 40, placeholder: 'e.g. Park loop', 'aria-label': 'Route name', style: { textAlign: 'left', width: '100%' } });
  sheet('Save route', s => h('div', {},
    h('div', { class: 'card', style: { padding: '8px' } }, routeSvg(r.route)),
    overlap ? h('p', { class: 'small' }, `${overlapText(overlap)}. This run already shows with that route, so you only need a new one if you run this exact way often.`) : null,
    h('div', { class: 'list', style: { marginTop: '12px' } }, h('div', { class: 'row stack' }, input)),
    h('p', { class: 'small muted' }, 'Later runs that follow it are recognised. Easy runs show your usual pace there; hard sessions and time trials show your best. It stays on this phone.'),
    h('button', { class: 'btn block', type: 'button', onclick: () => {
      const rt = newRoute(r, input.value);
      update(x => { x.routes = [...(x.routes || []), rt]; });
      haptic('success'); toast(`Saved “${rt.name}”`); s.close();
    } }, 'Save')));
  setTimeout(() => input.focus(), 350);
}

function renameRoute(rt, then) {
  const input = h('input', { type: 'text', maxlength: 40, value: rt.name, 'aria-label': 'Route name', style: { textAlign: 'left', width: '100%' } });
  sheet('Rename route', s => h('div', {},
    h('div', { class: 'list' }, h('div', { class: 'row stack' }, input)),
    h('button', { class: 'btn block', type: 'button', style: { marginTop: '12px' }, onclick: () => {
      const n = input.value.trim();
      if (n) update(x => { const q = x.routes.find(y => y.id === rt.id); if (q) q.name = n.slice(0, 40); });
      s.close(); then?.();
    } }, 'Save')));
  setTimeout(() => input.select(), 350);
}

export function routeSheet(id) {
  sheet('Route', s => {
    const st = get(), rt = st.routes.find(x => x.id === id);
    if (!rt) return h('p', {}, 'This route was deleted.');
    s.setTitle(rt.name);
    const runs = runsOn(st, rt).map(x => ({ ...x, hard: runIsHard(x, st) })).reverse();
    const best = runs.filter(x => x.hard).sort((a, b) => a.duration - b.duration)[0];
    const partly = runsPartlyOn(st, rt);
    return h('div', {},
      h('div', { class: 'card', style: { padding: '8px' } }, routeSvg(rt.pts)),
      h('p', { class: 'muted small' }, `${(rt.m / 1000).toFixed(2)} km · ${runs.length} run${runs.length === 1 ? '' : 's'}${partly.length ? `, ${partly.length} on part of it` : ''}${best ? ` · best hard effort ${fmtTime(best.duration)}` : ''}`),
      pastYouCard(rt, st),
      checkpointsSection(rt, st, () => s.refresh()),
      runs.length ? section('Runs here', list(...runs.slice(0, 30).map(x => row({ title: fmtDate(x.date, { day: true, year: true }),
        meta: x.hard ? 'Hard effort' + (x === best ? ' · best' : '') : `${x.distance ? fmtPace(x.duration / (x.distance / 1000), false) + ' /km' : ''}${x.avgHR ? ` · ${Math.round(x.avgHR)} bpm` : ''}`,
        val: x.hard ? fmtTime(x.duration) : null, onclick: () => openRun(x.id) })))) : null,
      partly.length ? section('Runs on part of it', list(...partly.slice(0, 30).map(({ run: x, o }) => row({ title: fmtDate(x.date, { day: true, year: true }),
        meta: o.kind === 'contains' ? `All of it${o.extraM >= 300 ? ` + ${(o.extraM / 1000).toFixed(1)} km` : ''}` : `${(o.sharedM / 1000).toFixed(1)} km of it`,
        val: x.distance ? `${(x.distance / 1000).toFixed(1)} km` : null, onclick: () => openRun(x.id) }))),
        h('p', { class: 'foot' }, 'Shorter or longer runs that share this route. Their times aren\u2019t compared with full runs.')) : null,
      isOn('cues') ? section('Your cue on this route', h('div', { class: 'list' }, h('div', { class: 'row stack' }, h('input', { type: 'text', maxlength: 80, value: rt.cue || '', placeholder: 'e.g. relax your shoulders at every bridge', 'aria-label': 'cue for this route', style: { textAlign: 'left', width: '100%' }, onchange: e => update(x => { const q = x.routes.find(y => y.id === id); if (q) q.cue = e.target.value.trim().slice(0, 80); }) }))),
        h('div', { class: 'foot' }, 'One thing about how you run, tied to a landmark. It shows before hard sessions. Goals about how you move worked best in one sports study.')) : null,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn secondary', type: 'button', onclick: () => renameRoute(rt, () => s.refresh()) }, 'Rename'),
        h('button', { class: 'btn danger', type: 'button', onclick: () => confirmSheet('Delete this route?', 'Your runs stay; only the saved route goes.', 'Delete route', () => { update(x => { x.routes = x.routes.filter(y => y.id !== id); }); s.close(); toast('Route deleted'); }, true) }, 'Delete')));
  });
}

export function routeSvg(route, { thumb = false } = {}) {
  const lats = route.map(p => p[0]), lons = route.map(p => p[1]);
  const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
  const k = Math.cos((la0 + la1) / 2 * Math.PI / 180);
  const w = (lo1 - lo0) * k || 1e-4, hh = (la1 - la0) || 1e-4;
  const S = 300 / Math.max(w, hh);
  const W = w * S + 20, H = hh * S + 20;
  const d = route.map((p, i) => `${i ? 'L' : 'M'}${(10 + (p[1] - lo0) * k * S).toFixed(1)},${(10 + (la1 - p[0]) * S).toFixed(1)}`).join('');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W.toFixed(0)} ${H.toFixed(0)}`); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'route shape');
  if (thumb) { svg.setAttribute('class', ''); svg.setAttribute('aria-hidden', 'true'); svg.innerHTML = `<path d="${d}" fill="none" stroke="var(--navy)" stroke-width="${(Math.max(W, H) / 16).toFixed(1)}" stroke-linejoin="round" stroke-linecap="round"/>`; return svg; }
  svg.style.maxHeight = '260px';
  const first = route[0], last = route[route.length - 1];
  const pt = p => [(10 + (p[1] - lo0) * k * S).toFixed(1), (10 + (la1 - p[0]) * S).toFixed(1)];
  const [sx, sy] = pt(first), [ex, ey] = pt(last);
  svg.innerHTML = `<path d="${d}" fill="none" stroke="var(--z1)" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/><path class="route-line" d="${d}" fill="none" stroke="var(--navy)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${sx}" cy="${sy}" r="6" fill="var(--good)" stroke="var(--card)" stroke-width="2.5"/><circle cx="${ex}" cy="${ey}" r="6" fill="var(--accent)" stroke="var(--card)" stroke-width="2.5"/>`;
  const line = svg.querySelector('.route-line');
  // A runner dot replays the run: the line draws in behind it, start to finish. Tap to replay.
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('r', '7'); dot.setAttribute('class', 'route-dot'); dot.setAttribute('cx', sx); dot.setAttribute('cy', sy);
  svg.append(dot);
  const ms = Math.min(3200, 1400 + route.length * 2);
  let tries = 0;
  const go = () => { if (!svg.isConnected) { if (tries++ < 60) requestAnimationFrame(go); return; } runAlong(line, dot, { ms, delay: 250 }); };
  requestAnimationFrame(go);
  svg.style.cursor = 'pointer';
  svg.addEventListener('click', () => { haptic('light'); runAlong(line, dot, { ms }); });
  return svg;
}

// ---------- log a run ----------
export function logRunSheet(pre = {}) {
  const st0 = get();
  const editing = pre.edit ? st0.runs.find(r => r.id === pre.edit) : null;
  const f = editing ? { date: editing.date, kind: editing.kind || 'run', km: editing.distance ? (editing.distance / 1000).toFixed(2) : '', time: fmtTime(editing.duration), avgHR: editing.avgHR || '', maxHR: editing.maxHR || '', elev: editing.elevGain ?? '', rpe: editing.rpe || null, notes: editing.notes || '', sessionId: editing.sessionId || '' }
    : { date: pre.date || ymd(), kind: pre.kind || 'run', km: '', time: '', avgHR: '', maxHR: '', elev: '', rpe: null, notes: '', sessionId: pre.sessionId || '' };
  f.routeId = editing?.routeId || '';
  // A run measured by the Watch (or a GPS file): its numbers are facts, so only how it
  // felt, the notes and which session it counts as can be changed.
  const measured = editing && editing.source !== 'manual';
  sheet(editing ? (measured ? 'This run' : 'Edit run') : native ? 'Add a run by hand' : 'Log a run', s => {
    const st = get();
    const opts = sessionsOn(st.plan, f.date).filter(x => !x.noRun && (!x.done || x.id === f.sessionId));
    const err = h('div', { class: 'warnbox', style: { display: 'none', marginTop: '12px' } });
    const num = (k, attrs) => h('input', { type: 'text', inputmode: 'decimal', value: f[k], oninput: e => { f[k] = e.target.value; }, ...attrs });
    return h('div', {},
      native && !editing ? h('div', { class: 'infobox', style: { marginBottom: '12px' } }, 'Runs you record on your Apple Watch arrive here by themselves, with heart rate and route. Use this only for a run without the Watch, like a treadmill at the gym.') : null,
      measured ? h('div', { class: 'list' }, h('div', { class: 'row' }, h('div', { class: 'main' },
        h('div', { class: 'title' }, [editing.distance ? fmtKm(editing.distance) : null, fmtTime(editing.duration), editing.avgHR ? `${editing.avgHR} bpm average` : null].filter(Boolean).join(' · ')),
        h('div', { class: 'meta' }, `${fmtDate(editing.date, { day: true })} · measured by ${editing.source === 'apple' ? 'your Apple Watch' : 'GPS'}`)))) :
      h('div', { class: 'list' },
        inputRow('Date', h('input', { type: 'date', value: f.date, max: ymd(), onchange: e => { f.date = e.target.value; s.refresh(); } })),
        pickRow('Distance', distanceWheels(Math.round((parseFloat(String(f.km).replace(',', '.')) || 0) * 1000), m => { f.km = m ? (m / 1000).toFixed(2) : ''; })),
        pickRow('Time', durationWheels(parseTime(f.time) || 0, sec => { f.time = sec ? fmtTime(sec) : ''; })),
        pickRow('Heart rate', h('div', { class: 'pick-pair' },
          hrWheel('average', f.avgHR, v => { f.avgHR = v ?? ''; }), hrWheel('max', f.maxHR, v => { f.maxHR = v ?? ''; }))),
        pickRow('Climb', wheelOf([null, ...Array.from({ length: 301 }, (_, i) => i * 5)], f.elev === '' ? null : +f.elev, v => { f.elev = v ?? ''; }, 'climb in metres', v => v == null ? '–' : v + ' m'))),
      section('What kind of run', seg([['run', 'Run'], ['time trial', 'Time trial'], ['race', 'Race']], f.kind, v => { f.kind = v; }, 'kind of run')),
      section('How hard did it feel? (1 = very easy, 10 = all out)', rpeDial(f.rpe, v => { f.rpe = v; })),
      !measured && (st.routes || []).length ? section('Route', h('div', { class: 'list' }, inputRow('Where', h('select', { 'aria-label': 'route', onchange: e => { f.routeId = e.target.value; } },
        h('option', { value: '' }, 'Not a saved route'), ...st.routes.map(rt => h('option', { value: rt.id, selected: rt.id === f.routeId }, rt.name))))),
        h('div', { class: 'foot' }, 'Without the Watch there is no GPS, so say which route it was: Past you and route times then count this run.')) : null,
      opts.length ? section('Planned session', h('div', { class: 'list' }, inputRow('Counts as', h('select', { onchange: e => { f.sessionId = e.target.value; } },
        h('option', { value: '' }, 'Not a planned run'), ...opts.map(o => h('option', { value: o.id, selected: o.id === f.sessionId }, o.title)))))) : null,
      section('Notes: pain, niggles, weather, sleep', h('div', { class: 'list' }, h('div', { class: 'row stack' }, h('textarea', { 'aria-label': 'notes', placeholder: 'e.g. cold and windy, calves tight, slept 6 h', oninput: e => { f.notes = e.target.value; } }, f.notes)))),
      err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => {
        const dur = measured ? editing.duration : parseTime(f.time);
        const km = parseFloat(String(f.km).replace(',', '.'));
        if (!dur) { err.textContent = 'Enter a time like 24:50 or 1:05:30.'; err.style.display = ''; return; }
        if (!measured && f.km && !(km > 0)) { err.textContent = 'Distance should be a number of km, like 5 or 5.02.'; err.style.display = ''; return; }
        const n = x => { const v = parseInt(x, 10); return v > 30 && v < 250 ? v : null; };
        const data = measured ? { kind: f.kind, rpe: f.rpe, notes: f.notes.trim() }
          : { date: f.date, kind: f.kind, distance: km > 0 ? Math.round(km * 1000) : null, duration: dur, avgHR: n(f.avgHR), maxHR: n(f.maxHR), elevGain: f.elev === '' ? null : parseInt(f.elev, 10), rpe: f.rpe, notes: f.notes.trim(), routeId: f.routeId || undefined };
        let msg;
        update(x => {
          let run = editing ? x.runs.find(r => r.id === editing.id) : null;
          if (run) Object.assign(run, data);
          else { run = { id: uuid(), source: 'manual', start: `${f.date}T12:00:00`, samples: [], splits: [], sessionId: null, ...data }; x.runs.push(run); x.runs.sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date)); }
          // link to the chosen planned session
          for (const w of x.plan?.weeks || []) for (const se of w.sessions) if (se.runId === run.id && se.id !== f.sessionId) { se.runId = null; se.done = false; }
          if (f.sessionId) { const fs = findSession(x.plan, f.sessionId); if (fs) { const ok = completes(run, fs.session); fs.session.done = ok || !!fs.session.done; fs.session.partial = !fs.session.done; fs.session.runId = run.id; run.sessionId = fs.session.id; } }
          else run.sessionId = null;
          msg = afterNewRun(x, run);
        });
        s.close();
        if (!maybePB(msg, f.date)) { haptic('success'); toast(msg || (editing ? 'Run updated' : 'Run logged')); }
      } }, editing ? 'Save' : 'Log run')));
  });
}

// After a run is added: update paces from a time trial or race if it shows more fitness.
// A test or race that moves your paces up gets its own moment: the result, the new
// paces, a burst and a strong haptic. Returns true if it was shown.
export function maybePB(msg, date) {
  const m = /^Paces updated: VDOT ([\d.]+) → ([\d.]+)/.exec(msg || '');
  if (!m || +m[2] <= +m[1]) return false;
  const st = get(), p = paces(+m[2]), old = paces(+m[1]);
  // The race or time trial that moved it (fitness now comes from the whole log).
  const r = st.runs.find(x => x.date === date && (x.kind === 'race' || x.kind === 'time trial'));
  const from = r ? `${fmtKm(r.distance)} in ${fmtTime(r.duration)}` : 'New best';
  sheet('New best', s => {
    const card = h('div', { class: 'pb-card' },
      h('div', { class: 'pb-trophy' }, icon('trophy')),
      h('div', { class: 'pb-title' }, from),
      h('div', { class: 'pb-sub' }, `${fmtDate(date, { day: true })} · your fitness went up`),
      h('div', { class: 'pb-vdot' }, h('span', {}, 'Fitness'), h('b', {}, `${(+m[1]).toFixed(1)} → `), roll(h('b', { class: 'pb-new' }), (+m[2]).toFixed(1))));
    // The trophy spins in, a burst from it, then confetti falls over the whole screen.
    setTimeout(() => burst(card.querySelector('.pb-trophy'), { n: 22, spread: 110, size: 8 }), 700);
    setTimeout(() => confetti({ n: 90 }), 350);
    return h('div', {}, card,
      section('Your new paces', list(
        row({ title: 'Easy', val: `${fmtPace(p.E[1], false)}–${fmtPace(p.E[0])}` }),
        ...['T', 'I', 'R'].map(k => row({ title: PACE_NAMES[k], val: fmtPace(p[k]), meta: `was ${fmtPace(old[k])}` })))),
      h('p', { class: 'small muted' }, 'The next sessions and the Watch workouts use these from now on.'));
  });
  haptic('success'); setTimeout(() => haptic('heavy'), 260);
  return true;
}

export function afterNewRun(x, run) {
  // Fitness comes from the whole log; a new race or time trial is one more piece of it.
  if (x.profile && (run.kind === 'race' || run.kind === 'time trial') && run.distance >= 1500 && run.duration) {
    const old = x.profile.vdot;
    refreshFitness(x);
    const v = x.profile.vdot;
    if (old && v && Math.abs(v - old) >= 0.1) return `Paces updated: VDOT ${old.toFixed(1)} → ${v.toFixed(1)}`;
    if (!old && v) return `Paces set from your runs: VDOT ${v.toFixed(1)}`;
  } else if (x.profile) refreshFitness(x);
  const sp = spikeFor(run, x.runs);
  const lab = spikeLabel(sp?.ratio);
  if (lab) return `Logged. Note: ${Math.round(sp.ratio * 100)}% longer than your longest run in 30 days.`;
  return null;
}

// ---------- imports ----------
// ---------- Apple Health, read directly (iPhone app only) ----------
let syncing = null;
// Reads runs and health values added since the last sync. quiet: no toast unless
// something new arrived (used on app start and pull-to-refresh).
export function syncHealth({ quiet = false, onProgress, background = false } = {}) {
  if (!native) return Promise.resolve(null);
  if (syncing) return syncing;
  const st = get();
  const appleRuns = st.runs.filter(r => r.source === 'apple' && r.start);
  const latest = appleRuns.length ? appleRuns.reduce((a, r) => r.start > a ? r.start : a, '') : null;
  // Re-read two days back, so a run that finished syncing late is still picked up (duplicates are skipped).
  const since = st.sync?.health && latest ? new Date(Date.parse(latest) - 2 * 864e5).getTime() : null;
  // Sleep is now added up as whole nights (lie-ins kept): read the health values once more from the start.
  const refetch = st.sync?.health && !st.sync?.sleepV3;
  const lastMetric = st.metrics.length && !refetch ? st.metrics[st.metrics.length - 1].date : null;
  syncing = (async () => {
    try {
      const res = await healthSync({ since, metricsSince: lastMetric ? addDays(lastMetric, -3) : null, onProgress });
      const about = await call('health.profile').catch(() => ({}));
      // Apple Fitness's zone limits and its time in each zone (iOS 27+): every run once, then the new ones.
      const az = await call('health.zones', { since: st.sync?.zonesV1 ? since : null }).catch(() => null);
      const strengthTicked = await tickStrengthFromHealth();
      const runs = res.workouts.map(runFromHealthKit);
      let added = [], m = 0, linked = 0, pb = null;
      update(x => {
        if (refetch) { x.metrics = x.metrics.filter(q => q.kind !== 'sleep'); x.sync.sleepV3 = true; }
        else if (!x.sync?.sleepV3) x.sync = { ...(x.sync || {}), sleepV3: true };
        added = addRuns(runs); m = addMetrics(res.metrics);
        applyAppleZones(x, az);
        for (const r of added) { if (!r.sessionId && autoLink(x.plan, r)) linked++; const m = afterNewRun(x, r); if (/^Paces updated/.test(m || '')) pb = { m, date: r.date }; }
        x.health = { ...(x.health || {}), ...about };
        refreshProfile(x, x.health);
        x.sync = { ...(x.sync || {}), health: new Date().toISOString() };
      });
      // In the background (RunWatcher), keep the PB moment for the next time the app opens
      // and hand back one notification per new run.
      if (background) {
        if (pb) update(x => { x.ui = { ...(x.ui || {}), pendingPB: pb }; });
        return { added: added.length, metrics: m, linked, notes: runNotes(get(), added, pb) };
      }
      if (pb && maybePB(pb.m, pb.date)) { /* the PB card says it all */ }
      else if (added.length) {
        haptic('success');
        const newest = [...added].sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date))[0];
        if (isOn('postrun') && newest && daysBetween(newest.date, ymd()) <= 1) setTimeout(() => import('./postrun.js').then(m => m.reviewSheet(newest.id)), 500);
        else toast(`${added.length} new run${added.length === 1 ? '' : 's'} from Apple Health${linked ? `, ${linked} ticked off` : ''}`);
      }
      else if (strengthTicked) toast(`Strength from your Watch ticked off`);
      else if (!quiet) toast(m ? `Up to date · ${m} new health values` : 'Up to date');
      return { added: added.length, metrics: m, linked };
    } catch (e) {
      console.error(e);
      if (!quiet) { haptic('error'); toast('Apple Health: ' + e.message); }
      return null;
    } finally { syncing = null; }
  })();
  return syncing;
}

// Notification text for runs that came in while the app was closed.
export function runNotes(st, runs, pb) {
  const day = d => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(d + 'T12:00:00').getDay()];
  const notes = runs.map(r => {
    const f = r.sessionId ? findSession(st.plan, r.sessionId) : null;
    // Like a run summary: distance · time · pace · heart rate.
    const pace = r.distance > 200 && r.duration ? fmtPace(r.duration / (r.distance / 1000)) : null;
    const what = [r.distance ? fmtKm(r.distance) : null, r.duration ? fmtTime(r.duration) : null, pace, r.avgHR ? `${Math.round(r.avgHR)} bpm` : null].filter(Boolean).join(' · ');
    const ask = isOn('postrun', st) ? ' Tap to review it.' : '';
    if (!f) return { runId: r.id, title: 'Nice run! Was it part of your plan?', body: `${what}. Not matched to a planned run yet.${ask}` };
    const s = f.session, left = f.week.sessions.filter(x => !x.noRun && !x.done && !x.skipped).length;
    const moved = s.date !== r.date ? ` Counted for ${day(s.date)}'s run.` : '';
    const week = left ? `${left} run${left === 1 ? '' : 's'} left this week.` : 'That\u2019s the week done.';
    const short = s.partial ? ` Only part of the ${s.mins} min, so not ticked yet.` : '';
    return { runId: r.id, title: s.done ? `${s.title} \u2713` : `Nice run! ${s.title} partly done`, body: `${what}.${moved}${short} ${s.done ? week : ''}${ask}`.replace(/\s+/g, ' ').trim() };
  });
  if (pb) {
    const m = /VDOT ([\d.]+) \u2192 ([\d.]+)/.exec(pb.m);
    if (m) notes.unshift({ title: 'New best', body: `Your fitness went from ${(+m[1]).toFixed(1)} to ${(+m[2]).toFixed(1)}. Open Run Coach to see your new paces.` });
  }
  return notes;
}

export function importSheet({ then } = {}) {
  sheet(native ? 'Apple Health' : 'Import runs', s => {
    const status = h('div', { class: 'small muted', style: { margin: '8px 4px' } });
    const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('div'));
    let since = addDays(ymd(), -730), detail = true;
    const pick = (accept, multiple, fn) => { const i = h('input', { type: 'file', accept, multiple, style: { display: 'none' }, onchange: () => { if (i.files.length) fn([...i.files]); } }); document.body.append(i); i.click(); setTimeout(() => i.remove(), 60000); };
    const setP = (frac, label) => { bar.style.display = ''; bar.firstChild.style.width = Math.round(frac * 100) + '%'; status.textContent = label + ` ${Math.round(frac * 100)}%`; };
    const linkAll = (x, runs) => { let n = 0; for (const r of runs) { if (r.sessionId) continue; if (autoLink(x.plan, r)) n++; } return n; };
    const doApple = async ([file]) => {
      try {
        const res = await importAppleHealth(file, { since, detail, onProgress: setP });
        let added = [], linked = 0, m = 0;
        update(x => { added = addRuns(res.runs); m = addMetrics(res.metrics); linked = linkAll(x, added); for (const r of added) afterNewRun(x, r); });
        status.textContent = `Added ${added.length} new run${added.length === 1 ? '' : 's'} (of ${res.runs.length} found), ${m} health values${linked ? `, ticked ${linked} planned session${linked === 1 ? '' : 's'}` : ''}.`;
        toast(`Imported ${added.length} runs`);
        if (then && added.length) { s.close(); then(); }
      } catch (e) { console.error(e); status.textContent = 'Import failed: ' + e.message; }
    };
    const doGpx = async files => {
      let added = [], fails = [];
      const runs = [];
      for (const f of files) { try { runs.push(await importGpxFile(f)); } catch (e) { fails.push(`${f.name}: ${e.message}`); } }
      update(x => { added = addRuns(runs); linkAll(x, added); });
      status.textContent = `Added ${added.length} run${added.length === 1 ? '' : 's'}.` + (fails.length ? ' Skipped: ' + fails.join('; ') : '');
    };
    const doBackup = async ([file]) => {
      try {
        const text = await file.text();
        let obj = null; try { obj = JSON.parse(text); } catch { /* importJSON reports it */ }
        if (isPlanFile(obj)) { s.close(); confirmPlanFile(obj); return; }
        const st = importJSON(text); s.close(); toast(`Backup loaded: ${st.runs.length} runs`);
      }
      catch (e) { status.textContent = 'That file could not be loaded: ' + e.message; }
    };
    const healthNow = native ? section('Apple Health', h('div', { class: 'card' },
      h('p', { style: { marginTop: 0 } }, get().sync?.health ? `Runs, heart rate, routes and health values come straight from Apple Health. Last read ${fmtDate(get().sync.health.slice(0, 10), { day: true })}.` : 'Read your runs, heart rate, routes and health values straight from Apple Health. The app only reads: it never changes or deletes anything in Health.'),
      h('button', { class: 'btn block', type: 'button', onclick: async e => {
        const btn = e.currentTarget; btn.disabled = true;
        const r = await syncHealth({ onProgress: (n, total) => { bar.style.display = ''; bar.firstChild.style.width = (total ? Math.round(n / total * 100) : 50) + '%'; status.textContent = `Reading runs… ${n}${total ? ' of ' + total : ''}`; } });
        bar.style.display = 'none';
        status.textContent = r ? (r.added || r.metrics ? `Added ${r.added} run${r.added === 1 ? '' : 's'} and ${r.metrics} health values.` : 'Everything is up to date.') : 'Could not read Apple Health. In the Settings app: Health → Data Access & Devices → Run Coach, and turn on the types you want to share.';
        btn.disabled = false;
        if (r?.added && then) { s.close(); then(); }
      } }, icon('import'), get().sync?.health ? 'Sync now' : 'Read from Apple Health'))) : null;
    if (native) {
      // In the app Apple Health is the way runs arrive; files are only for the odd run
      // from another device, and for moving over from the website.
      return h('div', {}, healthNow, bar, status,
        h('details', { class: 'rules', style: { marginTop: '18px' } }, h('summary', {}, 'Other ways to add runs'),
          section('One run (GPX file)', h('div', { class: 'card' },
        h('p', { style: { marginTop: 0 } }, 'From Strava (activity → ⋯ → Export GPX), a Garmin, or an exporter app on your iPhone. Several files at once is fine.'),
        h('button', { class: 'btn secondary block', type: 'button', onclick: () => pick('.gpx,application/gpx+xml', true, doGpx) }, 'Choose GPX files'))),
          section('Backup file', h('div', { class: 'card' },
        h('p', { style: { marginTop: 0 } }, native ? 'Move your data over from the website: there, You → Save a backup, then AirDrop or save the file and choose it here. This replaces what is in the app.' : 'Load a backup made with You → Save a backup. This replaces what is on this device.'),
        h('button', { class: 'btn secondary block', type: 'button', onclick: () => pick('.json,application/json', false, doBackup) }, 'Choose backup')))));
    }
    return h('div', {},
      section('Apple Watch (all your history)', h('div', { class: 'card' },
        md('On your iPhone: **Health** app → your picture (top right) → **Export All Health Data** → **Save to Files**. Then choose the `export.zip` here (or the `export.xml` inside it).\n\nIt is read on this device only: nothing is uploaded. Big exports take a minute or two.'),
        h('div', { class: 'list', style: { margin: '10px -16px 0', background: 'var(--bg)' } },
          inputRow('Only runs since', h('input', { type: 'date', value: since, onchange: e => { since = e.target.value || '1900-01-01'; } })),
          inputRow('Heart rate, routes and form', h('input', { type: 'checkbox', role: 'switch', checked: detail, onchange: e => { detail = e.target.checked; } }), 'Slower, but gives zones, splits, cadence')),
        h('button', { class: 'btn block', type: 'button', style: { marginTop: '12px' }, onclick: () => pick('.zip,.xml,application/zip,text/xml', false, doApple) }, icon('import'), 'Choose export file'))),
      section('One run (GPX file)', h('div', { class: 'card' },
        h('p', { style: { marginTop: 0 } }, 'From Strava (activity → ⋯ → Export GPX), a Garmin, or an exporter app on your iPhone. Several files at once is fine.'),
        h('button', { class: 'btn secondary block', type: 'button', onclick: () => pick('.gpx,application/gpx+xml', true, doGpx) }, 'Choose GPX files'))),
      section('Backup file', h('div', { class: 'card' },
        h('p', { style: { marginTop: 0 } }, 'Load a backup made with You → Save a backup. This replaces what is on this device.'),
        h('button', { class: 'btn secondary block', type: 'button', onclick: () => pick('.json,application/json', false, doBackup) }, 'Choose backup'))),
      bar, status);
  });
}

// ---------- your own plan ----------
// Load a plan file (kind 'run-coach-plan'): the app follows it instead of making one.
export function loadPlanSheet() {
  const i = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' }, onchange: async () => {
    const file = i.files[0]; i.remove();
    if (!file) return;
    try { confirmPlanFile(JSON.parse(await file.text())); }
    catch (e) { toast('That file could not be read: ' + e.message); }
  } });
  document.body.append(i); i.click();
}

export function confirmPlanFile(obj) {
  let res;
  try { res = planFromFile(obj); } catch (e) { toast(e.message); return; }
  const { plan, goal } = res, sum = planSummary(plan), today = ymd();
  const G = goal && GOALS[goal.type];
  sheet('Use this plan?', s => h('div', {},
    h('p', { style: { marginTop: 0 } }, h('b', {}, plan.custom.name)),
    list(
      row({ title: 'Weeks', val: `${sum.weeks}`, meta: `${fmtDate(sum.start, { day: true })} to ${fmtDate(sum.end, { day: true, year: true })}` }),
      row({ title: 'Runs', val: `${sum.runs}`, meta: `${sum.hard} with faster running` }),
      row({ title: 'Longest run', val: fmtMins(sum.peakLong) }),
      G ? row({ title: 'Goal', val: goal.targetSec ? fmtTime(goal.targetSec) : '', meta: `${goal.label || G.label}${goal.date ? ' · ' + fmtDate(goal.date, { day: true, year: true }) : ''}` }) : null),
    h('p', { class: 'small muted' }, `It replaces the plan in the app${get().plan ? ' and its ticks' : ''}. Your runs stay${plan.start <= today ? `, and runs since ${fmtDate(plan.start, { day: true })} tick off the matching days` : ''}. The app follows this plan as it is: it won't lengthen, shorten or rebuild it.`),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn', type: 'button', onclick: () => {
        let linked = 0;
        update(x => {
          x.plan = plan;
          if (x.prefs?.ttEvery) scheduleTimeTrials(x.plan, x.prefs.ttEvery, ymd());
          if (goal) x.goal = goal;
          if (!x.profile) {
            // No setup done: take what Apple Health knows, so the rest of the app has a profile.
            const f = healthFacts(x, today, x.health || {});
            x.profile = { level: f.level || 'returning', age: f.age, weight: f.weight, restHR: f.restHR, maxHR: f.maxHR, maxEstimated: false, zonesMode: 'hrr', manual: {} };
            if (f.effort) Object.assign(x.profile, { vdot: f.effort.vdot, vdotDate: f.effort.run.date, vdotFrom: `${fmtKm(f.effort.run.distance)} in ${fmtTime(f.effort.run.duration)} on ${fmtDate(f.effort.run.date, { year: true })} (hardest recent run)` });
            if (native) refreshProfile(x, x.health || {});
            refreshFitness(x);
          }
          linked = relinkRuns(x.plan, x.runs, today);
          for (const r of x.runs) if (r.sessionId && r.kind === 'run') { const f = findSession(x.plan, r.sessionId); if (f && (f.session.type === 'tt' || f.session.type === 'race')) { r.kind = f.session.type === 'tt' ? 'time trial' : 'race'; afterNewRun(x, r); } }
        });
        s.close();
        toast(`Plan loaded${linked ? ` · ${linked} run${linked === 1 ? '' : 's'} ticked off` : ''}`);
        location.hash = '#plan';
      } }, 'Use this plan'),
      h('button', { class: 'btn secondary', type: 'button', onclick: () => s.close() }, 'Cancel'))));
}

// All the data as one Markdown file for a chat assistant to read (see export.js).
export function exportForAI() {
  const name = `run-coach-data-${ymd()}.md`, text = exportMarkdown(get());
  if (native) { shareFile(name, 'text/markdown', text).catch(e => toast('Export failed: ' + e.message)); return; }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function downloadBackup() {
  if (native) {
    // The iPhone app shows the share sheet, so the file can go to Files, AirDrop or Mail.
    shareFile(`run-coach-backup-${ymd()}.json`, 'application/json', exportJSON())
      .then(() => update(x => { x.profile && (x.profile.lastBackup = ymd()); }), e => toast('Backup failed: ' + e.message));
    return;
  }
  const blob = new Blob([exportJSON()], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `run-coach-backup-${ymd()}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  update(x => { x.profile && (x.profile.lastBackup = ymd()); });
}

// ---------- daily check-in ----------
// Pain in the check-in: each open niggle asks how it is today, and new pain opens the
// pain log (the same one the run review, skipping and the niggles list use).
function painSection(typed, refresh) {
  const today = ymd(), open = get().niggles.filter(n => !n.resolved);
  return section('Pain in one spot', list(
    ...open.map(n => { const done = n.log?.some(e => e.date === today); return row({ left: h('span', { class: 'pain-dot ' + painAdvice(n).level }), title: `${n.where[0].toUpperCase() + n.where.slice(1)}: how is it today?`, meta: done ? `Pain ${n.pain}/10 today · tap to change` : `Last ${n.pain}/10 on ${fmtDate(n.log?.at(-1)?.date || n.date)}`, onclick: () => painSheet({ niggleId: n.id, source: 'checkin', onSaved: refresh }) }); }),
    row({ left: tile('plus', 'orange'), title: open.length ? 'Pain somewhere else' : 'Log pain', meta: typed ? `You mentioned your ${typed}: show where` : 'Show where on the body', onclick: () => painSheet({ source: 'checkin', text: typed, onSaved: refresh }) })),
    h('p', { class: 'small muted', style: { margin: '6px 4px 0' } }, 'Soreness in both legs after hard runs is normal. Pain in one place is different: log it so the plan can work around it.'));
}

export function checkinSheet() {
  const today = ymd();
  const old = get().checkins.find(c => c.date === today);
  const f = old ? { ...old, where: '' } : { id: uuid(), date: today, sleep: null, legs: null, stress: null, note: '', where: '' };
  const slept = get().metrics.find(m => m.kind === 'sleep' && m.date === today);
  sheet('How do you feel today?', s => h('div', {},
    isOn('voicelog') ? section('Say how it went', h('div', { class: 'list' }, h('div', { class: 'row stack' }, h('textarea', { rows: 2, 'aria-label': 'how you feel, in words', placeholder: 'e.g. legs heavy, left calf tight, slept badly. Tap the mic on the keyboard to dictate.', onchange: e => { const p = parseFeel(e.target.value); if (!Object.keys(p).length) return; Object.assign(f, p); if (!f.note) f.note = e.target.value.slice(0, 300); s.refresh(); toast('Filled in from what you wrote: check it below'); } }))), h('div', { class: 'foot' }, 'Read on the phone by simple word matching. Nothing is sent anywhere.')) : null,
    slept ? section('Sleep last night', h('div', { class: 'list' }, h('div', { class: 'row' }, h('div', { class: 'main' },
      h('div', { class: 'title' }, `${Math.floor(Math.round(slept.value * 60) / 60)} h ${String(Math.round(slept.value * 60) % 60).padStart(2, '0')} min`), h('div', { class: 'meta' }, 'Measured by your Apple Watch'))))) :
    section('Sleep last night', chips([[1, '1 awful'], [2, '2'], [3, '3'], [4, '4'], [5, '5 great']], f.sleep ? [f.sleep] : [], v => { f.sleep = v; }, { multi: false })),
    section('Legs', chips([[1, '1 fresh'], [2, '2'], [3, '3'], [4, '4'], [5, '5 very sore']], f.legs ? [f.legs] : [], v => { f.legs = v; }, { multi: false })),
    section('Stress', chips([[1, '1 calm'], [2, '2'], [3, '3'], [4, '4'], [5, '5 high']], f.stress ? [f.stress] : [], v => { f.stress = v; }, { multi: false })),
    painSection(f.where, () => s.refresh()),
    section('Anything else', h('div', { class: 'list' }, h('div', { class: 'row stack' }, h('textarea', { 'aria-label': 'note', oninput: e => { f.note = e.target.value; } }, f.note)))),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => {
      update(x => {
        x.checkins = x.checkins.filter(c => c.date !== today);
        x.checkins.push({ id: f.id, date: today, sleep: f.sleep, legs: f.legs, stress: f.stress, note: f.note });
      });
      s.close(); haptic('success'); toast('Check-in saved');
    } }, 'Save'))));
}

export { HARD_TYPES, round };

// ---- spinning pickers for the forms ----
function pickRow(label, picker) {
  return h('div', { class: 'row stack pick' }, h('div', { class: 'title' }, label), picker);
}
function wheelOf(values, value, onchange, label, format) {
  return h('div', { class: 'wheel-group' }, wheel({ values, value, onchange, label, format, visible: 3 }));
}
function hrWheel(which, v, onchange) {
  const values = [null, ...Array.from({ length: 171 }, (_, i) => 50 + i)];
  return h('div', { class: 'pick-col' }, h('span', { class: 'meta' }, which),
    h('div', { class: 'wheel-group' }, wheel({ values, value: v === '' || v == null ? null : +v, onchange, label: which + ' heart rate', format: x => x == null ? '–' : String(x), visible: 3 }), h('span', { class: 'wsep unit' }, 'bpm')));
}
/** The 1–10 effort rating as a dial; colours go green → red. */
export function rpeDial(value, onpick, { dark = false, onchange } = {}) {
  const tone = n => 'r' + (n <= 3 ? 1 : n <= 5 ? 2 : n <= 7 ? 3 : 4);
  return dial({ values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], value: value || 5, label: 'how hard it felt, 1 to 10', itemClass: tone, dark, onchange, onsettle: onpick });
}

// A small heart that beats at the run's own average heart rate (one beat every 60/bpm s).
function beatingHeart(bpm) {
  const el = h('span', { class: 'hr-heart', 'aria-hidden': 'true' }, icon('heart'));
  el.style.setProperty('--beat', (60 / Math.max(40, Math.min(220, bpm))).toFixed(3) + 's');
  return el;
}
