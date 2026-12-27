// Data features: each one answers a question a runner actually asks.
//   "How was my pacing?"            -> pacingAnalysis
//   "Are my watch zones right?"     -> zoneCheck
//   "How will my 5K improve?"       -> projection
//   "Could I ever run sub-X?"       -> potential
//   "What pace for my race?"        -> raceGoals (+ checkpoints)
//   "Was today just a bad day?"     -> compareRuns
//   "Should I run more often?"      -> runCountAdvice
//   "What's my history?"            -> history
// Model choices and their limits are written next to each function.

import { vdotFromRace, predictTime, riegel, hrZones, efficiencyFactor, readiness } from './science.js';
import { mean, median, round, daysBetween, addDays, ymd, fmtTime, fmtPace, fmtDate, MONTHS, parseYmd, mondayOf } from './util.js';
import { GOALS, allSessions, counts } from './plan.js';

const pace = r => (r.distance ? r.duration / (r.distance / 1000) : null);

// ---------- pacing ----------
// From per-km splits: spread, pattern, and what even pacing would likely have given.
// The saving estimate (40–80% of the summed deviation from the mean pace) is a
// rule of thumb: uneven pacing costs extra because surges above threshold are
// paid back with interest, but not all of the deviation is lost time.
export function pacingAnalysis(run) {
  const full = (run.splits || []).filter(s => s.km >= 0.99);
  if (full.length < 3) return null;
  const secs = full.map(s => s.sec);
  const avg = mean(secs);
  const dev = secs.reduce((t, s) => t + Math.abs(s - avg), 0);
  const cv = Math.sqrt(mean(secs.map(s => (s - avg) ** 2))) / avg;
  const notes = [];
  let surge = null;
  for (let i = 0; i < secs.length - 1; i++) {
    if (secs[i] < avg * 0.985 && secs[i + 1] > avg * 1.02) { surge = i; break; }
  }
  if (surge != null) notes.push(`You sped up in km ${surge + 1} (${fmtTime(secs[surge])}) and paid for it in km ${surge + 2} (${fmtTime(secs[surge + 1])}, ${Math.round(secs[surge + 1] - secs[surge])} s slower).`);
  const half = Math.floor(secs.length / 2);
  const first = mean(secs.slice(0, half)), second = mean(secs.slice(secs.length - half));
  if (second > first * 1.02) notes.push(`Positive split: the second half was ${Math.round(second - first)} s/km slower than the first.`);
  else if (second < first * 0.99) notes.push(`Negative split: you finished faster than you started, which is how most best times are run.`);
  const last = secs[secs.length - 1];
  if (last === Math.min(...secs) && last < avg * 0.98) notes.push(`Your last km was the fastest (${fmtTime(last)}): you had energy left at the end.`);
  const hr1 = full[0].hr;
  if (hr1 && run.maxHR && hr1 > run.maxHR * 0.9) notes.push(`Heart rate was already ${hr1} in km 1: the start was hard.`);
  const even = cv < 0.015;
  const saveLo = even ? 0 : Math.round(dev * 0.4), saveHi = even ? 0 : Math.round(dev * 0.8);
  const total = run.duration;
  return {
    avg, cv, even, notes, saveLo, saveHi,
    evenTime: [total - saveHi, total - saveLo],
    plan: `Next time: about ${fmtTime(avg - (saveLo + saveHi) / 2 / secs.length)} per km for the first ${secs.length - 1} km, then go all out for the last one.`,
  };
}

