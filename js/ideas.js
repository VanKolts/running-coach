// The logic behind the run-extras added on 27 Dec 2026, each built on something the app
// already had rather than standing alone. Pure functions, tested in scripts/test.mjs.
//
//   Engine and tank      effort points as fitness (engine) and freshness (tank), with the
//                        plan's planned effort as the forecast to race day
//   Effort on the flat   hills taken out of pace; used by effort points for runs
//                        without heart rate, so a hilly easy run isn't scored as slow
//   Past you             earlier months on the same saved route, as a race
//   Coach note           three lines after a run, from the app's own rules
//   Month promise        one small promise a month, built from the plan, never adding runs
//   Strength on the leg  which pain-log spots each strength exercise works and protects
//   Route checkpoints    the ghost pack at points you choose on a saved route
//   A route for today    the saved route that fits a session's minutes
//   Your patch           where you run, as squares, with the home bubble left out
//   Home bubble          start and end of routes trimmed before they leave the phone
//   Ghost replay         where each runner was at a moment of the run
//   Tune-up races        weeks of the plan with room for a 5K, 10K or 10-mile race
//   Safe home            the texts for a parent: off now, home safe
//
// Every one works for runs without the Watch: those have no heart rate, route or splits,
// only the time, maybe a distance, a typed climb and how it felt.

import { runEffort, plannedEffort, effortVerdict } from './effort.js';
import { paces, vdotFromRace, predictTime, hrZones, zoneOf } from './science.js';
import { HARD_TYPES } from './plan.js';
import { comeback } from './comeback.js';
import { painAdvice } from './pain.js';
import { ymd, addDays, daysBetween, mondayOf, median, fmtTime, fmtPace, fmtDate, DAY_NAMES, parseYmd } from './util.js';

