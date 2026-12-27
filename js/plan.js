// The plan generator. Pure rules, no AI: the same inputs always give the same
// plan. The rules and their sources are listed in README.md, section "Plan rules".
//
// Paces are stored as keys ('E', 'T', 'I', 'R', 'G' = goal race pace) and turned
// into numbers when shown, so a new time trial updates every future session.

import { addDays, parseYmd, ymd, mondayOf, daysBetween, uuid, clamp } from './util.js';

// race: the plan ends with a race. rp: which race-pace long-run ladder to use.
// weeks: default length for plans without a race date.
export const GOALS = {
  'c25k':     { label: 'Couch to 5K',   group: 'Start running', distance: 5000,    race: true,  taper: 1, peakLong: { new: 40, returning: 45, regular: 45 },     easyCap: 30, forceNew: true, blurb: 'Run/walk to running 5K non-stop. For complete beginners.' },
  'return':   { label: 'Comeback',      group: 'Start running', distance: null,    race: false, taper: 0, peakLong: { new: 40, returning: 55, regular: 65 },     easyCap: 35, weeks: 8, blurb: 'Back after a break or a niggle: all easy at first, then a little speed, then a 5K test.' },
  'fitness':  { label: 'Build a base',  group: 'Get fitter',    distance: null,    race: false, taper: 0, peakLong: { new: 45, returning: 60, regular: 75 },     easyCap: 40, weeks: 12, blurb: 'More running, mostly easy, with one light session a week. No race.' },
  'maintain': { label: 'Busy season',   group: 'Get fitter',    distance: null,    race: false, taper: 0, peakLong: { new: 30, returning: 45, regular: 60 },     easyCap: 35, weeks: 6, blurb: 'Hold your fitness through exams or a busy patch on few runs: one quality session, a steady long run.' },
  '5k':       { label: '5K',            group: 'Race',          distance: 5000,    race: true,  taper: 1, peakLong: { new: 45, returning: 60, regular: 70 },     easyCap: 35, blurb: 'Faster 5K: intervals, speed reps and tempo, monthly time trials.' },
  '10k':      { label: '10K',           group: 'Race',          distance: 10000,   race: true,  taper: 1, peakLong: { new: 60, returning: 75, regular: 85 },     easyCap: 40, blurb: 'Tempo and intervals, long run to about 75–85 min.' },
  '10mile':   { label: '10 miles',      group: 'Race',          distance: 16093,   race: true,  taper: 1, peakLong: { new: 80, returning: 90, regular: 100 },    easyCap: 40, rp: 'half', blurb: 'Threshold-heavy, with race-pace finishes on long runs.' },
  'half':     { label: 'Half marathon', group: 'Race',          distance: 21097.5, race: true,  taper: 2, peakLong: { new: 100, returning: 105, regular: 115 },   easyCap: 40, rp: 'half', blurb: 'Long run to about 1:45, race pace practised in the last 9 weeks, 2-week taper.' },
  'marathon': { label: 'Marathon',      group: 'Race',          distance: 42195,   race: true,  taper: 3, peakLong: { new: 150, returning: 160, regular: 170 },   easyCap: 50, rp: 'marathon', blurb: 'Long run to 2:30 or more, marathon-pace segments, 3-week taper.' },
  '50k':      { label: 'Ultra (50K)',   group: 'Race',          distance: 50000,   race: true,  taper: 3, peakLong: { new: 180, returning: 190, regular: 210 },   easyCap: 55, rp: 'marathon', blurb: 'Time on feet: long runs to about 3 h at race effort, fuelling practice.' },
};

// What each session is, why it's there, and how hard it should feel.
// `src` points at the evidence or the coaching convention behind it.
export const SESSION_INFO = {
  easy: { name: 'Easy run', zone: 'Zone 2', rpe: '3–4/10', feel: 'You can talk in full sentences.', why: 'Builds your heart, blood supply, tendons and bones with little fatigue. Most of your improvement comes from these.', src: 'About 80% of running time easy: Stöggl & Sperlich 2015; Silva Oliveira et al. 2024' },
  easy_strides: { name: 'Easy run + strides', zone: 'Zone 2, strides fast', rpe: '3–4/10, strides 8/10', feel: 'Easy run, then 4–6 relaxed 20-second pick-ups to about 90% speed, walking a minute between.', why: 'Strides improve form, leg speed and running economy with almost no fatigue.', src: 'Coaching convention (Daniels, Pfitzinger)' },
  long: { name: 'Long run', zone: 'Zone 2', rpe: '3–4/10', feel: 'Start slower than feels necessary.', why: 'Endurance, using fat as fuel, and getting your legs used to time on your feet.', src: 'Grows by at most 10% over your longest run in the last 30 days: Frandsen et al., BJSM 2025' },
  long_rp: { name: 'Long run with race pace', zone: 'Zone 2, then race pace', rpe: '4/10, race pace 6–7/10', feel: 'Easy for most of it, then the race-pace part on tired legs.', why: 'The most race-specific session: you learn what goal pace feels like when you are tired, and you practise fuelling.', src: 'Specificity principle; coaching convention' },
  recovery: { name: 'Recovery run', zone: 'Zone 1–2', rpe: '2–3/10', feel: 'Slower than easy. Walking breaks are fine.', why: 'Keeps blood flowing without adding fatigue.', src: 'Coaching convention' },
  runwalk: { name: 'Run/walk', zone: 'Zone 2–3 while running', rpe: '4–5/10', feel: 'Run gently, walk briskly. The walks are part of the session, not a failure.', why: 'Lets new runners build up time on their feet while bones and tendons catch up with heart and lungs.', src: 'Couch-to-5K style progression' },
  fartlek: { name: 'Fartlek', zone: 'Hard bits in Zone 4', rpe: 'Hard bits 7–8/10', feel: '"Hard" means strong, not a sprint. No pace targets.', why: 'A gentle first taste of faster running.', src: 'Coaching convention' },
  interval: { name: 'Intervals', zone: 'Zone 4–5 by the end of each rep', rpe: '8–9/10', feel: 'Hard but controlled: every rep the same speed.', why: 'Raises VO2max, your engine size. Polarised training (some hard, mostly easy) gave the biggest VO2peak gains.', src: 'Silva Oliveira et al. 2024 meta-analysis' },
  threshold: { name: 'Tempo (threshold)', zone: 'Zone 4', rpe: '7/10', feel: '"Comfortably hard": a few words, not sentences. The session people most often run too fast.', why: 'Raises your lactate threshold, the pace you can hold before fatigue builds quickly. The main driver for 10K to marathon.', src: 'Daniels T pace' },
  reps: { name: 'Speed reps', zone: 'Pace matters, not HR', rpe: '8/10', feel: 'Fast and relaxed, never gasping: the recovery is full.', why: 'Improves running economy and leg speed, so race pace feels easier.', src: 'Daniels R pace' },
  hills: { name: 'Hill strides', zone: 'Zone 2, hills fast', rpe: 'Hills 8/10', feel: 'Easy run, then 6–8 × 20 s fast uphill, walk back down.', why: 'Builds power and good form, easier on the legs than flat sprinting.', src: 'Coaching convention' },
  tt: { name: '5K time trial', zone: 'Zone 4–5', rpe: '9–10/10', feel: 'Even pace: hold back for 4 km, then go.', why: 'Measures progress and resets your training paces (the app updates them from the result).', src: 'Daniels VDOT' },
  race: { name: 'Race day', zone: 'Race effort', rpe: 'All out', feel: 'Start 5–10 s/km slower than goal pace for the first quarter.', why: 'What the plan builds towards.', src: '' },
  shakeout: { name: 'Shake-out', zone: 'Zone 1–2', rpe: '2/10', feel: 'Very short and easy, with 3 strides.', why: 'Keeps your legs loose before a race without tiring them.', src: 'Taper: cut volume, keep intensity (Bosquet et al. 2007)' },
  strength: { name: 'Strength', zone: '', rpe: 'Finish each set with 2–3 reps left', feel: 'About 20 minutes.', why: 'Strength work makes you more efficient (running economy), mainly after 10+ weeks, and helps prevent injury.', src: 'Li et al. 2022 review' },
};

