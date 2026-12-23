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
//          strengthDays[], currentLongest (min), typicalRun (min), hasPace (bool) }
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
  if (qualityDay == null) {
    // Furthest run day from the long run, so the two hard days aren't back to back.
    const gap = d => Math.min(Math.abs(dowOffset(d) - dowOffset(longDay)), 7 - Math.abs(dowOffset(d) - dowOffset(longDay)));
    qualityDay = runDays.filter(d => d !== longDay).sort((a, b) => gap(b) - gap(a))[0];
  }
  // Time trial goes on the run day before the long run (but not the quality day).
  const beforeLong = [...runDays].reverse().find(d => dowOffset(d) < dowOffset(longDay) && d !== qualityDay)
    ?? runDays.find(d => d !== longDay && d !== qualityDay);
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
  // Every 4th week of continuous running is a recovery week (run/walk weeks don't count).
  let contIdx = 0;
  const isRecovery = w => !maintain && rwStep < 0 && (contIdx + 1) % 4 === 0 && w < train - 1;

  // Run/walk for new runners who can't yet run 20 minutes.
  let rwStep = level === 'new' && !maintain && (input.currentLongest || 0) < 20 ? 0 : -1;
  if (rwStep === 0 && input.currentLongest >= 8) rwStep = Math.min(4, Math.floor(input.currentLongest / 4));

  const peak = G.peakLong[level];
  const longs = []; // exact long-run minutes per week (unrounded), used for the 30-day cap
  let lastBuildLong = input.currentLongest || 20; // last long run that wasn't a recovery or run/walk week
  let eWeeks = 0; // weeks of continuous running so far, for easy-run growth
  let easyBase = clamp(Math.round(input.typicalRun || 25), 20, G.easyCap);
  const easyCap = level === 'new' ? Math.min(35, G.easyCap) : G.easyCap;
  const counts = { interval: 0, threshold: 0, reps: 0, fartlek: 0, long_rp: 0 };
  const rpLadder = G.rp === 'marathon'
    ? [[1, 20], [1, 30], [2, 15], [1, 40], [1, 45], [2, 20], [1, 50], [1, 30]]
    : [[1, 10], [1, 15], [2, 10], [1, 20], [1, 25], [2, 15], [1, 15]];
  let peakLongReached = 0;
  const weeks = [];

  for (let w = 0; w < nWeeks; w++) {
    const monday = addDays(first, 7 * w);
    const phase = phaseOf(w);
    const recovery = isRecovery(w);
    const raceWeek = w === nWeeks - 1 && G.race;
    const taperIdx = phase === 'taper' ? w - train : -1; // 0..taper-1

    // Long run length. Cap: at most 10% over the longest of the last 4 weeks.
    const prev4 = longs.slice(-4);
    const prevMax = prev4.length ? Math.max(...prev4) : (input.currentLongest || 20);
    let longExact;
    if (rwStep >= 0) {
      // Run/walk week: count the running minutes of the long session, discounted
      // because the walks make it easier than the same time running non-stop.
      const [r, , n] = RUNWALK[Math.min(rwStep, RUNWALK.length - 1)];
      longExact = r * (n + 1) * 0.8;
      lastBuildLong = Math.max(lastBuildLong, longExact);
    } else if (phase === 'taper') {
      const fr = taper === 3 ? [0.75, 0.55, 0.4][taperIdx] : taper === 2 ? [0.65, 0.4][taperIdx] : 0.5;
      longExact = peakLongReached * fr;
    } else if (recovery) {
      longExact = lastBuildLong * 0.75;
    } else if (maintain) {
      // Hold the long run where it is (capped by the goal's peak), no growth.
      longExact = Math.max(20, Math.min(input.currentLongest || 30, peak));
    } else {
      // At most 10% over the longest run of the last four weeks, at most +10 min.
      longExact = Math.max(15, Math.min(prevMax * 1.10, lastBuildLong + 10, peak));
      lastBuildLong = longExact;
    }
    longs.push(longExact);
    const longMin = Math.round(longExact);
    if (phase !== 'taper' && rwStep < 0) peakLongReached = Math.max(peakLongReached, longMin);

    // Easy runs grow about a minute a week, and stay shorter than the long run.
    if (rwStep < 0 && !recovery && phase !== 'taper') eWeeks++;
    const easyRaw = Math.min(easyCap, easyBase + eWeeks * (level === 'regular' ? 1.5 : 1)) * (recovery ? 0.8 : phase === 'taper' ? 0.7 : 1);
    const easyMin = Math.round(Math.max(20, Math.min(easyRaw, longMin * 0.85)));

    // How many quality sessions, and which.
    let qKind = null;
    if (rwStep < 0 && !recovery && phase !== 'base' && phase !== 'taper') {
      if (phase === 'build' && counts.fartlek === 0 && !maintain) qKind = 'fartlek';
      else {
        const cycle = level === 'new' ? ['threshold', 'interval']
          : (goal.type === '5k' || goal.type === 'c25k') ? (phase === 'specific' ? ['interval', 'reps', 'threshold'] : ['interval', 'threshold'])
          : !G.race ? ['threshold', 'interval', 'fartlek'] : ['threshold', 'interval'];
        const done = counts.interval + counts.threshold + counts.reps + (!G.race ? Math.max(0, counts.fartlek - 1) : 0);
        qKind = cycle[done % cycle.length];
      }
    }
    const recoveryHills = recovery && rwStep < 0 && level !== 'new' && phase !== 'base' && w >= 6 && !weeks.some(x => x.sessions.some(s => s.type === 'hills'));
    const lastWeek = w === nWeeks - 1;
    const ttWeek = rwStep < 0 && level !== 'new' && !maintain && (
      (goal.type === 'return' && lastWeek) ||
      (goal.type !== 'return' && (phase === 'build' || phase === 'specific') && !recovery && w % 4 === 1 && w > 2 && w < train - 2));

    const sessions = [];
    let stridesThisWeek = rwStep < 0 && w >= 1 && (phase === 'base' || w % 2 === 0);
    for (const d of runDays) {
      const date = addDays(monday, dowOffset(d));
      let s;
      if (raceWeek && date === raceDate) s = raceSession(goal);
      else if (raceWeek) {
        if (date > raceDate) s = { ...easyRun(20, false), type: 'recovery', title: 'Recovery 20 min' };
        else if (daysBetween(date, raceDate) === 1) s = shakeout();
        else if (d === qualityDay && level !== 'new') s = raceWeekPrimer();
        else s = easyRun(Math.round(easyMin * 0.8), false);
      } else if (rwStep >= 0) {
        const [r, wk, n] = RUNWALK[Math.min(rwStep, RUNWALK.length - 1)];
        s = runWalk(r, wk, d === longDay ? n + 1 : n);
      } else if (d === longDay) {
        // No race-pace segment in a time-trial week: that would make three hard sessions.
        const rp = phase === 'specific' && !recovery && G.rp && w >= train - 9 && !ttWeek;
        if (rp) { const [reps, mins] = rpLadder[Math.min(counts.long_rp, rpLadder.length - 1)]; counts.long_rp++; s = longRacePace(longMin, { reps, mins }); }
        else s = longRun(longMin);
      } else if (d === qualityDay && qKind && !(ttWeek && goal.type === 'return')) {
        s = quality(qKind, counts[qKind]); counts[qKind]++;
      } else if (d === qualityDay && phase === 'taper') {
        s = quality('threshold', Math.max(0, counts.threshold - 2)); s.title += ' (taper: shorter)';
      } else if (d === qualityDay && recoveryHills) {
        s = quality('hills', 0);
      } else if (d === beforeLong && ttWeek) {
        s = timeTrial();
      } else {
        s = easyRun(easyMin, stridesThisWeek);
        stridesThisWeek = false;
      }
      sessions.push({ id: uuid(), date, done: false, skipped: false, runId: null, ...s });
    }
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
    weeks.push({
      n: w + 1, monday, phase, recovery,
      mins: runs.reduce((t, s) => t + (s.mins || 0), 0),
      hardMins: runs.reduce((t, s) => t + (s.hardMins || 0), 0),
      sessions,
    });
    if (rwStep < 0) contIdx++;
    if (rwStep >= 0) { rwStep++; if (rwStep >= RUNWALK.length) { rwStep = -1; easyBase = 20; lastBuildLong = Math.max(lastBuildLong, 25); } }
  }

  if (G.race && peakLongReached < peak * 0.9) {
    warnings.push(`Your long run only reaches ${peakLongReached} min before the taper (the target for this race is about ${peak} min), because it grows by at most 10% at a time. A later race, or a time goal you'd be happy to run conservatively, fits better.`);
  }
  const total = weeks.reduce((t, w) => t + w.mins, 0), hard = weeks.reduce((t, w) => t + w.hardMins, 0);
  return {
    id: uuid(), createdAt: new Date().toISOString(), start: first, raceDate: G.race ? raceDate : null, end: addDays(first, nWeeks * 7 - 1),
    input, weeks, warnings, easyShare: total ? 1 - hard / total : 1, peakLong: peakLongReached,
  };
}

