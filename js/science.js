// The running science: fitness score, paces, zones, predictions and the
// checks the insights use. Every number here has a source in README.md.

import { painAdvice } from './pain.js';
import { mean, round, clamp, addDays, daysBetween } from './util.js';

// ---------- VDOT (Daniels & Gilbert, 1979) ----------
// Oxygen cost of running at v metres/min, and the fraction of VO2max a runner
// can hold for t minutes. VDOT = cost / fraction.
const vo2Cost = v => -4.6 + 0.182258 * v + 0.000104 * v * v;
const fracMax = t => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);

export function vdotFromRace(distanceM, timeSec) {
  if (!distanceM || !timeSec) return null;
  const t = timeSec / 60, v = distanceM / t;
  return vo2Cost(v) / fracMax(t);
}

// Speed (m/min) at which running costs `vo2` ml/kg/min.
function speedForVo2(vo2) {
  const a = 0.000104, b = 0.182258, c = -4.6 - vo2;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

// Predicted race time (s) for a distance, from a VDOT: solve vdotFromRace(d, t) = vdot.
export function predictTime(vdot, distanceM) {
  if (!vdot) return null;
  // Bounds in seconds: 2:00/km (faster than any human) to 20:00/km.
  let lo = distanceM / 500 * 60, hi = distanceM / 50 * 60;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (vdotFromRace(distanceM, mid) > vdot) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// Riegel (1977): T2 = T1 * (D2/D1)^1.06. Assumes you've trained for the longer distance.
export function riegel(d1, t1, d2, k = 1.06) { return t1 * Math.pow(d2 / d1, k); }

// Training paces, seconds per km. Easy, Threshold, Interval and Repetition are
// set as fractions of VDOT, which is how Daniels' tables are built; Marathon and
// Half are the predicted race paces.
export const PACE_FRACTIONS = { E_slow: 0.62, E_fast: 0.70, T: 0.88, I: 0.975, R: 1.05 };

export function paces(vdot) {
  if (!vdot) return null;
  const secPerKm = v => 60000 / v;
  const at = f => secPerKm(speedForVo2(f * vdot));
  return {
    E: [at(PACE_FRACTIONS.E_slow), at(PACE_FRACTIONS.E_fast)], // [slower, faster]
    M: predictTime(vdot, 42195) / 42.195,
    HM: predictTime(vdot, 21097.5) / 21.0975,
    T: at(PACE_FRACTIONS.T),
    I: at(PACE_FRACTIONS.I),
    R: at(PACE_FRACTIONS.R),
  };
}

export const PACE_NAMES = { E: 'Easy', M: 'Marathon pace', HM: 'Half marathon pace', T: 'Threshold (tempo)', I: 'Interval', R: 'Repetition', G: 'Goal race pace' };

// ---------- Heart rate ----------
// Max HR when the runner doesn't know theirs: Tanaka 2001 (208 - 0.7 x age).
// It is still an estimate with a spread of about +-10 bpm, so the app says so.
export const estimateMaxHR = age => Math.round(208 - 0.7 * age);

// Five zones on heart rate reserve (Karvonen): rest + % of (max - rest).
// Boundaries 50/60/70/80/90%, the same method Apple's automatic zones use.
export const ZONE_PCTS = [0.5, 0.6, 0.7, 0.8, 0.9];

export function hrZones(profile) {
  // Apple Fitness's own limits, read from Apple Health (iOS 27 and later), so both apps agree.
  if (profile?.zonesMode === 'apple' && profile.appleZones?.length === 4) {
    const z = hrZones({ zonesMode: 'manual', manualZones: profile.appleZones, maxHR: Math.max(profile.maxHR || 0, profile.appleZones[3] + 10) });
    z.apple = true;
    return z;
  }
  if (profile?.zonesMode === 'manual' && profile.manualZones?.length === 4) {
    // manualZones = lower bounds of zones 2..5
    const [z2, z3, z4, z5] = profile.manualZones;
    return [{ z: 1, lo: 0, hi: z2 - 1 }, { z: 2, lo: z2, hi: z3 - 1 }, { z: 3, lo: z3, hi: z4 - 1 }, { z: 4, lo: z4, hi: z5 - 1 }, { z: 5, lo: z5, hi: profile.maxHR || 230 }];
  }
  const rest = profile?.restHR, max = profile?.maxHR;
  if (!rest || !max || max <= rest) return null;
  const b = ZONE_PCTS.map(p => Math.round(rest + p * (max - rest)));
  return [
    { z: 1, lo: b[0], hi: b[1] - 1 },
    { z: 2, lo: b[1], hi: b[2] - 1 },
    { z: 3, lo: b[2], hi: b[3] - 1 },
    { z: 4, lo: b[3], hi: b[4] - 1 },
    { z: 5, lo: b[4], hi: max },
  ];
}

export function zoneOf(hr, zones) {
  if (!hr || !zones) return null;
  for (let i = zones.length - 1; i >= 0; i--) if (hr >= zones[i].lo) return zones[i].z;
  return 1;
}

// Three physiological intensity bands from the five zones:
// easy (below LT1) = Z1-2, moderate (LT1-LT2) = Z3, hard (above LT2) = Z4-5.
export const band = z => (z == null ? null : z <= 2 ? 'easy' : z === 3 ? 'moderate' : 'hard');

// Seconds in each zone from a run's samples [{t, hr}], t in seconds from start.
export function zoneSeconds(samples, zones) {
  const out = [0, 0, 0, 0, 0];
  if (!samples?.length || !zones) return null;
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i].t - samples[i - 1].t;
    const hr = samples[i].hr ?? samples[i - 1].hr;
    if (dt <= 0 || dt > 120 || !hr) continue; // ignore pauses and gaps
    out[zoneOf(hr, zones) - 1] += dt;
  }
  return out;
}