export const HARD_TYPES = new Set(['fartlek', 'interval', 'threshold', 'reps', 'tt', 'race', 'long_rp']);

// ---- session builders: each returns { type, title, parts, mins, hardMins } ----
// parts: [{ label, mins?, dist?, reps?, work?, rec?, pace }]

const easyRun = (mins, strides) => ({
  type: strides ? 'easy_strides' : 'easy',
  title: strides ? `Easy ${mins} min + strides` : `Easy ${mins} min`,
  parts: [{ label: 'Easy', mins, pace: 'E' }, ...(strides ? [{ label: 'Strides', reps: 5, work: '20 s', rec: '60 s walk', pace: 'R' }] : [])],
  mins: mins + (strides ? 6 : 0), hardMins: 0,
});

const longRun = mins => ({ type: 'long', title: `Long run ${mins} min`, parts: [{ label: 'Easy', mins, pace: 'E' }], mins, hardMins: 0 });

function longRacePace(mins, seg) {
  // seg = { reps, mins } of race pace at the end of the run
  const rp = seg.reps * seg.mins + (seg.reps - 1) * 3;
  return {
    type: 'long_rp', title: `Long run ${mins} min, ${seg.reps > 1 ? `${seg.reps} × ${seg.mins}` : seg.mins} min at race pace`,
    parts: [{ label: 'Easy', mins: mins - rp, pace: 'E' }, { label: 'Race pace', reps: seg.reps, work: `${seg.mins} min`, rec: seg.reps > 1 ? '3 min easy' : null, pace: 'G' }],
    mins, hardMins: seg.reps * seg.mins,
  };
}

const runWalk = (run, walk, reps) => ({
  type: 'runwalk', title: `Run/walk ${reps} × (${run} min run, ${walk} min walk)`,
  parts: [{ label: 'Brisk walk', mins: 5 }, { label: 'Run / walk', reps, work: `${run} min run`, rec: `${walk} min walk`, pace: 'E' }, { label: 'Walk', mins: 5 }],
  mins: Math.round(10 + reps * (run + walk)), hardMins: 0,
});

const INTERVALS = [[5, 2], [6, 2], [4, 3], [5, 3], [4, 4], [6, 3], [5, 4], [6, 4]];
const THRESHOLDS = [[3, 5], [2, 8], [3, 6], [2, 10], [1, 20], [3, 8], [2, 12], [1, 25]];
const REPS = [6, 8, 8, 10, 10, 12];

function quality(kind, k) {
  if (kind === 'fartlek') {
    const n = 6 + Math.min(2, k);
    return { type: 'fartlek', title: `Fartlek ${n} × (1 min hard, 1 min easy)`, parts: [{ label: 'Easy', mins: 10, pace: 'E' }, { label: 'Fartlek', reps: n, work: '1 min hard', rec: '1 min easy', pace: 'T' }, { label: 'Easy', mins: 8, pace: 'E' }], mins: 18 + 2 * n, hardMins: n };
  }
  if (kind === 'interval') {
    const [n, m] = INTERVALS[Math.min(k, INTERVALS.length - 1)];
    const rec = m <= 2 ? 1.5 : m === 3 ? 2 : 2.5;
    return { type: 'interval', title: `Intervals ${n} × ${m} min`, parts: [{ label: 'Warm-up', mins: 10, pace: 'E' }, { label: 'Intervals', reps: n, work: `${m} min`, rec: `${rec} min jog`, pace: 'I' }, { label: 'Cool-down', mins: 10, pace: 'E' }], mins: Math.round(20 + n * m + (n - 1) * rec), hardMins: n * m };
  }
  if (kind === 'threshold') {
    const [n, m] = THRESHOLDS[Math.min(k, THRESHOLDS.length - 1)];
    return { type: 'threshold', title: n > 1 ? `Tempo ${n} × ${m} min` : `Tempo ${m} min continuous`, parts: [{ label: 'Warm-up', mins: 10, pace: 'E' }, n > 1 ? { label: 'Tempo', reps: n, work: `${m} min`, rec: '2 min jog', pace: 'T' } : { label: 'Tempo', mins: m, pace: 'T' }, { label: 'Cool-down', mins: 10, pace: 'E' }], mins: 20 + n * m + (n - 1) * 2, hardMins: n * m };
  }
  if (kind === 'reps') {
    const n = REPS[Math.min(k, REPS.length - 1)];
    return { type: 'reps', title: `Speed ${n} × 400 m`, parts: [{ label: 'Warm-up', mins: 12, pace: 'E' }, { label: 'Reps', reps: n, work: '400 m', rec: '200 m walk/jog', pace: 'R' }, { label: 'Cool-down', mins: 10, pace: 'E' }], mins: Math.round(22 + n * 3), hardMins: Math.round(n * 1.8) };
  }
  if (kind === 'hills') {
    return { type: 'hills', title: 'Easy 25 min + hill strides', parts: [{ label: 'Easy', mins: 25, pace: 'E' }, { label: 'Hill strides', reps: 7, work: '20 s uphill', rec: 'walk down' }], mins: 33, hardMins: 0 };
  }
  throw new Error('unknown session ' + kind);
}