const R = 6371000, rad = Math.PI / 180;
const metres = (a, b) => {
  const dLa = (b[0] - a[0]) * rad, dLo = (b[1] - a[1]) * rad;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const hardRun = (r, session) => r.kind === 'race' || r.kind === 'time trial' || (session && HARD_TYPES.has(session.type));

// ---------------------------------------------------------------- effort on the flat
// Climbing costs far more than flat running; a gentle descent gives a little back
// (Minetti et al. 2002, J Appl Physiol 93:1039). As flat metres: each metre climbed is
// worth about 8 m on the flat and each metre descended saves about 3. With only the
// total climb (a loop, or a climb typed by hand) the way down is assumed to match, which
// nets out at about 5 m of flat per metre climbed.
export const UP_M = 8, DOWN_M = 3, LOOP_M = UP_M - DOWN_M;

/** The run's pace with the hills taken out (s/km), or null when there is nothing to
 *  adjust: no distance, or no climb known. `per` gives each km's, when the splits
 *  carry their own climb. */
export function flatPace(run) {
  if (!run?.distance || !run.duration) return null;
  const km = run.distance / 1000;
  const sp = (run.splits || []).filter(s => s.sec && s.km > 0);
  const withClimb = sp.length >= 2 && sp.every(s => s.up != null);
  let extra;
  if (withClimb) extra = sp.reduce((a, s) => a + UP_M * s.up - DOWN_M * (s.down || 0), 0);
  else if (run.elevGain != null && run.elevGain > 0) extra = LOOP_M * run.elevGain;
  else return null;
  const eqKm = Math.max(km * 0.85, km + extra / 1000);
  const per = withClimb ? sp.map(s => ({ km: s.km, real: s.sec / s.km, flat: s.sec / Math.max(s.km * 0.8, s.km + (UP_M * s.up - DOWN_M * (s.down || 0)) / 1000), up: s.up, down: s.down || 0 })) : null;
  return { real: run.duration / km, flat: run.duration / eqKm, climb: withClimb ? sp.reduce((a, s) => a + s.up, 0) : run.elevGain, per };
}

/** Was an easy run easy? On the flat, against your easy range. Null without a fitness
 *  score, a distance, or anything to say. */
export function easyCheck(run, vdot) {
  if (!vdot || !run?.distance || !run.duration) return null;
  const fp = flatPace(run);
  const pace = fp ? fp.flat : run.duration / (run.distance / 1000);
  const E = paces(vdot).E, fast = Math.min(...E), slow = Math.max(...E);
  const verdict = pace < fast * 0.97 ? 'fast' : pace > slow * 1.12 ? 'slow' : 'easy';
  return { pace, real: fp?.real ?? pace, adjusted: !!fp, climb: fp?.climb ?? null, fast, slow, verdict };
}

// ---------------------------------------------------------------- engine and tank
// Your engine is the effort you have been absorbing: an average of daily effort points
// over about six weeks (42-day time constant), shown as points a week so it reads like
// the Effort tab. Your tank is how rested you are against that: the last week's load
// (7-day time constant) against the engine. Both are Banister's fitness–fatigue model,
// the same idea the Effort tab's "your last four weeks" uses.
const ENGINE_T = 42, FATIGUE_T = 7;

/** Effort points on each day, from runs, done strength sessions and other sport. */
export function dailyEffort(st, from, to) {
  const pts = new Map();
  const add = (d, p) => { if (d >= from && d <= to && p > 0) pts.set(d, (pts.get(d) || 0) + p); };
  for (const r of st.runs || []) add(r.date, runEffort(r, st.profile).pts);
  for (const w of st.plan?.weeks || []) for (const s of w.sessions) if (s.noRun && s.type === 'strength' && s.done) add(s.date, 25);
  for (const c of st.cross || []) add(c.date, c.pts || 0);
  return pts;
}

const tankOf = (eng, fat) => (eng > 0 ? clamp(Math.round(50 + 50 * (eng - fat) / eng), 0, 100) : null);

/** Engine (points a week) and tank (0–100%) for each day of the last `days`, and, with
 *  a plan, forecast on to race day from the sessions still to come. */
export function engineTank(st, today = ymd(), { days = 112 } = {}) {
  const warm = 120, start = addDays(today, -(days + warm));
  const pts = dailyEffort(st, start, today);
  let eng = 0, fat = 0;
  const past = [];
  for (let i = 0, d = start; d <= today; i++, d = addDays(d, 1)) {
    const p = pts.get(d) || 0;
    eng += (p - eng) / ENGINE_T; fat += (p - fat) / FATIGUE_T;
    if (i >= warm) past.push({ date: d, engine: Math.round(eng * 7), tank: tankOf(eng, fat) });
  }
  const now = past[past.length - 1];
  const ago = past[Math.max(0, past.length - 29)];
  // The forecast: the planned sessions not yet done, as if run as written.
  const ahead = [];
  const race = st.plan?.weeks?.length ? st.plan.weeks[st.plan.weeks.length - 1].sessions.map(s => s.date).sort().pop() : null;
  if (race && race > today) {
    const planned = new Map();
    for (const w of st.plan.weeks) for (const s of w.sessions) if (s.date > today && !s.done && !s.skipped) planned.set(s.date, (planned.get(s.date) || 0) + plannedEffort(s));
    let e = eng, f = fat;
    for (let d = addDays(today, 1); d <= race; d = addDays(d, 1)) {
      const p = planned.get(d) || 0;
      e += (p - e) / ENGINE_T; f += (p - f) / FATIGUE_T;
      ahead.push({ date: d, engine: Math.round(e * 7), tank: tankOf(e, f) });
    }
  }
  const first = past.find(x => x.engine > 0);
  return {
    past, ahead, race,
    engine: now?.engine ?? 0, tank: now?.tank ?? null,
    change: now && ago ? now.engine - ago.engine : 0,
    since: first ? { date: first.date, engine: first.engine } : null,
    raceDay: ahead.length ? ahead[ahead.length - 1] : null,
    peak: ahead.length ? ahead.reduce((a, x) => (x.engine > a.engine ? x : a), ahead[0]) : null,
  };
}

/** Words for the tank. */
export const tankWords = t => (t == null ? 'Not enough runs yet' : t >= 70 ? 'Fresh' : t >= 45 ? 'Ready' : t >= 25 ? 'Tired but training' : 'Running on empty');

// ---------------------------------------------------------------- past you
/** Each month's easy runs on a route, and how far ahead today's you would finish
 *  against each earlier month, at the same easy effort. `runs` are the runs on the
 *  route, oldest first, each with `hard` set. */
export function pastYou(runs, routeM) {
  const easy = runs.filter(r => !r.hard && r.distance && r.duration);
  const by = new Map();
  for (const r of easy) { const k = r.date.slice(0, 7); by.set(k, [...(by.get(k) || []), r]); }
  const months = [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([ym, rs]) => ({
    ym, n: rs.length,
    pace: median(rs.map(r => r.duration / (r.distance / 1000))),
    hr: rs.some(r => r.avgHR) ? median(rs.filter(r => r.avgHR).map(r => r.avgHR)) : null,
    rpe: rs.some(r => r.rpe) ? median(rs.filter(r => r.rpe).map(r => r.rpe)) : null,
  }));
  if (months.length < 2) return null;
  const now = months[months.length - 1];
  const then = months.slice(0, -1).reverse().map(m => {
    const lead = Math.round((m.pace - now.pace) * routeM / 1000);
    const effort = now.hr && m.hr ? (now.hr - m.hr <= 3 ? 'at the same heart rate' : `with heart rate ${Math.round(now.hr - m.hr)} higher`)
      : now.rpe && m.rpe ? (now.rpe <= m.rpe ? 'at the same effort, by how it felt' : 'though it felt a little harder') : 'by pace alone';
    return { ...m, lead, metres: Math.round(lead / now.pace * 1000), effort };
  });
  return { now, then };
}

// ---------------------------------------------------------------- coach note
const NOTE_WORDS = {
  calm: { done: 'Counts for', over: 'It cost more than planned', under: 'It cost less than planned, which is fine', on: 'About what the session was meant to cost', next: 'Next up:', steady: 'Your week is in the steady range.', high: 'Your week is getting big: keep the next run easy.', light: 'A light week so far, and that is fine.', new: 'Still learning your normal week.' },
  direct: { done: 'Done:', over: 'Over plan', under: 'Under plan', on: 'On plan', next: 'Next:', steady: 'Week: steady.', high: 'Week: high. Next run easy.', light: 'Week: light.', new: 'Week: not enough data yet.' },
  warm: { done: 'Ticked off:', over: 'You put in more than planned', under: 'A gentler one than planned, and that still counts', on: 'Right on what the session asked for', next: 'Up next:', steady: 'Your week is right where it should be. Nice.', high: 'Big week! Be kind to your legs next run.', light: 'A light week so far, and that is completely fine.', new: 'Still getting to know your normal week.' },
};

/** Three lines about a run, from the app's own rules: what happened, what it means for
 *  the plan, one thing for next time. Works with any run, Watch or not. */
export function coachNote(run, st, { session = null, next = null, tone = 'calm', today = ymd() } = {}) {
  const W = NOTE_WORDS[tone] || NOTE_WORDS.calm;
  const ep = runEffort(run, st.profile).pts;
  const km = run.distance ? `${(run.distance / 1000).toFixed(1)} km in ${fmtTime(run.duration)}` : fmtTime(run.duration);
  const before = (st.runs || []).filter(x => x.id !== run.id && x.date < run.date && x.distance);
  const longest = run.distance && before.length >= 3 && !before.some(x => x.distance >= run.distance);
  const z = hrZones(st.profile || {});
  const zn = run.avgHR && z ? zoneOf(run.avgHR, z) : null;
  const kind = run.kind === 'race' ? 'A race' : run.kind === 'time trial' ? 'A time trial' : session ? session.title : zn ? (zn >= 4 ? 'A hard run' : zn <= 2 ? 'An easy run' : 'A steady run') : run.rpe ? (run.rpe >= 7 ? 'A hard run' : run.rpe <= 4 ? 'An easy run' : 'A steady run') : 'A run';
  const happened = `${kind}: ${km}${longest ? ', your longest yet' : ''}. ${ep} effort points.`;

  let means;
  const planned = session ? plannedEffort(session) : null;
  const week = effortVerdict(st, run.date > today ? today : run.date);
  const weekLine = W[week.level === 'too much' ? 'high' : week.level] || '';
  if (session) {
    const ratio = planned ? ep / planned : 1;
    means = `${W.done} ${session.title}. ${ratio > 1.3 ? W.over : ratio < 0.7 ? W.under : W.on}. ${weekLine}`.replace(/\.\./g, '.');
  } else means = `Not in the plan, so it adds to this week. ${weekLine}`;

  // One thing for next time: the most useful of these that applies.
  const tips = [];
  const easySession = session && !HARD_TYPES.has(session.type);
  const ec = easyCheck(run, st.profile?.vdot);
  if (easySession && zn && zn >= 3) tips.push('Slow down a touch next time: easy days are what let the hard ones work.');
  else if (easySession && !zn && ec?.verdict === 'fast') tips.push(`Even with the hills taken out that was quicker than easy (${fmtPace(ec.pace, false)} /km). Ease off next time.`);
  if (!run.rpe) tips.push('Rate how it felt, so the effort points are right' + (run.avgHR ? '.' : ': without the Watch, your rating is what counts.'));
  if (run.duration >= 60 * 60) tips.push('Take a drink on runs over an hour.');
  if (hardRun(run, session) && !run.notes) tips.push('Write one line about how the hard part felt: it helps next time.');
  const nextLine = next ? `${W.next} ${next.title}, ${fmtDate(next.date, { day: true })}.` : '';
  return [happened, means.trim(), [tips[0], nextLine].filter(Boolean).join(' ') || 'Nothing to change.'];
}

/** The question for the AI coach, when you choose the AI to write the note. */
export const coachNoteQuestion = (run, tone) => `Write a coach note about my run on ${run.date} (${run.distance ? (run.distance / 1000).toFixed(2) + ' km, ' : ''}${fmtTime(run.duration)}). Exactly three short lines, no headings or bullets: what happened, what it means for my plan, one thing for next time. Tone: ${tone}. Use only my data.`;

// ---------------------------------------------------------------- month promise
/** The promises on offer for a month (YYYY-MM), sized from the plan. A promise can
 *  never add runs: one asking for more runs than the plan has is shown but blocked. */
export function promiseOptions(st, ym) {
  const ses = (st.plan?.weeks || []).flatMap(w => w.sessions).filter(s => s.date.startsWith(ym));
  const runs = ses.filter(s => !s.noRun).length, strength = ses.filter(s => s.type === 'strength').length;
  const out = [];
  if (runs) out.push({ kind: 'runs', target: runs, title: `Do all ${runs} planned runs`, meta: 'Skipping with a reason still counts as kept: ill, injured or a lighter run' });
  if (strength) out.push({ kind: 'strength', target: strength, title: `Do all ${strength} strength sessions`, meta: 'The ones that protect your calves and knees' });
  out.push({ kind: 'easy', target: 80, title: 'Keep easy runs easy', meta: '8 in 10 easy runs in zone 1–2, or rated 4/10 or less' });
  out.push({ kind: 'rate', target: 100, title: 'Rate every run', meta: 'How it felt, 1 to 10, so effort points stay right without the Watch' });
  if (runs) out.push({ kind: 'more', target: runs + 4, title: `Run ${runs + 4} times`, meta: 'More runs than the plan has, so not on offer: the plan sets how much', blocked: true });
  return out;
}

/** How a promise is going: done so far and whether it can still be kept. */
export function promiseProgress(st, p, today = ymd()) {
  const ses = (st.plan?.weeks || []).flatMap(w => w.sessions).filter(s => s.date.startsWith(p.ym));
  const runs = (st.runs || []).filter(r => r.date.startsWith(p.ym));
  const over = today.slice(0, 7) > p.ym;
  if (p.kind === 'runs' || p.kind === 'strength') {
    const want = ses.filter(s => (p.kind === 'runs' ? !s.noRun : s.type === 'strength'));
    const kept = want.filter(s => s.done || ['ill', 'injured'].includes(s.skipped) || s.light).length;
    const missed = want.filter(s => s.date < today && !s.done && !['ill', 'injured'].includes(s.skipped) && !s.light).length;
    return { done: kept, of: want.length, frac: want.length ? kept / want.length : 0, kept: over ? missed === 0 : null, alive: missed === 0 };
  }
  const z = hrZones(st.profile || {});
  if (p.kind === 'easy') {
    const byId = new Map(ses.map(s => [s.runId, s]));
    const easy = runs.filter(r => { const s = byId.get(r.id); return s ? !HARD_TYPES.has(s.type) : r.kind !== 'race' && r.kind !== 'time trial'; });
    const ok = easy.filter(r => (r.avgHR && z ? zoneOf(r.avgHR, z) <= 2 : r.rpe ? r.rpe <= 4 : false)).length;
    const pct = easy.length ? Math.round(ok / easy.length * 100) : 0;
    return { done: ok, of: easy.length, frac: pct / 100, pct, kept: over ? pct >= 80 : null, alive: !easy.length || pct >= 80 };
  }
  if (p.kind === 'rate') {
    const rated = runs.filter(r => r.rpe).length;
    return { done: rated, of: runs.length, frac: runs.length ? rated / runs.length : 0, kept: over ? rated === runs.length : null, alive: rated === runs.length };
  }
  return { done: 0, of: 0, frac: 0, kept: null, alive: true };
}

// ---------------------------------------------------------------- strength on the leg
// Each exercise against the pain log's spots (js/pain.js), so the strength drawing and
// the pain drawing are the same leg. `core` is off the leg.
export const WORKS = {
  'Squat': ['quad', 'glute'], 'Reverse lunge': ['quad', 'glute', 'hip'], 'Glute bridge': ['glute', 'ham'],
  'Calf raise': ['calf', 'achilles'], 'Hip hinge (good morning)': ['ham', 'glute', 'back'], 'Plank': ['core'],
  'Goblet squat': ['quad', 'glute'], 'Romanian deadlift': ['ham', 'glute', 'back'], 'Bulgarian split squat': ['quad', 'glute', 'hip'],
  'Step-up': ['quad', 'glute'], 'Single-leg calf raise': ['calf', 'achilles'], 'Single-leg Romanian deadlift': ['ham', 'glute'],
  'Side plank': ['hip', 'core'], 'Pogo hops': ['calf', 'achilles', 'foot'],
};
// What a strong muscle there helps protect, in runner's terms.
export const PROTECTS = {
  calf: ['Calf strains and Achilles pain', ['achilles', 'calf', 'heel', 'shin']],
  achilles: ['The Achilles itself: tendons get stronger with slow loading', ['achilles', 'heel']],
  glute: ['Runner\u2019s knee and the IT band: strong hips keep the knee in line', ['knee', 'itb', 'hip']],
  hip: ['Hip and outside-of-thigh pain', ['hip', 'itb']],
  quad: ['The knee, which takes about three times your weight each stride', ['knee', 'quad']],
  ham: ['Hamstring strains on faster running', ['ham', 'bknee']],
  foot: ['Feet and shins: stiffer, springier lower legs', ['foot', 'shin']],
};

// Which muscles an exercise works that a sore spot also has to put up with.
const LOADED_BY = { knee: ['quad'], bknee: ['ham', 'calf'], itb: ['hip', 'quad'], groin: ['hip', 'quad'], shin: ['calf', 'foot'], ankle: ['calf', 'foot'], heel: ['calf', 'achilles', 'foot'], foot: ['calf', 'foot'], side: ['core'] };
/** Open injuries that still say "rest it": each with the exercises it takes out. Mild, tight
 *  spots (green) keep everything; so does anything not logged for 10 days. */
export function soreFor(st, date) {
  return (st.niggles || []).filter(n => !n.resolved && n.spot && painAdvice(n).level !== 'green'
    && daysBetween((n.log?.length ? n.log[n.log.length - 1].date : n.date), date) <= 10)
    .map(n => {
      const load = new Set([n.spot, ...(LOADED_BY[n.spot] || [])]);
      // Plain calf raises on flat ground are the usual rehab for these, so they stay unless it says stop.
      const rehab = painAdvice(n).level === 'amber' && ['achilles', 'calf', 'heel'].includes(n.spot) ? ['Calf raise'] : [];
      return { niggle: n, keep: rehab, out: Object.keys(WORKS).filter(e => !rehab.includes(e) && WORKS[e].some(sp => load.has(sp))) };
    });
}

/** Sets per spot for a list of exercises ({ name, sets }), e.g. "2 × 10" → 2. */
export function setsPerSpot(exercises) {
  const out = {};
  for (const e of exercises) {
    const n = parseInt(String(e.sets || '').match(/^\s*(\d+)/)?.[1] || '1', 10);
    for (const sp of WORKS[e.name] || []) out[sp] = (out[sp] || 0) + n;
  }
  return out;
}

// ---------------------------------------------------------------- route checkpoints
/** Elapsed time when a run reached `d` metres, from its samples; null without them. */
export function timeAt(run, d) {
  const s = (run.samples || []).filter(p => p.d != null && p.t != null);
  if (s.length < 3 || d > s[s.length - 1].d) return null;
  for (let i = 1; i < s.length; i++) if (s[i].d >= d) {
    const a = s[i - 1], b = s[i], f = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0;
    return a.t + f * (b.t - a.t);
  }
  return null;
}
/** Metres along a route to the point nearest `p`. */
export function along(pts, p) {
  let best = Infinity, at = 0, cum = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) cum += metres(pts[i - 1], pts[i]);
    const d = metres(pts[i], p);
    if (d < best) { best = d; at = cum; }
  }
  return Math.round(at);
}
/** You against the ghosts at each checkpoint: seconds behind (+) or ahead (−). */
export function checkpointGaps(run, ghosts, cps, routeM) {
  return cps.map(cp => {
    const at = r => timeAt(r, cp.m / routeM * (r.distance || routeM));
    const t = at(run);
    return { ...cp, t, gaps: ghosts.map(g => { const x = at(g.run); return t != null && x != null ? Math.round(t - x) : null; }) };
  }).filter(c => c.t != null);
}