/** Seconds in each zone for a run: Apple's own count when the zones are Apple's, else from its samples. */
export function runZones(run, zones) {
  if (zones?.apple && run?.apz?.sec?.length === 5 && run.apz.sec.some(x => x > 0)) return run.apz.sec;
  return run?.zoneSec || zoneSeconds(run?.samples, zones);
}

// ---------- Run analysis ----------

// Efficiency factor: metres per minute per heartbeat-per-minute. On easy runs
// it rises as aerobic fitness improves (same HR, faster pace).
export function efficiencyFactor(run) {
  if (!run.distance || !run.duration || !run.avgHR) return null;
  return (run.distance / (run.duration / 60)) / run.avgHR;
}

// Aerobic decoupling (Friel): how much the speed:HR ratio falls from the first
// half of a steady run to the second. Under ~5% means good aerobic durability.
export function decoupling(run) {
  const s = run.samples;
  if (!s?.length || s.length < 20 || run.duration < 40 * 60) return null;
  if (s.some(p => p.d == null)) return null;
  const end = s[s.length - 1].t, half = end / 2;
  const seg = (a, b) => {
    const pts = s.filter(p => p.t >= a && p.t <= b && p.hr);
    if (pts.length < 5) return null;
    const dist = pts[pts.length - 1].d - pts[0].d, time = pts[pts.length - 1].t - pts[0].t;
    const hr = mean(pts.map(p => p.hr));
    return time > 0 && hr ? (dist / time) / hr : null;
  };
  // Skip the first 10 minutes: HR is still rising while you warm up.
  const a = seg(600, half), b = seg(half, end);
  if (!a || !b) return null;
  return (a - b) / a;
}

// Longest-run spike (Frandsen, Hulme, Nielsen et al., BJSM 2025): a run more
// than 10% longer than the longest run in the previous 30 days raises the
// injury rate. Returns { ratio, prevLongest } or null when there's no history.
export function spikeFor(run, runs) {
  const prev = runs.filter(r => r.id !== run.id && r.date < run.date && daysBetween(r.date, run.date) <= 30);
  if (!prev.length) return null;
  const metric = r => r.distance || (r.duration ? r.duration * 3 : 0); // fall back to ~3 m/s if no distance
  const longest = Math.max(...prev.map(metric));
  if (!longest) return null;
  // Rounded so that exactly 10% longer isn't flagged by floating-point noise.
  return { ratio: Math.round((metric(run) / longest - 1) * 1e4) / 1e4, prevLongest: longest };
}

export function spikeLabel(ratio) {
  if (ratio == null || ratio <= 0.10) return null;
  if (ratio <= 0.30) return { level: 'small', text: 'Small spike (10–30% longer)', risk: '+64% injury rate' };
  if (ratio <= 1.00) return { level: 'moderate', text: 'Moderate spike (30–100% longer)', risk: '+52% injury rate' };
  return { level: 'large', text: 'Large spike (over twice as long)', risk: 'more than double the injury rate' };
}

// Best VDOT from recent hard efforts (races, time trials), last `days` days.
export function bestRecentVdot(runs, today, days = 120) {
  let best = null;
  for (const r of runs) {
    if (!r.distance || !r.duration || r.distance < 1500) continue;
    if (daysBetween(r.date, today) > days) continue;
    if (!(r.kind === 'race' || r.kind === 'time trial')) continue;
    const v = vdotFromRace(r.distance, r.duration);
    if (v && (!best || v > best.vdot)) best = { vdot: v, run: r };
  }
  return best;
}