const timeTrial = () => ({ type: 'tt', title: '5K time trial', parts: [{ label: 'Warm-up + drills', mins: 12, pace: 'E' }, { label: 'Time trial', dist: 5000, pace: 'TT' }, { label: 'Cool-down', mins: 10, pace: 'E' }], mins: 50, hardMins: 25 });

function raceSession(goal) {
  const g = GOALS[goal.type];
  return { type: 'race', title: goal.type === 'c25k' ? 'Run your first 5K' : `Race: ${g.label}`, parts: [{ label: 'Warm-up', mins: g.distance <= 10000 ? 12 : 5, pace: 'E' }, { label: 'Race', dist: g.distance, pace: 'G' }], mins: 0, hardMins: 0, race: true };
}

const raceWeekPrimer = () => ({ type: 'interval', title: 'Race-pace primer 3 × 3 min', parts: [{ label: 'Warm-up', mins: 10, pace: 'E' }, { label: 'Race pace', reps: 3, work: '3 min', rec: '2 min jog', pace: 'G' }, { label: 'Cool-down', mins: 8, pace: 'E' }], mins: 31, hardMins: 9 });

const shakeout = () => ({ type: 'shakeout', title: 'Shake-out 15 min + 3 strides', parts: [{ label: 'Easy', mins: 15, pace: 'E' }, { label: 'Strides', reps: 3, work: '15 s', rec: '60 s walk' }], mins: 17, hardMins: 0 });

function strength(weekNo, recovery) {
  const stage = weekNo <= 2 ? 0 : weekNo <= 6 ? 1 : 2;
  const routines = [
    'Bodyweight: squats, reverse lunges, glute bridges, calf raises, plank. 2 × 10–12 each.',
    'Loaded: goblet squat, reverse lunge, glute bridge, calf raise, Romanian deadlift. 3 × 8–12.',
    'Single-leg: Bulgarian split squat, step-ups, single-leg calf raise, single-leg RDL, plus pogo hops on grass. 3 × 8–12.',
  ];
  return { type: 'strength', title: recovery ? 'Strength (light)' : 'Strength', parts: [{ label: routines[stage] + (recovery ? ' Recovery week: one set less.' : '') }], mins: 20, hardMins: 0, noRun: true };
}

// Run/walk ladder for new runners: [run min, walk min, reps], one rung a week.
const RUNWALK = [[1, 1.5, 8], [1.5, 1.5, 7], [2, 1, 7], [3, 1, 6], [5, 1, 4], [8, 1, 3], [12, 1, 2]];

const dowOffset = d => (d + 6) % 7; // Mon = 0 ... Sun = 6

// ---- the generator ----
// input: { goal: {type, date, targetSec}, start, level, runDays[], longDay, qualityDay,
//          strengthDays[], currentLongest (min), typicalRun (min), runsNow (runs a week) }
//
// How the plan grows (the same rules are explained to the runner on the Plan tab):
//  1. Long run: climbs evenly from your longest recent run to the goal's peak, reached
//     the week before the taper. No single long run is more than 10% (and never more
//     than 10 min) above the longest run of the previous 4 weeks (Frandsen et al. 2025).
//  2. Easy runs: start at your normal run length, then go up 5 min at the start of each
//     new block (the week after a recovery week), up to a cap for the goal. A step waits
//     a week if it would make the week more than 20% bigger than the last full week
//     (Nielsen et al. 2014: injuries rose above about 30% a week).
//  3. Every 4th week of continuous running is a recovery week: about 75–80% of the runs.
//  4. Hard sessions: none in the base phase, then one a week (two in time-trial weeks).
//  5. Taper: volume down, a little intensity kept (Bosquet et al. 2007).
// Long runs are in whole minutes (rounding further would waste part of each 10% step);
// easy runs are always in 5-minute steps.

const niceDown = x => x < 60 ? Math.floor(x + 1e-9) : Math.floor(x / 5 + 1e-9) * 5;
const niceNear = x => x < 60 ? Math.round(x) : Math.round(x / 5) * 5;
const round5 = x => Math.round(x / 5) * 5;
const floor5 = x => Math.floor(x / 5 + 1e-9) * 5;
// An easier week that holds a time trial (added with the plan or later) explains it,
// instead of the plain lighter-week note that says there's no hard session.
const TT_WEEK = 'Lighter week with a 5K time trial instead of the long run. The other runs are short and easy, so you\u2019re fresh for one hard effort that shows how much fitter you are. It updates the paces in every session after it. The minutes look high because the trial includes a warm-up and cool-down.';
export const weekNotes = w => w.recovery && w.sessions?.some(s => s.type === 'tt')
  ? [TT_WEEK, ...(w.notes || []).filter(n => !/^(Lighter week|5K time trial in the lighter week)/.test(n))] : w.sessions?.some(s => s.eased && s.eased.before.type === 'tt')
  ? [`An easier week with no time trial: it is too soon after ${w.sessions.find(s => s.eased?.before.type === 'tt').eased.why}.`, ...(w.notes || []).filter(n => !/time trial/i.test(n))] : (w.notes || []);
export const PHASE_LABEL = { base: 'Base', build: 'Build', specific: 'Race pace', taper: 'Taper' };
export const phaseName = w => w.phaseLabel ? w.phaseLabel + (w.recovery ? ', recovery' : '') : (w.meta?.rw ? 'Run/walk' : w.meta?.hold ? 'Hold' : PHASE_LABEL[w.phase] || w.phase) + (w.recovery ? ', recovery' : '');