/** An easy session on a saved route with checkpoints, as legs for the Watch: the Workout
 *  app buzzes at the end of each leg, and its step timer counts the leg, so each name
 *  carries how long that leg usually takes you (your typical easy run here, never your
 *  best: easy days aren't races). Null for intervals, mixed paces, or no checkpoints.
 *  `easyRuns` are earlier easy runs on the route; ones without times along the way
 *  (logged by hand) are skipped. */
export function checkpointLegs(se, rt, easyRuns, { easyPace = 390 } = {}) {
  if (!se || se.noRun || !se.mins || !rt?.m || !rt.cps?.length) return null;
  const parts = se.parts || [];
  if (!parts.length || parts.some(p => p.reps) || new Set(parts.map(p => p.pace)).size > 1 || parts[0].pace !== 'E') return null;
  const cps = rt.cps.filter(c => c.m > 50 && c.m < rt.m - 50).sort((a, b) => a.m - b.m);
  if (!cps.length) return null;
  const timed = easyRuns.filter(r => r.duration && r.distance && timeAt(r, r.distance / 2) != null).sort((a, b) => a.duration - b.duration);
  const ref = timed.length ? timed[Math.floor(timed.length / 2)] : null;
  const lapSec = ref ? ref.duration * rt.m / ref.distance : rt.m / 1000 * easyPace;
  const total = se.mins * 60;
  if (total < lapSec * 0.75) return null; // shorter than the route: you'd turn round first
  const laps = Math.max(1, Math.min(4, Math.round(total / lapSec)));
  const stops = [...cps, { name: laps > 1 ? 'Lap done' : 'Finish', m: rt.m }];
  const at = m => (ref ? timeAt(ref, m / rt.m * ref.distance) : m / rt.m * lapSec);
  const fit = (name, t) => { const tail = t != null ? ` · usually ${fmtTime(t)}` : ''; return name.slice(0, 40 - tail.length).trim() + tail; };
  let prevM = 0, prevT = 0;
  const legs = stops.map(c => {
    const t = c.m >= rt.m && ref ? ref.duration : at(c.m);
    const leg = { m: Math.round(c.m - prevM), name: fit(c.name, t != null ? Math.round(t - prevT) : null) };
    prevM = c.m; if (t != null) prevT = t;
    return leg;
  });
  const extra = Math.round(total - laps * lapSec);
  return { legs, laps, extra: extra >= 180 ? extra : 0, ref: ref ? ref.date : null };
}