// ---------- zone check ----------
// If you average more in an all-out effort than your device thinks your max is,
// the max is wrong. In a 15–30 minute all-out effort most runners average about
// 95–97% of max HR, so max ≈ average / 0.96, and never below the observed peak.
export function zoneCheck(state) {
  const p = state.profile || {};
  if (p.zonesMode === 'apple' && p.appleZones) return null; // Apple sets these, so there is no max to correct
  const runs = state.runs.filter(r => r.avgHR || r.maxHR);
  if (!runs.length) return null;
  const peak = Math.max(...runs.map(r => r.maxHR || 0));
  const hardEfforts = runs.filter(r => r.avgHR && r.duration >= 12 * 60 && r.duration <= 40 * 60 && (r.kind === 'race' || r.kind === 'time trial' || (r.rpe || 0) >= 8));
  const fromAvg = hardEfforts.length ? Math.max(...hardEfforts.map(r => r.avgHR / 0.96)) : 0;
  const suggestedMax = Math.round(Math.max(peak + 1, fromAvg));
  const current = p.maxHR;
  const issues = [];
  if (current && peak > current) issues.push(`You peaked at ${peak} bpm, above the max of ${current} the zones use.`);
  const avgOver = runs.find(r => current && r.avgHR > current - 2);
  if (avgOver) issues.push(`On ${avgOver.date} you averaged ${avgOver.avgHR} bpm for the whole run, which is impossible if ${current} were your max.`);
  const fromAge = p.age ? Math.round(220 - p.age) : null;
  if (current && fromAge && Math.abs(current - fromAge) <= 1) issues.push(`Your max of ${current} matches 220 − age, an estimate that is off by 10 bpm or more for many people.`);
  const needsFix = current ? suggestedMax > current + 3 : true;
  const zonesNow = hrZones(p);
  const zonesNew = p.restHR ? hrZones({ restHR: p.restHR, maxHR: suggestedMax }) : null;
  return { peak, suggestedMax, current, issues, needsFix, zonesNow, zonesNew };
}

// Easy runs that weren't easy: planned easy/long sessions with average HR above zone 2.
export function easyTooHard(state, days = 28, today = ymd()) {
  const z = hrZones(state.profile), own = state.plan?.easyHR;
  if (!z && !own) return null;
  const cut = own ? own.max : z[1].hi;
  const easy = [];
  for (const s of allSessions(state.plan)) {
    if (!s.runId || !['easy', 'easy_strides', 'long', 'recovery'].includes(s.type)) continue;
    if (daysBetween(s.date, today) > days) continue;
    const r = state.runs.find(x => x.id === s.runId);
    if (r?.avgHR) easy.push({ r, over: r.avgHR > cut });
  }
  if (!easy.length) return null;
  return { total: easy.length, over: easy.filter(e => e.over).length, cut };
}

// ---------- projection ----------
// VDOT(t) = V0 + A(1 − e^(−t/τ)), t in weeks. Fitted to typical coached
// progressions for a returning recreational runner (RMS error about 0.4 VDOT
// against the reference curve); headroom A shrinks as you get fitter.
// It is a planning estimate, not a prediction for you: the HERITAGE study found
// individual training responses from about zero to over 50%.
export const SCENARIOS = {
  realistic: { label: 'Realistic', tau: 108, k: 0.55 },
  best: { label: 'Everything right', tau: 78, k: 0.56 },
};

export function curve(v0, weeks, sc, runsPerWeek = 4) {
  const A = Math.max(1, sc.k * (65 - v0)) * (runsPerWeek <= 3 ? 0.85 : runsPerWeek >= 6 ? 1.05 : 1);
  const tau = sc.tau * (runsPerWeek <= 3 ? 1.3 : runsPerWeek >= 5 ? 0.92 : 1);
  return v0 + A * (1 - Math.exp(-weeks / tau));
}

export const band = weeks => Math.min(3, 0.5 + 0.012 * weeks); // ± VDOT

// The starting point: the best recent all-out effort, corrected for pacing.
export function baseline(state, today = ymd()) {
  const efforts = state.runs.filter(r => r.distance >= 3000 && r.duration && (r.kind === 'race' || r.kind === 'time trial') && daysBetween(r.date, today) <= 180)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (efforts.length) {
    const r = efforts[0];
    const pa = pacingAnalysis(r);
    const t = pa && !pa.even ? r.duration - (pa.saveLo + pa.saveHi) / 2 : r.duration;
    return { vdot: vdotFromRace(r.distance, t), date: r.date, run: r, adjusted: t !== r.duration, rawVdot: vdotFromRace(r.distance, r.duration) };
  }
  if (state.profile?.vdot) return { vdot: state.profile.vdot, date: state.profile.vdotDate || today, run: null };
  return null;
}