export function generatePlan(input) {
  const goal = input.goal, G = GOALS[goal.type];
  const warnings = [];
  const start = mondayOf(input.start || ymd());
  let raceDate = goal.date;
  if (!G.race || !raceDate) raceDate = addDays(start, 7 * (input.weeks || G.weeks || 12) - 1);
  const raceMonday = mondayOf(raceDate);
  let nWeeks = Math.floor(daysBetween(start, raceMonday) / 7) + 1;
  if (nWeeks < 1) throw new Error('The race date is before the plan would start.');
  let first = start;
  if (nWeeks > 30) { first = addDays(raceMonday, -29 * 7); nWeeks = 30; warnings.push(`Your race is more than 30 weeks away, so the plan starts on ${first}. Until then, keep running easy 3–4 times a week.`); }
  if (nWeeks < 6 && G.race) warnings.push(`Only ${nWeeks} week${nWeeks === 1 ? '' : 's'} to go: this is a short plan, so it can't build much. Keep the goal modest.`);

  const level = G.forceNew ? 'new' : (input.level || 'returning');
  const maintain = goal.type === 'maintain';
  const runDays = [...new Set(input.runDays)].sort((a, b) => dowOffset(a) - dowOffset(b));
  if (runDays.length < 2) throw new Error('Pick at least two run days.');
  const longDay = runDays.includes(input.longDay) ? input.longDay : runDays[runDays.length - 1];
  let qualityDay = runDays.includes(input.qualityDay) && input.qualityDay !== longDay ? input.qualityDay : null;
  const dist = (a, b) => Math.min(Math.abs(dowOffset(a) - dowOffset(b)), 7 - Math.abs(dowOffset(a) - dowOffset(b)));
  // Regular runners on 5+ days get two hard days: pick the pair that keeps the most rest
  // between them and the long run (at least 2 days apart).
  let secondDay = null;
  if (runDays.length >= 5 && (input.level === 'regular') && !G.forceNew) {
    let best = null;
    for (const a of runDays) for (const b of runDays) {
      if (a === longDay || b === longDay || dowOffset(a) >= dowOffset(b)) continue;
      if (qualityDay != null && a !== qualityDay && b !== qualityDay) continue;
      const g = Math.min(dist(a, longDay), dist(b, longDay), dist(a, b));
      if (g >= 2 && (!best || g > best.g)) best = { a, b, g };
    }
    if (best) {
      if (qualityDay == null || qualityDay === best.a) { qualityDay = best.a; secondDay = best.b; }
      else { secondDay = best.a; }
    }
  }
  if (qualityDay == null) {
    // Furthest run day from the long run, so the two hard days aren't back to back.
    const gap = d => Math.min(Math.abs(dowOffset(d) - dowOffset(longDay)), 7 - Math.abs(dowOffset(d) - dowOffset(longDay)));
    qualityDay = runDays.filter(d => d !== longDay).sort((a, b) => gap(b) - gap(a))[0];
  }
  // Time trial goes on the run day before the long run (but not the quality day).
  const beforeLong = [...runDays].reverse().find(d => dowOffset(d) < dowOffset(longDay) && d !== qualityDay && d !== secondDay)
    ?? runDays.find(d => d !== longDay && d !== qualityDay && d !== secondDay);
  const strengthDays = (input.strengthDays || []).filter(d => !runDays.includes(d));

  // Phases. Taper weeks include the race week.
  const taper = Math.min(G.taper, Math.max(0, nWeeks - 2));
  const train = nWeeks - taper;
  let base = goal.type === 'return' ? Math.max(3, Math.round(train * 0.4)) : maintain ? 0
    : Math.max(level === 'regular' ? 1 : 2, Math.round(train * (level === 'regular' ? 0.2 : 0.3)));
  base = Math.min(base, train);
  let build = Math.round(train * 0.35);
  if (base + build > train) build = train - base;
  if (maintain) build = train;
  const phaseOf = w => w < base ? 'base' : w < base + build ? 'build' : w < train ? (G.race ? 'specific' : 'build') : 'taper';

  // Run/walk weeks first for new runners who can't yet run 20 minutes.
  let rwStart = level === 'new' && !maintain && (input.currentLongest || 0) < 20 ? 0 : -1;
  if (rwStart === 0 && input.currentLongest >= 8) rwStart = Math.min(4, Math.floor(input.currentLongest / 4));
  const rwWeeks = rwStart >= 0 ? Math.min(nWeeks, RUNWALK.length - rwStart) : 0;
  const isRW = w => w < rwWeeks;
  // Every 4th week of continuous running is a recovery week (run/walk weeks don't count).
  const isRecovery = w => !maintain && !isRW(w) && (w - rwWeeks + 1) % 4 === 0 && w < train - 1;
  const isLoaded = w => !maintain && !isRW(w) && !isRecovery(w) && phaseOf(w) !== 'taper';
  const loadedFrom = w => { let n = 0; for (let i = w; i < train; i++) if (isLoaded(i)) n++; return Math.max(1, n); };

  // A runner whose long run is already past the goal's usual peak keeps it (up to 25% more).
  const peak = Math.max(G.peakLong[level], Math.min(input.currentLongest || 0, Math.round(G.peakLong[level] * 1.25)));
  const startLong = input.currentLongest || 20;
  const typical = clamp(Math.round(input.typicalRun || 25), 15, 200);
  // Never cut a runner's normal run to fit the goal's usual cap.
  const easyCap = Math.max(level === 'new' ? Math.min(35, G.easyCap) : G.easyCap, Math.min(60, floor5(typical)));
  // Taper (Bosquet 2007): about 40-60% less running over the taper, same speed, same number of runs.
  const TAPER_EASY = { 1: [0.6], 2: [0.65, 0.5], 3: [0.75, 0.6, 0.5] };
  const longs = [];               // long-run minutes per week, for the 4-week cap
  let lastBuildLong = startLong;  // last long run that wasn't a recovery, taper or run/walk week
  let easy = null;                // current easy-run length, set in the first continuous week
  let easyNote = null;            // why the first easy length is what it is
  let lastLoadedMins = null;      // running minutes of the last full (loaded) week
  let stepDue = false;            // an easy-run step is waiting
  const counts = { interval: 0, threshold: 0, reps: 0, fartlek: 0, long_rp: 0 };
  const lastHard = {};            // hard minutes of the last session of each kind
  let rpWeek = 0;                 // loaded race-phase weeks so far, for every-other-week race pace
  const phaseCount = {};          // hard sessions so far in each phase, for the funnel cycle
  const rpLadder = G.rp === 'marathon'
    ? [[1, 20], [1, 30], [2, 15], [1, 40], [1, 45], [2, 20], [1, 50], [1, 30]]
    : [[1, 10], [1, 15], [2, 10], [1, 20], [1, 25], [2, 15], [1, 15]];
  let peakLongReached = 0;
  const weeks = [];

  for (let w = 0; w < nWeeks; w++) {
    const monday = addDays(first, 7 * w);
    const phase = phaseOf(w);
    const recovery = isRecovery(w);
    const rw = isRW(w);
    const raceWeek = w === nWeeks - 1 && G.race;
    const taperIdx = phase === 'taper' ? w - train : -1; // 0..taper-1
    const meta = { phase, recovery, rw, hold: maintain, phaseStart: w === 0 || phaseOf(w - 1) !== phase || (rw !== isRW(w - 1)) };

    // ---- long run ----
    const prev4 = longs.slice(-4);
    const prevMax = prev4.length ? Math.max(...prev4) : startLong;
    let L;
    if (rw) {
      // The long run/walk: count its running minutes, discounted because the walks
      // make it easier than the same time running non-stop.
      const [r, , n] = RUNWALK[Math.min(rwStart + w, RUNWALK.length - 1)];
      L = r * (n + 1) * 0.8;
      lastBuildLong = Math.max(lastBuildLong, L);
    } else if (phase === 'taper') {
      const fr = taper === 3 ? [0.7, 0.5, 0.35][taperIdx] : taper === 2 ? [0.6, 0.35][taperIdx] : 0.5;
      L = Math.max(15, niceNear(peakLongReached * fr));
      meta.longWhy = `Taper: about ${Math.round(fr * 100)}% of your longest run (${peakLongReached} min), so your legs arrive at the race fresh.`;
    } else if (recovery) {
      L = Math.max(15, niceNear(lastBuildLong * 0.75));
      meta.longWhy = `Recovery week: about three-quarters of last week's ${lastBuildLong} min.`;
    } else if (maintain) {
      L = Math.max(20, niceNear(Math.min(startLong || 30, peak)));
      meta.longWhy = `A busy-season plan holds your long run at ${L} min instead of growing it, which is enough to keep your endurance.`;
    } else {
      // Whole minutes: rounding to tidier numbers would waste part of every 10% step.
      const cap = Math.max(15, Math.round(Math.min(prevMax * 1.10, prevMax + 10)));
      const rem = loadedFrom(w);
      const g = lastBuildLong >= peak ? 0 : Math.pow(peak / lastBuildLong, 1 / rem) - 1;
      L = Math.max(15, Math.min(peak, cap, Math.round(lastBuildLong * (1 + g))));
      if (L < Math.min(lastBuildLong, peak, cap)) L = Math.min(lastBuildLong, peak, cap);
      meta.longPrev = lastBuildLong; meta.longCap = cap; meta.prevMax = prevMax;
      lastBuildLong = L;
    }
    longs.push(L);
    const longMin = Math.round(L);
    if (phase !== 'taper' && !rw) peakLongReached = Math.max(peakLongReached, longMin);
    meta.long = longMin;

    // ---- easy runs ----
    let easyMin = 20;
    if (!rw) {
      if (easy == null) {
        if (rwWeeks > 0) { easy = 20; easyNote = 'Easy runs start at 20 min of non-stop running, the length you finished the run/walk weeks on.'; }
        else {
          easy = clamp(floor5(typical), 20, easyCap);
          easyNote = `Easy runs start at ${easy} min, close to your normal run of ${typical} min.`;
          const nEasy = runDays.length - 1;
          if (input.runsNow != null && input.runsNow < runDays.length) {
            // Don't let the first week be much bigger than what you do now.
            const now = Math.max(0, input.runsNow) * typical;
            const fit = floor5((now * 1.2 - longMin) / nEasy);
            if (fit < easy) {
              easy = Math.max(20, fit);
              easyNote = `Easy runs start at ${easy} min. You've been running about ${input.runsNow} time${input.runsNow === 1 ? '' : 's'} a week and this plan has ${runDays.length}, so the runs start shorter to keep the first weeks close to what your legs are used to.`;
            }
          }
          if (easy > longMin) easy = Math.max(20, floor5(longMin));
        }
        meta.easyStart = true;
      } else if (isLoaded(w) && (w > 0 && isRecovery(w - 1) || stepDue)) {
        stepDue = true;
      }
      if (recovery) easyMin = Math.max(20, round5(easy * 0.8));
      else if (phase === 'taper') easyMin = Math.max(15, round5(easy * TAPER_EASY[taper][taperIdx]));
      else easyMin = easy;
      easyMin = Math.min(easyMin, Math.max(20, niceDown(longMin)));
    }

    // ---- which hard session ----
    // General to specific ("funnel"): the build phase works on the side the race needs
    // less, the race phase on what the race needs most. Half and marathon: intervals
    // first, then threshold. 5K: threshold first, then intervals and speed.
    const FUNNEL = {
      '5k':       { build: ['threshold', 'interval'], specific: ['interval', 'reps', 'interval', 'threshold'] },
      'c25k':     { build: ['fartlek'], specific: ['fartlek'] }, // finishing a first 5K needs no tempo or intervals
      '10k':      { build: ['interval', 'threshold'], specific: ['threshold', 'interval'] },
      '10mile':   { build: ['interval', 'threshold'], specific: ['threshold', 'threshold', 'interval'] },
      'half':     { build: ['interval', 'threshold'], specific: ['threshold', 'threshold', 'interval'] },
      'marathon': { build: ['interval', 'threshold'], specific: ['threshold'] },
      '50k':      { build: ['interval', 'threshold'], specific: ['threshold'] },
    };
    const cycleFor = ph => goal.type === 'c25k' ? FUNNEL.c25k.build : level === 'new' ? ['threshold', 'interval']
      : FUNNEL[goal.type]?.[ph === 'specific' ? 'specific' : 'build'] || ['threshold', 'interval', 'fartlek'];
    const lastWeek = w === nWeeks - 1;
    // 5K time trials sit in the lighter weeks, when you're fresh enough for a fair test,
    // about once a month, never in the last 4 weeks before a race.
    const ttWeek = !rw && level !== 'new' && !maintain && (
      (goal.type === 'return' && lastWeek) ||
      (goal.type !== 'return' && recovery && w >= 3 && (phase !== 'base' || level === 'regular') && (!G.race || w < nWeeks - 4)));
    let qKind = null;
    // No hard session in the first week of non-stop running after run/walk.
    if (!rw && !recovery && phase !== 'base' && phase !== 'taper' && !(w > 0 && isRW(w - 1))) {
      if (phase === 'build' && counts.fartlek === 0 && !maintain) qKind = 'fartlek';
      else {
        const cycle = cycleFor(phase);
        qKind = cycle[(phaseCount[phase] = (phaseCount[phase] ?? -1) + 1) % cycle.length];
      }
    }

    // Sessions that don't depend on the easy length are made once, so counters move once.
    let longSession = null, qualitySession = null, quality2 = null;
    if (!rw && !raceWeek) {
      // Race pace in every other long run of the race phase, so most weeks keep one hard day.
      const rp = phase === 'specific' && !recovery && G.rp && w >= train - 9 && (rpWeek++ % 2 === 0);
      if (rp) { const [reps, mins] = rpLadder[Math.min(counts.long_rp, rpLadder.length - 1)]; counts.long_rp++; longSession = longRacePace(longMin, { reps, mins }); meta.rp = reps * mins; }
      else longSession = longRun(longMin);
    }
    if (!rw && !raceWeek) {
      if (qKind && !(ttWeek && goal.type === 'return')) {
        qualitySession = quality(qKind, counts[qKind]); counts[qKind]++;
        meta.quality = { kind: qKind, title: qualitySession.title, hard: qualitySession.hardMins, prev: lastHard[qKind] ?? null };
        lastHard[qKind] = qualitySession.hardMins;
        // Regular runners on 5+ days get a second, different session, unless the long
        // run already has race pace in it (that would make three hard days).
        if (secondDay != null && level === 'regular' && qKind !== 'fartlek' && !meta.rp) {
          const k2 = qKind === 'interval' ? 'threshold' : 'interval';
          quality2 = quality(k2, counts[k2]); counts[k2]++;
          meta.quality2 = quality2.title;
        }
      } else if (phase === 'taper') {
        qualitySession = quality('threshold', Math.max(0, counts.threshold - 3)); qualitySession.title += ' (taper: shorter)';
      }
    }

    const makeSessions = eMin => {
      const out = [];
      let strides = !rw && !ttWeek && w >= 1 && (phase === 'base' || w % 2 === 0);
      for (const d of runDays) {
        const date = addDays(monday, dowOffset(d));
        let s;
        if (raceWeek && date === raceDate) s = raceSession(goal);
        else if (raceWeek) {
          if (date > raceDate) s = { ...easyRun(20, false), type: 'recovery', title: 'Recovery 20 min' };
          else if (daysBetween(date, raceDate) === 1) s = shakeout();
          else if (d === qualityDay && level !== 'new') s = raceWeekPrimer();
          else s = { ...easyRun(eMin, false), why: 'Race week: short and easy, so you start the race fresh.' };
        } else if (rw) {
          const [r, wk, n] = RUNWALK[Math.min(rwStart + w, RUNWALK.length - 1)];
          s = runWalk(r, wk, d === longDay ? n + 1 : n);
        } else if (d === longDay && ttWeek && goal.type !== 'return') {
          // Time-trial week: no long run. On 3 run days that day is a rest day.
          if (runDays.length <= 3) continue;
          s = { ...easyRun(eMin, false), why: 'Time-trial week: a short easy run instead of the long run, so the lighter week stays light.' };
        } else if (d === longDay) s = { ...longSession };
        else if (d === qualityDay && qualitySession) s = { ...qualitySession };
        else if (d === secondDay && quality2) s = { ...quality2 };
        else if (d === beforeLong && ttWeek) s = timeTrial();
        else { s = easyRun(eMin, strides); strides = false; }
        out.push({ id: uuid(), date, done: false, skipped: false, runId: null, ...s });
      }
      return out;
    };
    const runMins = ss => ss.reduce((t, s) => t + (s.mins || 0), 0);

    // Take a waiting easy-run step if the week stays within 20% of the last full week
    // and easy runs stay at least 5 min shorter than the long run.
    let sessions;
    if (stepDue && !recovery && phase !== 'taper') {
      const next = easy + 5;
      if (next > easyCap) { meta.easyStep = 'capped'; stepDue = false; sessions = makeSessions(easyMin); }
      else if (next > longMin - 5) { meta.easyStep = 'long'; sessions = makeSessions(easyMin); }
      else {
        const tryS = makeSessions(next);
        if (lastLoadedMins && runMins(tryS) > lastLoadedMins * 1.2) { meta.easyStep = 'wait'; sessions = makeSessions(easyMin); }
        else { easy = next; easyMin = next; meta.easyStep = 'up'; stepDue = false; sessions = tryS; }
      }
    } else sessions = makeSessions(easyMin);
    meta.easy = rw ? null : easyMin;
    meta.tt = ttWeek;
    if (ttWeek && goal.type !== 'return') meta.long = null; // no long run in a time-trial week

    // A race on a non-run day still goes in.
    if (raceWeek && !sessions.some(s => s.date === raceDate)) {
      // Drop the run closest before the race, so the day before stays free.
      sessions.sort((a, b) => a.date.localeCompare(b.date));
      const before = sessions.filter(s => s.date < raceDate);
      if (before.length) sessions.splice(sessions.indexOf(before[before.length - 1]), 1);
      sessions.push({ id: uuid(), date: raceDate, done: false, skipped: false, runId: null, ...raceSession(goal) });
    }
    if (input.strength !== false) {
      for (const d of strengthDays) {
        const date = addDays(monday, dowOffset(d));
        if (raceWeek && daysBetween(date, raceDate) <= 6) continue;
        sessions.push({ id: uuid(), date, done: false, skipped: false, runId: null, ...strength(w + 1, recovery || phase === 'taper') });
      }
    }
    sessions.sort((a, b) => a.date.localeCompare(b.date));
    const runs = sessions.filter(s => !s.noRun);
    const mins = runMins(runs);
    if (isLoaded(w)) lastLoadedMins = mins;
    weeks.push({ n: w + 1, monday, phase, recovery, mins, hardMins: runs.reduce((t, s) => t + (s.hardMins || 0), 0), sessions, meta });
  }

  if (G.race && peakLongReached < peak * 0.9) {
    warnings.push(`Your long run only reaches ${peakLongReached} min before the taper (the target for this race is about ${peak} min), because it grows by at most 10% at a time. A later race, or a time goal you'd be happy to run conservatively, fits better.`);
  }
  const bigWeek = weeks.filter(w => w.phase !== 'taper').reduce((a, w) => w.mins > a.mins ? w : a, { mins: 0 });
  if (bigWeek.meta && bigWeek.meta.long / bigWeek.mins > 0.5 && G.distance >= 21000) {
    warnings.push(`In your biggest week the long run is ${Math.round(100 * bigWeek.meta.long / bigWeek.mins)}% of your running. With ${runDays.length} run days the long run carries too much of the load; an extra easy day makes it safer.`);
  }
  const total = weeks.reduce((t, w) => t + w.mins, 0), hard = weeks.reduce((t, w) => t + w.hardMins, 0);
  const plan = {
    id: uuid(), version: 2, createdAt: new Date().toISOString(), start: first, raceDate: G.race ? raceDate : null, end: addDays(first, nWeeks * 7 - 1),
    input, weeks, warnings, easyShare: total ? 1 - hard / total : 1, peakLong: peakLongReached,
  };
  explainPlan(plan, { G, level, easyCap, startLong, typical, easyNote, peak, rwWeeks, taper });
  return plan;
}