/** The point `m` metres along a saved route (its points scaled to its length). */
export function pointAt(pts, m, routeM) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + metres(pts[i - 1], pts[i]));
  const want = Math.max(0, Math.min(1, m / (routeM || cum[cum.length - 1] || 1))) * cum[cum.length - 1];
  for (let i = 1; i < pts.length; i++) if (cum[i] >= want) {
    const f = cum[i] > cum[i - 1] ? (want - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0;
    return [pts[i - 1][0] + f * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + f * (pts[i][1] - pts[i - 1][1])];
  }
  return pts[pts.length - 1];
}

/** Today's checkpoints for the Watch's own run recorder: where each one is, and when your
 *  ghost reached it (hard sessions: your best hard run here; easy ones: your typical easy
 *  run, as easy days aren't races). The Watch calls out the gap as you pass. Checkpoints
 *  inside the home bubble are left out, so your front door never goes to the Watch.
 *  `runsHere` are earlier runs on the route of the same kind (hard or easy). */
export function watchRoute(rt, runsHere, { hard = false, bubble = null } = {}) {
  if (!rt?.cps?.length || !(rt.pts?.length > 1) || !rt.m) return null;
  const pool = runsHere.filter(r => r.duration && r.distance && timeAt(r, r.distance / 2) != null).sort((a, b) => a.duration - b.duration);
  const ref = pool.length ? (hard ? pool[0] : pool[Math.floor(pool.length / 2)]) : null;
  const cps = [...rt.cps].sort((a, b) => a.m - b.m).map(c => {
    const p = pointAt(rt.pts, c.m, rt.m);
    if (bubble?.r && bubble.lat != null && metres(p, [bubble.lat, bubble.lon]) < bubble.r) return null;
    const t = ref ? timeAt(ref, c.m / rt.m * ref.distance) : null;
    return { name: String(c.name).slice(0, 30), lat: +p[0].toFixed(5), lon: +p[1].toFixed(5), t: t != null ? Math.round(t) : null };
  }).filter(Boolean);
  if (!cps.length) return null;
  return { name: String(rt.name).slice(0, 30), ghost: ref ? (hard ? 'your best' : 'usual') : null,
    lapT: ref ? Math.round(ref.duration * rt.m / ref.distance) : null, cps };
}