// Readiness traffic light from the last week of data. Mirrors the rules a
// coach would use: resting HR drift, soreness, sleep, pain in one spot.
export function readiness(state, today) {
  const reasons = [];
  let level = 'green';
  const bump = l => { if (l === 'red' || (l === 'amber' && level === 'green')) level = l; };
  const rhr = state.metrics.filter(m => m.kind === 'rhr');
  if (rhr.length >= 10) {
    const recent = rhr.filter(m => daysBetween(m.date, today) <= 3 && daysBetween(m.date, today) >= 0);
    const base = rhr.filter(m => daysBetween(m.date, today) > 7 && daysBetween(m.date, today) <= 42);
    const bm = mean(base.map(m => m.value)), rm = mean(recent.map(m => m.value));
    if (bm && rm) {
      const d = rm - bm;
      if (d >= 5 && recent.length >= 3) { bump('red'); reasons.push(`Resting HR ${round(d)} bpm above normal over the last few days`); }
      else if (d >= 3) { bump('amber'); reasons.push(`Resting HR ${round(d)} bpm above normal`); }
    }
  }
  // Measured sleep (from the Watch) beats a 1–5 guess when there is one for last night.
  const slept = state.metrics.find(m => m.kind === 'sleep' && m.date === today);
  if (slept && slept.value < 6) { bump('amber'); const m = Math.round(slept.value * 60); reasons.push(`Short sleep last night (${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')})`); }
  // HRV well below your own normal for a few days is a sign of fatigue or illness.
  const hrv = state.metrics.filter(m => m.kind === 'hrv');
  if (hrv.length >= 14) {
    const recent = hrv.filter(m => daysBetween(m.date, today) >= 0 && daysBetween(m.date, today) <= 2);
    const base = hrv.filter(m => daysBetween(m.date, today) > 7 && daysBetween(m.date, today) <= 42);
    const bm = mean(base.map(m => m.value)), rm = mean(recent.map(m => m.value));
    if (bm && rm && recent.length >= 2 && base.length >= 10 && rm < bm * 0.85) { bump('amber'); reasons.push(`HRV ${Math.round((1 - rm / bm) * 100)}% below your normal`); }
  }
  const lastCheck = [...state.checkins].sort((a, b) => b.date.localeCompare(a.date))[0];
  if (lastCheck && daysBetween(lastCheck.date, today) <= 1) {
    if (lastCheck.legs >= 4) { bump('amber'); reasons.push('Legs feel heavy or sore'); }
    if (lastCheck.sleep <= 2 && !slept) { bump('amber'); reasons.push('Poor sleep'); }
    if (lastCheck.stress >= 4) { bump('amber'); reasons.push('High stress'); }
  }
  // The effort check: yesterday's run felt much harder than heart rate said, and why.
  const flagged = (state.runs || []).find(r => (r.why === 'ill' || r.why === 'tired') && daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) <= 1);
  if (flagged) { bump('amber'); reasons.push(flagged.why === 'ill' ? 'Your last run felt like you were coming down with something' : 'Your last run felt harder than your heart rate said'); }
  const open = state.niggles.filter(n => !n.resolved);
  // Same rules as the pain log (pain.js), so readiness and the niggle's advice agree.
  const lv = open.map(n => ({ n, a: painAdvice(n) }));
  const worst = lv.find(x => x.a.level === 'red') || lv.find(x => x.a.level === 'amber') || lv[0];
  if (worst) {
    bump(worst.a.level === 'red' ? 'red' : 'amber');
    const w = worst.n.where ? worst.n.where[0].toUpperCase() + worst.n.where.slice(1) : 'Pain in one spot';
    reasons.push(worst.n.type === 'bone' ? 'Bone pain in one spot: no running until it\u2019s checked' : worst.a.level === 'red' ? `${w}: ${worst.a.title.toLowerCase()}` : `${w}: pain ${worst.n.pain}/10`);
  }
  return { level, reasons };
}

// Share of running time that was easy (Z1-2) vs moderate/hard, over runs.
export function intensitySplit(runs, zones) {
  let easy = 0, mod = 0, hard = 0, known = 0;
  for (const r of runs) {
    const zs = runZones(r, zones);
    if (zs) { easy += zs[0] + zs[1]; mod += zs[2]; hard += zs[3] + zs[4]; known += r.duration || 0; continue; }
    const z = zoneOf(r.avgHR, zones);
    const t = r.duration || 0;
    if (z) { const b = band(z); if (b === 'easy') easy += t; else if (b === 'moderate') mod += t; else hard += t; known += t; }
  }
  const tot = easy + mod + hard;
  return tot ? { easy: easy / tot, moderate: mod / tot, hard: hard / tot, seconds: tot } : null;
}

export const clampHR = h => clamp(h, 30, 240);
export { addDays };