// Share of planned runs done over the last 6 weeks (null if no plan history).
export function adherence(state, today = ymd()) {
  const past = allSessions(state.plan).filter(s => counts(s) && s.date < today && daysBetween(s.date, today) <= 42);
  if (past.length < 4) return null;
  return past.filter(s => s.done).length / past.length;
}

export function projection(state, { weeks = 78, distance = 5000, today = ymd() } = {}) {
  const b = baseline(state, today);
  if (!b) return null;
  const rpw = state.plan?.input?.runDays?.length || 4;
  const adh = adherence(state, today);
  const start = b.date;
  const pts = [];
  for (let w = 0; w <= weeks; w++) {
    const date = addDays(start, 7 * w);
    const row = { w, date };
    for (const [k, sc] of Object.entries(SCENARIOS)) {
      const v = curve(b.vdot, w, sc, rpw);
      row[k] = { vdot: v, time: predictTime(v, distance), lo: predictTime(v + band(w), distance), hi: predictTime(v - band(w), distance) };
    }
    pts.push(row);
  }
  // Every logged all-out effort after the baseline, compared with the curve.
  const tests = state.runs.filter(r => r.distance >= 3000 && (r.kind === 'race' || r.kind === 'time trial') && r.date >= start && r.id !== b.run?.id)
    .map(r => {
      const w = daysBetween(start, r.date) / 7;
      const v = vdotFromRace(r.distance, r.duration);
      const exp = curve(b.vdot, w, SCENARIOS.realistic, rpw), bestV = curve(b.vdot, w, SCENARIOS.best, rpw);
      const status = v > bestV + 0.3 ? 'ahead of everything-right' : v >= exp - band(w) * 0.5 ? (v >= exp ? 'ahead' : 'on track') : 'behind';
      return { run: r, w, vdot: v, equiv: predictTime(v, distance), expected: predictTime(exp, distance), status };
    });
  return { baseline: b, pts, tests, distance, adherence: adh, runsPerWeek: rpw };
}

// First week the curve reaches a VDOT, or null within `max` weeks.
function weeksTo(v0, target, sc, rpw, max = 520) {
  for (let w = 0; w <= max; w++) if (curve(v0, w, sc, rpw) >= target) return w;
  return null;
}

// ---------- potential ----------
// Rough guides to what each 5K level usually takes (recreational adults; the
// rulebook keeps the sources). Shown as "typically", never as a requirement.
export const LEVELS = [
  { sec: 25 * 60, runs: '3–4', km: '15–25', long: '45–60 min' },
  { sec: 22 * 60, runs: '4–5', km: '25–40', long: '60–75 min' },
  { sec: 20 * 60, runs: '5–6', km: '40–50', long: '70–80 min' },
  { sec: 18 * 60, runs: '6–7', km: '60–80', long: '80–100 min' },
  { sec: 17 * 60, runs: '6–7+', km: '80–100+', long: '90–110 min' },
];

export function potential(state, targetSec, distance = 5000, today = ymd()) {
  const b = baseline(state, today);
  if (!b) return null;
  const need = vdotFromRace(distance, targetSec);
  const gap = need / b.vdot - 1;
  const rpw = state.plan?.input?.runDays?.length || 4;
  const wR = weeksTo(b.vdot, need, SCENARIOS.realistic, rpw);
  const wB = weeksTo(b.vdot, need, SCENARIOS.best, Math.max(rpw, 5));
  // How the gap compares with the model's total headroom.
  const head = SCENARIOS.best.k * (65 - b.vdot);
  const frac = (need - b.vdot) / head;
  const odds = need <= b.vdot ? 'already there on paper: run it' : frac < 0.25 ? 'very likely' : frac < 0.5 ? 'likely' : frac < 0.75 ? 'possible' : frac < 0.95 ? 'a long shot' : 'beyond what the model can see';
  const lvl = LEVELS.find(l => targetSec >= l.sec * (distance / 5000)) || LEVELS[LEVELS.length - 1];
  return {
    need, now: b.vdot, gap, odds,
    realistic: wR == null ? null : addDays(b.date, wR * 7),
    best: wB == null ? null : addDays(b.date, wB * 7),
    level: distance === 5000 ? lvl : null,
    baseline: b,
  };
}