// ---- explanations: plain-English reasons for every week and every run's length ----
function explainPlan(plan, { G, level, easyCap, startLong, typical, easyNote, peak, rwWeeks, taper }) {
  const W = plan.weeks;
  const cont = W.filter(w => !w.meta.rw);
  const peakWeek = cont.find(w => w.phase !== 'taper' && w.meta.long === plan.peakLong)?.n ?? null;
  const easyVals = cont.filter(w => w.phase !== 'taper' && !w.recovery).map(w => w.meta.easy).filter(Boolean);
  const peakMins = Math.max(...W.filter(w => w.phase !== 'taper').map(w => w.mins), 1);
  const phases = [];
  for (const w of W) {
    const key = w.meta.rw ? 'runwalk' : w.phase;
    const last = phases[phases.length - 1];
    if (last && last.key === key) last.to = w.n; else phases.push({ key, from: w.n, to: w.n });
  }
  const PHASE_WHY = {
    runwalk: 'Run/walk: the running bits get longer and the walks fewer each week. Your heart and lungs adapt faster than your bones and tendons, so the walks protect them while they catch up.',
    base: 'Base: easy running and strides (plus a time trial in the lighter week). It builds your aerobic engine and gets your legs used to more running before the hard sessions start.',
    build: G.race ? `Build: a hard session each week, starting with a gentle fartlek. ${G.distance >= 16000 ? 'Mostly intervals here, which raise your top-end fitness; the race phase then switches to tempo work closer to race pace.' : G.distance <= 5000 ? 'Mostly tempo here, which builds the aerobic strength that faster 5K sessions need later.' : 'Intervals and tempo in turn.'} Everything else stays easy.` : 'Build: one harder session a week, the rest easy.',
    specific: `Race: the sessions get closer to what the race asks of you: ${G.distance >= 16000 ? 'mostly tempo (threshold) running' : G.distance <= 5000 ? 'intervals and fast reps at and above 5K pace' : 'tempo and intervals near 10K pace'}${G.rp ? ', and some long runs finish at goal race pace' : ''}.`,
    taper: 'Taper: less running but some speed kept, so fatigue clears and you race fresh. Studies find this gives the best race (Bosquet et al. 2007).',
  };
  plan.build = {
    longStart: startLong, longPeak: plan.peakLong, peakWeek, peakTarget: peak,
    easyStart: easyVals[0] ?? null, easyPeak: easyVals.length ? Math.max(...easyVals) : null, easyCap,
    weekStart: Math.round(W[0].mins), weekPeak: Math.round(peakMins),
    phases: phases.map(p => ({ ...p, label: p.key === 'runwalk' ? 'Run/walk' : PHASE_LABEL[p.key], why: PHASE_WHY[p.key] })),
  };

  let prevEasy = null;
  for (const w of W) {
    const m = w.meta, notes = [];
    if (m.phaseStart) notes.push(PHASE_WHY[m.rw ? 'runwalk' : w.phase]);
    if (m.rw) {
      const rwS = w.sessions.find(s => s.type === 'runwalk');
      if (rwS) notes.push(`This week: ${rwS.title.replace('Run/walk ', '')}. The long-day session has one extra round.`);
    } else if (w.recovery) {
      notes.push(m.long == null
        ? `Lighter week: no long run and easy runs drop to ${m.easy} min. Your body adapts during the easier week, so the next block can start higher.`
        : `Lighter week: the long run drops to ${m.long} min and easy runs to ${m.easy} min, with no hard session. Your body adapts during the easier week, so the next block can start higher.`);
    } else if (w.phase === 'taper') {
      notes.push(`About ${Math.round(100 * (1 - w.mins / peakMins))}% less running than your biggest week.`);
    } else if (m.longCap != null) {
      const d = m.long - m.longPrev;
      if (w === cont[0]) {
        notes.push(`Long run ${m.long} min. Your longest run in the last month was ${startLong} min, and one run should never be more than 10% longer than your longest recent one.`);
      } else if (d > 0) {
        notes.push(m.long >= m.longCap
          ? `Long run ${m.long} min (+${d}): the most allowed, 10% above your longest run of the last 4 weeks (${m.prevMax} min).`
          : `Long run ${m.long} min (+${d}), on an even climb to ${plan.peakLong} min in week ${peakWeek}. The 10% limit this week was ${m.longCap} min.`);
      } else if (m.long >= plan.peakLong) {
        notes.push(`Long run stays at ${m.long} min, this plan's peak. Repeating it builds endurance without adding risk.`);
      } else {
        notes.push(`Long run stays at ${m.long} min this week and goes up next week.`);
      }
    } else if (m.longWhy) notes.push(m.longWhy);
    if (m.rp) notes.push(`The long run finishes with ${m.rp} min at goal race pace, so you practise it on tired legs.`);

    if (!m.rw && w.phase !== 'taper' && !w.recovery) {
      if (m.easyStart) notes.push(easyNote);
      else if (m.easyStep === 'up') notes.push(`Easy runs +5 to ${m.easy} min. After each recovery week they go up 5 min (until ${easyCap} min). Easy running is most of your training, and doing more of it is the main way your aerobic fitness grows.`);
      else if (m.easyStep === 'wait') notes.push(`Easy runs stay at ${m.easy} min: adding 5 min this week would make the week more than 20% bigger than your last full week. They go up as soon as there's room.`);
      else if (m.easyStep === 'long') notes.push(`Easy runs stay at ${m.easy} min: they're kept at least 5 min shorter than the long run, and go up once the long run has grown.`);
      else if (m.easyStep === 'capped') notes.push(`Easy runs stay at ${m.easy} min, the most this plan uses. From here the long run and the hard sessions carry the progress.`);
      else if (prevEasy != null && m.easy === prevEasy && w.n > 1) {
        // nothing to say: same as last week
      }
    }
    if (m.quality) {
      const q = m.quality;
      notes.push(q.kind === 'fartlek' && q.prev == null
        ? `First hard session: a fartlek. "Hard" means strong, not a sprint: it's a gentle start to faster running.`
        : `Hard session: ${q.title}, ${q.hard} min of hard running${q.prev != null ? (q.hard > q.prev ? `, up from ${q.prev} last time` : q.hard === q.prev ? ', the same as last time but in a different shape' : '') : ''}.`);
    }
    if (m.quality2) notes.push(`Second hard session: ${m.quality2}. With ${plan.input.runDays.length} run days there's room for two while keeping about 80% of the running easy.`);
    if (m.tt) notes.push(w.recovery
      ? '5K time trial in the lighter week, when your legs are fresh enough for a fair test. It shows your progress and updates the paces in every session after it.'
      : 'Time trial this week: it shows your progress and updates the paces in every session after it.');
    w.notes = notes.filter(Boolean);
    if (!m.rw && m.easy != null) prevEasy = m.easy;

    // Per-session reasons for the length.
    for (const s of w.sessions) {
      if (s.why) continue;
      if (s.type === 'long' || s.type === 'long_rp') {
        if (m.longCap != null) {
          s.why = w === cont[0]
            ? `Your longest run in the last month was ${startLong} min. The safe maximum for one run is 10% more (${m.longCap} min), so this one is ${m.long} min.`
            : `Your longest run in the last 4 weeks is ${m.prevMax} min, so the safe maximum today is ${m.longCap} min (+10%). It's set to ${m.long} min, on track for ${plan.peakLong} min in week ${peakWeek}.`;
        } else s.why = m.longWhy || null;
      } else if (s.type === 'easy' || s.type === 'easy_strides') {
        s.why = w.recovery ? `Recovery week: about 80% of your usual easy run.`
          : w.phase === 'taper' ? 'Taper: about 70% of your usual easy run.'
          : `Easy runs are ${m.easy} min this week. They go up 5 min after each recovery week, up to ${easyCap} min, and always stay shorter than the long run.`;
      }
    }
  }
}