// ---------------------------------------------------------------- a route for a session
/** Saved routes ranked by how well their usual easy time fits `mins`. Routes you have
 *  never timed use your easy pace. A route far too short or long becomes an out-and-back
 *  suggestion on it. */
export function routesFor(st, mins, runsOnRoute, { dark = false } = {}) {
  const E = st.profile?.vdot ? median(paces(st.profile.vdot).E) : 390;
  return (st.routes || []).map(rt => {
    const runs = runsOnRoute(rt).filter(r => r.duration);
    const easy = runs.filter(r => !r.hard);
    const usual = easy.length ? median(easy.map(r => r.duration / 60)) : rt.m / 1000 * E / 60;
    const darkRuns = runs.filter(r => r.start && isDark(r.start)).length;
    const fit = usual / mins;
    const how = fit > 1.25 ? { kind: 'out', turn: Math.round(mins / 2) } : fit < 0.75 ? { kind: 'laps', laps: Math.max(2, Math.round(1 / fit)) } : { kind: 'whole' };
    const score = Math.abs(Math.log(fit)) + (how.kind === 'whole' ? 0 : 0.3) - (dark ? Math.min(darkRuns, 5) * 0.08 : 0);
    return { route: rt, usual: Math.round(usual), timed: easy.length > 0, runs: runs.length, darkRuns, how, score };
  }).sort((a, b) => a.score - b.score);
}
/** Roughly dark in London: before sunrise or after sunset (a smooth fit, ±10 min). */
export function isDark(iso) {
  const d = new Date(iso);
  const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const c = Math.cos(2 * Math.PI * (doy + 10) / 365); // 1 at midwinter
  const set = 18.35 - 2.3 * c + (isBST(d) ? 1 : 0), rise = 6.1 + 2.0 * c + (isBST(d) ? 1 : 0);
  const hr = d.getHours() + d.getMinutes() / 60;
  return hr < rise || hr > set;
}
const isBST = d => { const y = d.getFullYear(), m = d.getMonth(); if (m < 2 || m > 9) return false; if (m > 2 && m < 9) return true; const last = new Date(y, m + 1, 0); const lastSun = last.getDate() - last.getDay(); return m === 2 ? d.getDate() >= lastSun : d.getDate() < lastSun; };