// "Is it possible by date D?" — how far the everything-right curve gets by then.
export function byDate(state, targetSec, date, distance = 5000) {
  const b = baseline(state);
  if (!b) return null;
  const w = Math.max(0, daysBetween(b.date, date) / 7);
  const rpw = Math.max(5, state.plan?.input?.runDays?.length || 4);
  const vBest = curve(b.vdot, w, SCENARIOS.best, rpw), vReal = curve(b.vdot, w, SCENARIOS.realistic, rpw);
  const need = vdotFromRace(distance, targetSec);
  const sd = band(w); // treat the band as about 1 SD of individual response
  const z = (need - vBest) / sd;
  // Normal tail probability (Abramowitz–Stegun approximation).
  const pz = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? p : 1 - p; };
  return { weeks: w, bestTime: predictTime(vBest, distance), realTime: predictTime(vReal, distance), chance: pz(z), need };
}

// ---------- race goals ----------
// A/B/C goals for a race from the projection at race day, with checkpoints:
// the 5K time trial result at each test date that keeps each goal on track.
export function raceGoals(state, today = ymd()) {
  const g = state.goal;
  if (!g || !GOALS[g.type]?.race || !g.date) return null;
  const D = GOALS[g.type].distance;
  const b = baseline(state, today);
  if (!b) return null;
  const rpw = state.plan?.input?.runDays?.length || 4;
  const w = Math.max(0, daysBetween(b.date, g.date) / 7);
  const vR = curve(b.vdot, w, SCENARIOS.realistic, rpw), vB = curve(b.vdot, w, SCENARIOS.best, rpw);
  // First attempts at long distances usually come out slower than equivalent-
  // performance predictions: about 2% for a half, 5% for a marathon or ultra.
  const firstPenalty = D >= 40000 ? 1.05 : D >= 16000 ? 1.02 : 1;
  const A = predictTime(vB, D) * firstPenalty, B = predictTime(vR, D) * firstPenalty, C = predictTime(vR - band(w), D) * firstPenalty * 1.03;
  const now = predictTime(b.vdot, D) * firstPenalty;
  const nowRiegel = b.run ? riegel(b.run.distance, b.run.duration, D) : null;
  // Table: if your 5K is X by race day, you can expect Y.
  const table = [];
  const base5 = predictTime(b.vdot, 5000);
  for (let d = 0; d <= 4; d++) {
    const t5 = Math.round((base5 - d * 60) / 30) * 30;
    const v = vdotFromRace(5000, t5);
    table.push({ fiveK: t5, race: predictTime(v, D) * firstPenalty });
  }
  const target = g.targetSec || B;
  const tests = allSessions(state.plan).filter(s => s.type === 'tt' && s.date >= today);
  const checkpoints = tests.map(s => {
    // 5K needed at that date to be on course for the target on race day:
    // the VDOT the target needs, minus the gain the realistic curve still expects.
    const wT = daysBetween(b.date, s.date) / 7;
    const needRace = vdotFromRace(D, target / firstPenalty);
    const stillToGain = curve(b.vdot, w, SCENARIOS.realistic, rpw) - curve(b.vdot, wT, SCENARIOS.realistic, rpw);
    const v = needRace - stillToGain;
    return { date: s.date, fiveK: predictTime(v, 5000), faster: predictTime(v + 0.8, 5000), slower: predictTime(v - 0.8, 5000) };
  });
  return { D, A, B, C, now, nowRiegel, table, target, checkpoints, firstPenalty, baseline: b };
}