// Rebuild the plan from this week on, using what the log says you can do now.
// Past weeks (and their ticks) are kept.
export function rebuildFrom(plan, state, today = ymd()) {
  const monday = mondayOf(today);
  const runs = state.runs.filter(r => daysBetween(r.date, today) <= 30 && r.date <= today);
  const longest = runs.length ? Math.max(...runs.map(r => (r.duration || 0) / 60)) : plan.input.currentLongest;
  const typical = runs.length ? runs.reduce((t, r) => t + (r.duration || 0) / 60, 0) / runs.length : plan.input.typicalRun;
  const runsNow = runs.length ? Math.round(runs.length / (30 / 7)) : plan.input.runsNow;
  const input = { ...plan.input, start: monday, currentLongest: Math.round(longest), typicalRun: Math.round(typical), runsNow, goal: state.goal };
  const fresh = generatePlan(input);
  const kept = plan.weeks.filter(w => w.monday < monday);
  fresh.weeks.forEach((w, i) => { w.n = kept.length + i + 1; });
  fresh.weeks = [...kept, ...fresh.weeks];
  fresh.start = plan.start;
  return fresh;
}

export function allSessions(plan) { return plan ? plan.weeks.flatMap(w => w.sessions.map(s => ({ ...s, week: w }))) : []; }
// The sessions themselves, not copies: for changing them inside update().
export function planSessions(plan) { return plan ? plan.weeks.flatMap(w => w.sessions) : []; }