// ---------------------------------------------------------------- home bubble
/** A route with every point inside the bubble removed, so where you live never shows.
 *  Points inside it in the middle of a run go too. */
export function trimRoute(route, bubble) {
  if (!route?.length || !bubble?.lat || !bubble.r) return route;
  const c = [bubble.lat, bubble.lon];
  return route.filter(p => metres(p, c) > bubble.r);
}

// ---------------------------------------------------------------- your patch
// Squares about 200 m across, wherever you run.
const CELL_LAT = 0.0018, CELL_LON = 0.0029;
const cellOf = p => `${Math.floor(p[0] / CELL_LAT)},${Math.floor(p[1] / CELL_LON)}`;

/** Every square a run has passed through: how many runs, and the first date. */
export function patch(st, { bubble = null, today = ymd() } = {}) {
  const cells = new Map();
  for (const r of [...(st.runs || [])].sort((a, b) => a.date.localeCompare(b.date))) {
    const route = trimRoute(r.route, bubble);
    if (!route?.length) continue;
    const seen = new Set();
    for (const p of route) {
      const k = cellOf(p);
      if (seen.has(k)) continue;
      seen.add(k);
      const c = cells.get(k) || { n: 0, first: r.date };
      c.n++; cells.set(k, c);
    }
  }
  const month = today.slice(0, 7);
  const isNew = [...cells.values()].filter(c => c.first.startsWith(month)).length;
  // Squares next to two or more you know, that you've never run: worth a look.
  const near = new Map();
  for (const k of cells.keys()) {
    const [y, x] = k.split(',').map(Number);
    for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const kk = `${y + dy},${x + dx}`;
      if (!cells.has(kk)) near.set(kk, (near.get(kk) || 0) + 1);
    }
  }
  if (bubble?.lat) for (const k of [...near.keys()]) { const [y, x] = k.split(',').map(Number); if (metres([(y + 0.5) * CELL_LAT, (x + 0.5) * CELL_LON], [bubble.lat, bubble.lon]) <= bubble.r + 150) near.delete(k); }
  const explore = [...near.entries()].filter(([, n]) => n >= 2).map(([k]) => k);
  return { cells, isNew, explore, km2: Math.round(cells.size * 0.2 * 0.2 * 10) / 10 };
}
export const cellXY = k => k.split(',').map(Number);