// ---------- compare two runs ----------
// "Was it a bad day?" Splits the difference between two similar runs into
// pacing, hills and fitness (heart rate at a given speed).
// Hills: roughly 0.6 s per metre of extra climb on a loop (rule of thumb).
export function compareRuns(a, b) {
  if (!a?.distance || !b?.distance) return null;
  const pa = pace(a), pb = pace(b);
  const out = { paceDiff: pa - pb, hrDiff: a.avgHR && b.avgHR ? a.avgHR - b.avgHR : null, reasons: [] };
  const efA = efficiencyFactor(a), efB = efficiencyFactor(b);
  if (efA && efB) {
    out.efDiff = efA / efB - 1;
    if (out.efDiff < -0.03) out.reasons.push(`Fitness: you ran ${fmtPace(pa)} at ${a.avgHR} bpm versus ${fmtPace(pb)} at ${b.avgHR} bpm, so you were working harder for less speed (${Math.round(-out.efDiff * 100)}% less speed per heartbeat).`);
    else if (out.efDiff > 0.03) out.reasons.push(`Fitness looks better: ${Math.round(out.efDiff * 100)}% more speed per heartbeat than the other run.`);
  }
  if (a.elevGain != null && b.elevGain != null) {
    const climb = a.elevGain - b.elevGain;
    if (Math.abs(climb) >= 5) out.reasons.push(`Hills: ${Math.abs(climb)} m ${climb > 0 ? 'more' : 'less'} climbing, worth roughly ${Math.round(Math.abs(climb) * 0.6 * (a.distance / 5000))} s.`);
    out.climb = climb;
  }
  const pac = pacingAnalysis(a);
  if (pac && !pac.even) out.reasons.push(`Pacing: uneven splits cost about ${pac.saveLo}–${pac.saveHi} s.`);
  const gapDays = daysBetween(b.date, a.date);
  if (gapDays > 60) out.reasons.push(`Time: ${Math.round(gapDays / 30)} months apart, so some fitness may have changed.`);
  return out;
}

// The best earlier comparable run for `run`: similar distance (±15%), an all-out effort if this one was.
export function bestComparable(run, runs) {
  const hard = r => r.kind === 'race' || r.kind === 'time trial' || (r.rpe || 0) >= 8;
  const pool = runs.filter(r => r.id !== run.id && r.distance && Math.abs(r.distance / run.distance - 1) <= 0.15 && hard(r) === hard(run));
  return pool.sort((x, y) => pace(x) - pace(y))[0] || null;
}

// ---------- how many runs a week ----------
// Add one easy run after 3 weeks of green: every planned run done, no niggles,
// readiness green. At most one change every 3 weeks.
export function runCountAdvice(state, today = ymd()) {
  const plan = state.plan;
  if (!plan || plan.custom) return null; // your own plan: the app doesn't add runs to it
  const rd = readiness(state, today);
  const thisMonday = mondayOf(today);
  const weeks = plan.weeks.filter(w => w.monday < thisMonday).slice(-3);
  const runsNow = plan.input.runDays.length;
  const lastChange = state.profile?.runCountChanged;
  if (lastChange && daysBetween(lastChange, today) < 21) return { action: 'hold', why: `You changed your runs a week on ${lastChange}. Give it 3 weeks.` };
  if (rd.level === 'red') return { action: 'drop', why: 'Readiness is red: ' + rd.reasons.join('; ') + '. Drop a run or add a rest day this week.' };
  if (weeks.length < 3) return { action: 'hold', why: 'Not enough weeks yet to judge. Keep going.' };
  const done = weeks.every(w => w.sessions.filter(s => !s.noRun).every(s => s.done || s.skipped === 'planned'));
  if (done && rd.level === 'green' && runsNow < 6) return { action: 'add', why: `Every run done for 3 weeks and readiness is green. You could add a short easy run (${runsNow} → ${runsNow + 1} a week).` };
  return { action: 'hold', why: rd.level === 'amber' ? 'One warning sign: ' + rd.reasons.join('; ') + '. Hold at ' + runsNow + ' runs.' : 'Hold: not every run was done in the last 3 weeks.' };
}