export function findSession(plan, id) {
  for (const w of plan?.weeks || []) for (const s of w.sessions) if (s.id === id) return { session: s, week: w };
  return null;
}

/** Does this session count towards what you were meant to do? Rest for an injury or an
 *  illness isn't a missed run, so those minutes come off the total instead of showing as
 *  not done. One you did anyway always counts. */
export const counts = s => !s.noRun && (!!s.done || (s.skipped !== 'ill' && s.skipped !== 'injured'));
export const plannedMins = w => w.sessions.filter(counts).reduce((a, s) => a + (s.mins || 0), 0);

export function sessionsOn(plan, date) {
  return (plan?.weeks || []).flatMap(w => w.sessions.filter(s => s.date === date));
}

export function weekOf(plan, date) {
  const m = mondayOf(date);
  return (plan?.weeks || []).find(w => w.monday === m) || null;
}

// Which planned run a logged run counts for. The same day first; failing that, the
// closest open run in the same week that fits it (a swapped day, a long run done on
// Sunday instead of Saturday), so the moved day doesn't show as missed.
export function matchSession(plan, run, { otherDays = true } = {}) {
  if (!plan) return null;
  const same = sessionsOn(plan, run.date).filter(s => !s.noRun && !s.runId);
  const s0 = same.find(x => !x.done) || same.find(x => x.done);
  if (s0 || !otherDays) return s0 || null;
  const w = weekOf(plan, run.date);
  const mins = (run.duration || 0) / 60;
  if (!w || !mins) return null;
  const hardRun = run.kind === 'time trial' || run.kind === 'race';
  let best = null, bestScore = Infinity;
  for (const s of w.sessions) {
    if (s.noRun || s.done || s.skipped || s.runId || s.date === run.date || !s.mins) continue;
    if (Math.abs(daysBetween(run.date, s.date)) > 2) continue; // a swap, not a different run
    if ((s.type === 'tt' || s.type === 'race') && !hardRun) continue; // an easy run is never the test
    const ratio = mins / s.mins;
    if (ratio < 0.6 || ratio > 1.7) continue; // too different to be the same run
    const score = Math.abs(daysBetween(run.date, s.date)) + 3 * Math.abs(Math.log(ratio)) + (hardRun && s.type !== 'tt' && s.type !== 'race' ? 2 : 0);
    if (score < bestScore) { best = s; bestScore = score; }
  }
  return best;
}