// ---------------------------------------------------------------- ghost replay
/** Distance covered at time `t` (s), from samples, else from km marks; capped at the end. */
export function distAt(run, t) {
  const s = (run.samples || []).filter(p => p.d != null && p.t != null);
  if (s.length >= 3) {
    if (t >= s[s.length - 1].t) return run.distance || s[s.length - 1].d;
    for (let i = 1; i < s.length; i++) if (s[i].t >= t) { const a = s[i - 1], b = s[i], f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0; return a.d + f * (b.d - a.d); }
  }
  return Math.min(run.distance || 0, (run.distance || 0) * t / (run.duration || 1));
}

// ---------------------------------------------------------------- tune-up races
export const TUNE_UPS = [[5000, '5K'], [10000, '10K'], [16093, '10 miles']];

/** Weeks of the plan where a tune-up race of `dist` fits: in place of that week's hard
 *  session, at least 3 weeks before the race (5 for 10 miles), never in a taper or a
 *  recovery week. Each says what it replaces and what changes either side. */
export function tuneUps(st, dist, today = ymd()) {
  const weeks = st.plan?.weeks || [];
  if (!weeks.length) return [];
  const raceDate = weeks[weeks.length - 1].sessions.map(s => s.date).sort().pop();
  const gap = dist > 12000 ? 35 : 21;
  const vdot = st.profile?.vdot;
  const out = [];
  const cb = comeback(st, today); // no race until you are properly back
  weeks.forEach((w, i) => {
    if (w.monday < mondayOf(addDays(today, 7)) || w.phase === 'taper' || w.recovery) return;
    const sat = addDays(w.monday, 5);
    if (daysBetween(sat, raceDate) < gap || (cb && sat < cb.testFrom)) return;
    const hard = w.sessions.find(s => HARD_TYPES.has(s.type) && s.type !== 'race' && s.type !== 'tt' && !s.done);
    if (!hard) return;
    if (dist > 12000 && w.phase === 'base') return; // 10 miles is too long a race this early
    const satSes = w.sessions.find(s => s.date === sat && !s.noRun);
    const sun = w.sessions.find(s => s.date === addDays(sat, 1) && !s.noRun);
    const fri = w.sessions.find(s => s.date === addDays(sat, -1) && !s.noRun);
    out.push({
      week: i + 1, monday: w.monday, date: sat, replaces: hard, saturday: satSes || null,
      before: fri ? `Friday’s ${fri.title} becomes 20 min easy` : 'Rest, or 20 min easy',
      after: sun ? `Sunday’s ${sun.title} becomes ${sun.type === 'long' || sun.type === 'long_rp' ? 'an easy 30 min' : 'rest'}` : 'Rest, or an easy 20 min',
      expect: vdot ? fmtTime(predictTime(vdot, dist)) : null,
      phase: w.phase,
    });
  });
  // Middle of the build first: far enough in to tell you something, far enough from race day.
  const mid = (out.length - 1) / 2;
  return out.map((x, j) => ({ ...x, best: out.length > 2 && Math.abs(j - mid) < 1 })).slice(0, 12);
}

/** What a tune-up time says about the half: Daniels' equivalent. */
export const tuneUpTells = (dist, sec) => fmtTime(predictTime(vdotFromRace(dist, sec), 21097.5));

// ---------------------------------------------------------------- safe home
const hm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/** The texts for a parent. Ordinary messages: nothing is tracked. */
export function safeTexts(session, now = new Date(), { route = null, run = null } = {}) {
  const mins = session?.mins || 30;
  const back = new Date(now.getTime() + (mins + 15) * 60000);
  return {
    back,
    start: `Out for a run: ${session?.title || `${mins} min`}${route ? `, probably ${route}` : ''}. Leaving ${hm(now)}, back by about ${hm(back)}.`,
    home: `Home safe${run?.distance ? `: ${(run.distance / 1000).toFixed(1)} km in ${fmtTime(run.duration)}` : ''}.`,
    late: 'Running a bit later than I said, all fine. Back soon.',
  };
}

export { parseYmd };