// ---------- history ----------
export function history(runs) {
  if (!runs.length) return null;
  const sorted = [...runs].sort((a, b) => a.date.localeCompare(b.date));
  const byYear = new Map();
  for (const r of sorted) {
    const y = r.date.slice(0, 4);
    const e = byYear.get(y) || { year: y, runs: 0, km: 0, sec: 0 };
    e.runs++; e.km += (r.distance || 0) / 1000; e.sec += r.duration || 0;
    byYear.set(y, e);
  }
  // Most consistent stretch: most runs in any 6-week window.
  let best = { n: 0 };
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && daysBetween(sorted[i].date, sorted[j + 1].date) < 42) j++;
    if (j - i + 1 > best.n) best = { n: j - i + 1, from: sorted[i].date, to: sorted[j].date };
  }
  // Gaps of 4+ weeks.
  const gaps = [];
  for (let i = 1; i < sorted.length; i++) {
    const d = daysBetween(sorted[i - 1].date, sorted[i].date);
    if (d >= 28) gaps.push({ from: sorted[i - 1].date, to: sorted[i].date, days: d });
  }
  const fives = sorted.filter(r => r.distance >= 4950 && r.distance <= 5300).sort((a, b) => a.duration / a.distance - b.duration / b.distance);
  const pb5 = fives[0] || null;
  const longest = [...sorted].sort((a, b) => (b.distance || 0) - (a.distance || 0))[0];
  const bestVdot = sorted.filter(r => r.distance >= 3000 && r.duration).map(r => ({ r, v: vdotFromRace(r.distance, r.duration) })).sort((a, b) => b.v - a.v)[0] || null;
  return { years: [...byYear.values()], best, gaps, pb5, longest, bestVdot, first: sorted[0].date, total: sorted.length };
}

export function monthName(s) { const d = parseYmd(s); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }

export { median, round };

// ---- trends: the last 4 weeks against the 12 before ----
export function trends(runs, today = ymd()) {
  const inWin = (r, a, b) => { const d = daysBetween(r.date, today); return d >= a && d < b; };
  // Compare with up to 12 weeks before, but only weeks since your first run: dividing by
  // weeks before you started running would make every number look like a big rise.
  const first = runs.reduce((a, r) => (!a || r.date < a ? r.date : a), null);
  if (!first) return null;
  const span = Math.min(112, daysBetween(first, today) + 1);
  const weeksB = Math.floor((span - 28) / 7);
  if (weeksB < 2) return null;
  const A = runs.filter(r => inWin(r, 0, 28)), B = runs.filter(r => inWin(r, 28, 28 + weeksB * 7));
  if (B.length < 3 || !A.length) return null;
  const P = runs.filter(r => inWin(r, 28, 56)); // the 4 weeks before, for like-for-like maxima
  const easy = rs => rs.filter(r => r.distance && r.kind !== 'race' && r.kind !== 'time trial').map(r => r.duration / (r.distance / 1000)).sort((a, b) => a - b);
  const med = xs => xs.length ? xs[Math.floor(xs.length / 2)] : null;
  const out = [
    { k: 'Runs a week', a: A.length / 4, b: B.length / weeksB, fmt: x => x.toFixed(1), higher: true },
    { k: 'Minutes a week', a: A.reduce((s, r) => s + r.duration, 0) / 60 / 4, b: B.reduce((s, r) => s + r.duration, 0) / 60 / weeksB, fmt: x => String(Math.round(x)), higher: true },
    P.length ? { k: 'Longest run', a: Math.max(...A.map(r => r.duration)) / 60, b: Math.max(...P.map(r => r.duration)) / 60, fmt: x => String(Math.round(x)), unit: 'min', higher: true, note: '4 weeks before' } : null,
  ].filter(Boolean);
  out.weeksB = weeksB;
  const ea = med(easy(A)), eb = med(easy(B));
  if (ea && eb) out.push({ k: 'Typical pace', a: ea, b: eb, fmt: x => fmtTime(x), unit: '/km', higher: false });
  return out;
}