// Rebuild the plan from this week on, using what the log says you can do now.
// Past weeks (and their ticks) are kept.
export function rebuildFrom(plan, state, today = ymd()) {
  const monday = mondayOf(today);
  const runs = state.runs.filter(r => daysBetween(r.date, today) <= 30 && r.date <= today);
  const longest = runs.length ? Math.max(...runs.map(r => (r.duration || 0) / 60)) : plan.input.currentLongest;
  const typical = runs.length ? runs.reduce((t, r) => t + (r.duration || 0) / 60, 0) / runs.length : plan.input.typicalRun;
  const input = { ...plan.input, start: monday, currentLongest: Math.round(longest), typicalRun: Math.round(typical), goal: state.goal };
  const fresh = generatePlan(input);
  const kept = plan.weeks.filter(w => w.monday < monday);
  fresh.weeks.forEach((w, i) => { w.n = kept.length + i + 1; });
  fresh.weeks = [...kept, ...fresh.weeks];
  fresh.start = plan.start;
  return fresh;
}

export function allSessions(plan) { return plan ? plan.weeks.flatMap(w => w.sessions.map(s => ({ ...s, week: w }))) : []; }

export function findSession(plan, id) {
  for (const w of plan?.weeks || []) for (const s of w.sessions) if (s.id === id) return { session: s, week: w };
  return null;
}

export function sessionsOn(plan, date) {
  return (plan?.weeks || []).flatMap(w => w.sessions.filter(s => s.date === date));
}

export function weekOf(plan, date) {
  const m = mondayOf(date);
  return (plan?.weeks || []).find(w => w.monday === m) || null;
}

// Link a logged run to the planned run on the same day (first not-done one).
export function autoLink(plan, run) {
  if (!plan) return null;
  const s = sessionsOn(plan, run.date).find(x => !x.noRun && !x.done);
  if (!s) return null;
  s.done = true; s.runId = run.id; run.sessionId = s.id;
  return s;
}

export { parseYmd };