// Did this run do the session? Roughly: at least 3/4 of the planned time (20 of 25
// minutes passes, 13 doesn't). A test or race needs its distance instead, since the
// Watch may only have recorded the effort itself.
export function completes(run, s) {
  const dist = s.parts?.find(p => p.dist)?.dist;
  // Tests and races: the effort's distance (GPS can read ~5–10% short). Their planned
  // minutes include warm-up and cool-down, so time alone can't judge them.
  if (s.type === 'tt' || s.type === 'race') return !dist || !run.distance || run.distance >= dist * 0.9;
  if (!s.mins || !run.duration) return true; // nothing to compare
  return (run.duration || 0) / 60 >= s.mins * 0.75;
}

// Link a logged run to its planned run (see matchSession). A run that falls short is
// linked but marked partly done, not ticked.
export function autoLink(plan, run) {
  // A run recorded by Run Coach on the Watch says which session it was for.
  const named = run.planned ? findSession(plan, run.planned)?.session : null;
  const s = named && !named.noRun && (!named.runId || named.runId === run.id) ? named : matchSession(plan, run);
  if (!s) return null;
  const ok = completes(run, s);
  s.done = ok || !!s.done; s.partial = !s.done; s.runId = run.id; run.sessionId = s.id;
  // A Watch run on a test or race day is that test, so its result can update the paces.
  if (run.kind === 'run' && (s.type === 'tt' || s.type === 'race')) run.kind = s.type === 'tt' ? 'time trial' : 'race';
  return s;
}

export { parseYmd };