// ---- weekly streak ----
// Weeks in a row you kept up with your running. A plan week counts when at least 80%
// of its runs are done; a week before the plan when you ran at least twice. A week
// with pain logged (a niggle open in it) or skipped as ill is frozen: it doesn't
// break the streak and doesn't add to it. This week only counts once it's earned.
export function weekStreak(st, today = ymd()) {
  const thisMon = mondayOf(today);
  const first = st.runs.reduce((a, r) => (!a || r.date < a ? r.date : a), null);
  if (!first) return { weeks: 0, best: 0, thisWeek: false };
  const planBy = new Map((st.plan?.weeks || []).map(w => [w.monday, w]));
  const planWeek = m => planBy.get(m);
  // Runs counted per week once (this used to scan every run for every week).
  const perWeek = new Map();
  for (const r of st.runs) { const k = mondayOf(r.date); perWeek.set(k, (perWeek.get(k) || 0) + 1); }
  // An open niggle freezes at most 3 weeks: one forgotten in the list mustn't pause the streak for ever.
  const frozen = m => st.niggles.some(n => n.date <= addDays(m, 6) && (n.resolved ? n.resolved >= m : m <= addDays(n.date, 21))) ||
    (planWeek(m)?.sessions || []).some(s => s.skipped === 'ill' || s.skipped === 'injured');
  const kept = m => {
    const w = planWeek(m);
    // Rest for an injury or illness isn't a missed run: only the runs you could do count,
    // and a week with a single run left is paused rather than earned.
    const runs = w ? w.sessions.filter(counts) : [];
    if (w && runs.length < 2 && w.sessions.some(s => !s.noRun && !counts(s))) return false;
    if (runs.length) return runs.filter(s => s.done).length >= Math.ceil(runs.length * 0.8);
    return (perWeek.get(m) || 0) >= 2;
  };
  // Walk back from last week; then add this week if it's already earned.
  let run = 0, best = 0, cur = null;
  const weeks = [];
  for (let m = addDays(thisMon, -7); m >= mondayOf(first); m = addDays(m, -7)) weeks.push(m);
  weeks.reverse();
  for (const m of weeks) {
    if (frozen(m) && !kept(m)) continue;
    run = kept(m) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  cur = run;
  const thisWeek = kept(thisMon);
  if (thisWeek) { cur++; best = Math.max(best, cur); }
  return { weeks: cur, best, thisWeek };
}

// ---- highlights: the two or three things worth knowing about your progress ----
// Each compares a recent window with your own earlier normal and only speaks up when
// the change is big enough to mean something.
export function highlights(st, today = ymd()) {
  const out = [];
  const age = d => daysBetween(d, today);
  const win = (xs, a, b) => xs.filter(x => age(x.date) >= a && age(x.date) < b);
  const z = hrZones(st.profile);
  // Aerobic fitness: speed per heartbeat on easy runs, last 4 weeks against the 8 before.
  const easy = st.runs.filter(r => r.avgHR && r.distance && r.duration >= 900 && r.kind !== 'race' && r.kind !== 'time trial' && (!z || r.avgHR <= z[2].hi));
  const eA = win(easy, 0, 28), eB = win(easy, 28, 84);
  if (eA.length >= 3 && eB.length >= 3) {
    const ch = mean(eA.map(efficiencyFactor)) / mean(eB.map(efficiencyFactor)) - 1;
    if (Math.abs(ch) >= 0.03) out.push({ score: 3 + Math.abs(ch) * 20, icon: 'heart', tone: ch > 0 ? 'green' : 'orange', tab: 'fitness',
      title: `Aerobic fitness ${ch > 0 ? 'up' : 'down'} ${Math.round(Math.abs(ch) * 100)}%`,
      meta: ch > 0 ? 'Faster at the same heart rate than last month' : 'Heat, tiredness or a break can do this' });
  }
  // A recent test or race.
  const test = st.runs.filter(r => (r.kind === 'time trial' || r.kind === 'race') && age(r.date) >= 0 && age(r.date) <= 14).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (test) out.push({ score: 5, icon: 'trophy', tone: 'orange', tab: 'fitness', title: `${test.kind === 'race' ? 'Race' : 'Time trial'}: ${fmtTime(test.duration)}`, meta: `${(test.distance / 1000).toFixed(2)} km, ${fmtDate(test.date, { day: true })}` });
  // Resting heart rate and sleep against your normal.
  const metric = k => st.metrics.filter(m => m.kind === k);
  const rA = win(metric('rhr'), 0, 7), rB = win(metric('rhr'), 7, 42);
  if (rA.length >= 4 && rB.length >= 10) {
    const d = mean(rA.map(m => m.value)) - mean(rB.map(m => m.value));
    if (Math.abs(d) >= 2.5) out.push({ score: 2 + Math.abs(d) / 2, icon: 'heart', tone: d < 0 ? 'green' : 'red', tab: 'health', title: `Resting heart rate ${d < 0 ? 'down' : 'up'} ${Math.round(Math.abs(d))} bpm`, meta: d < 0 ? 'Below your normal: a sign of fitness or good recovery' : 'Above your normal: tiredness, stress or illness' });
  }
  const sA = win(metric('sleep'), 0, 7), sB = win(metric('sleep'), 7, 42);
  if (sA.length >= 4 && sB.length >= 10) {
    const d = (mean(sA.map(m => m.value)) - mean(sB.map(m => m.value))) * 60;
    if (Math.abs(d) >= 30) out.push({ score: 2 + Math.abs(d) / 30, icon: 'moon', tone: d > 0 ? 'indigo' : 'orange', tab: 'health', title: `Sleeping ${Math.round(Math.abs(d))} min ${d > 0 ? 'more' : 'less'} a night`, meta: 'This week, against your normal' });
  }
  // Running time, last 4 weeks against before.
  const tr = trends(st.runs, today);
  const mins = tr?.find(t => t.k === 'Minutes a week');
  if (mins && mins.b) {
    const ch = mins.a / mins.b - 1;
    if (Math.abs(ch) >= 0.15) out.push({ score: 1.5 + Math.abs(ch) * 3, icon: 'run', tone: ch > 0 ? 'blue' : 'gray', tab: 'runs', title: `${Math.round(mins.a)} min a week`, meta: `${ch > 0 ? 'Up' : 'Down'} ${Math.round(Math.abs(ch) * 100)}% on the weeks before` });
  }
  const sk = weekStreak(st, today);
  if (sk.weeks >= 3) out.push({ score: 1 + sk.weeks / 10, icon: 'flame', tone: 'blue', tab: 'runs', title: `${sk.weeks} weeks in a row`, meta: sk.weeks >= sk.best ? 'Your best streak yet' : `Best: ${sk.best} weeks` });
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

// ---------- month recap ----------
// One month in numbers, for a private recap card: no comparison with anyone else.
// ym is 'YYYY-MM'. Returns null for a month with no runs.
export function monthRecap(st, ym) {
  const runs = st.runs.filter(r => r.date.slice(0, 7) === ym);
  if (!runs.length) return null;
  const km = runs.reduce((a, r) => a + (r.distance || 0), 0) / 1000;
  const mins = runs.reduce((a, r) => a + (r.duration || 0), 0) / 60;
  const longest = [...runs].sort((a, b) => (b.distance || 0) - (a.distance || 0) || b.duration - a.duration)[0];
  const quick = runs.filter(r => r.distance >= 4500).sort((a, b) => a.duration / a.distance - b.duration / b.distance)[0] || null;
  const days = [0, 0, 0, 0, 0, 0, 0];
  for (const r of runs) days[parseYmd(r.date).getDay()]++;
  const fav = days.indexOf(Math.max(...days));
  const today = ymd();
  const planned = allSessions(st.plan).filter(s => s.date.slice(0, 7) === ym && counts(s) && (s.date < today || s.done));
  const metric = kind => { const xs = st.metrics.filter(m => m.kind === kind && m.date.slice(0, 7) === ym).map(m => m.value); return xs.length >= 5 ? mean(xs) : null; };
  const prevYm = (() => { const d = parseYmd(ym + '-01'); d.setMonth(d.getMonth() - 1); return ymd(d).slice(0, 7); })();
  const prevRuns = st.runs.filter(r => r.date.slice(0, 7) === prevYm);
  return {
    ym, label: parseYmd(ym + '-01').toLocaleDateString('en-GB', { month: 'long' }), runs: runs.length, km, mins, longest, quick,
    favDay: days[fav] >= 2 ? fav : null,
    plan: planned.length ? { done: planned.filter(s => s.done).length, of: planned.length } : null,
    sleep: metric('sleep'), rhr: metric('rhr'),
    vsLast: prevRuns.length ? { runs: runs.length - prevRuns.length, km: km - prevRuns.reduce((a, r) => a + (r.distance || 0), 0) / 1000 } : null,
  };
}
