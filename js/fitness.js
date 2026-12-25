// Fitness (VDOT) from the whole run log, not one run.
//
// Three kinds of evidence, newest counting most (half-life 45 days, about the time
// fitness takes to change noticeably):
//  1. All-out efforts: races, time trials and times you entered. Daniels' VDOT from
//     each (Daniels & Gilbert 1979).
//  2. Hard runs: 3 km or more at an average of 88%+ of your maximum heart rate. Not
//     quite all-out, so each counts at 40%.
//  3. Steady runs with heart rate: the pace's oxygen cost (Daniels' cost equation)
//     against the share of heart-rate reserve used. %HRR tracks %VO2 reserve
//     (Swain & Leutholtz 1997, Med Sci Sports Exerc 29:410; ACSM's guidelines), so
//     VO2max ≈ 3.5 + (cost − 3.5) / %HRR. This is how sports watches estimate VO2max
//     from ordinary runs (Firstbeat). The median over recent runs is used, so a hilly,
//     hot or GPS-glitched run doesn't move it.
// When there are recent all-out efforts, the heart-rate estimate is calibrated to
// them (running economy differs between people); without any, it counts for less.
import { vdotFromRace } from './science.js';
import { daysBetween, ymd, fmtTime, fmtDate } from './util.js';

const HALF_LIFE = 45, WINDOW = 180, HARD_WEIGHT = 0.4;
const decay = age => Math.pow(0.5, age / HALF_LIFE);
const vo2Cost = v => -4.6 + 0.182258 * v + 0.000104 * v * v;
const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const ALL_OUT = new Set(['race', 'time trial']);

// One steady run → a VO2max estimate, or null when it can't say much.
export function steadyEstimate(r, maxHR, restHR) {
  if (!maxHR || !restHR || maxHR - restHR < 60) return null;
  if (!r.avgHR || !(r.distance >= 2500) || !(r.duration >= 15 * 60) || r.duration > 120 * 60) return null;
  if (ALL_OUT.has(r.kind)) return null;
  if (r.elevGain != null && r.elevGain / (r.distance / 1000) > 15) return null; // hilly: HR runs high
  // Uneven pacing (intervals, stops) breaks the pace–heart-rate link.
  const sp = (r.splits || []).filter(s => s.km >= 0.99 && s.sec);
  if (sp.length >= 3) {
    const xs = sp.map(s => s.sec), m = xs.reduce((a, x) => a + x, 0) / xs.length;
    const cv = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length) / m;
    if (cv > 0.08) return null;
  }
  const frac = (r.avgHR - restHR) / (maxHR - restHR);
  if (frac < 0.5 || frac > 0.92) return null;
  const v = r.distance / (r.duration / 60);
  const est = 3.5 + (vo2Cost(v) - 3.5) / frac;
  return est > 20 && est < 85 ? est : null;
}

export function fitnessEstimate(st, today = ymd()) {
  const p = st.profile || {};
  const maxHR = p.maxHR, restHR = p.restHR;
  const recent = r => { const a = daysBetween(r.date, today); return a >= 0 && a <= WINDOW; };
  const efforts = [];
  for (const r of st.runs || []) {
    if (!recent(r) || !(r.distance >= 1500) || !r.duration) continue;
    if (ALL_OUT.has(r.kind)) { const v = vdotFromRace(r.distance, r.duration); if (v > 20 && v < 85) efforts.push({ v, date: r.date, w: decay(daysBetween(r.date, today)), kind: r.kind, run: r }); }
    else if (maxHR && r.avgHR >= 0.88 * maxHR && r.distance >= 3000 && r.duration >= 600) {
      const v = vdotFromRace(r.distance, r.duration);
      if (v > 20 && v < 85) efforts.push({ v, date: r.date, w: HARD_WEIGHT * decay(daysBetween(r.date, today)), kind: 'hard run', run: r });
    }
  }
  for (const e of p.efforts || []) {
    if (!e?.date || !(e.v > 0 || (e.distance > 0 && e.sec > 0))) continue;
    const a = daysBetween(e.date, today);
    if (a < 0 || a > WINDOW || (st.runs || []).some(r => r.id === e.runId && ALL_OUT.has(r.kind))) continue;
    const v = e.v || vdotFromRace(e.distance, e.sec);
    if (v > 20 && v < 85) efforts.push({ v, date: e.date, w: decay(a), kind: 'entered', entry: e });
  }

  // Steady runs: the last 6 weeks, or 90 days if that's too few.
  const steady = days => (st.runs || []).filter(r => { const a = daysBetween(r.date, today); return a >= 0 && a <= days; })
    .map(r => ({ r, v: steadyEstimate(r, maxHR, restHR) })).filter(x => x.v);
  let hr = steady(42);
  if (hr.length < 5) hr = steady(90);
  const hrMedian = hr.length >= 3 ? median(hr.map(x => x.v)) : null;

  // Calibrate the heart-rate estimate to all-out efforts: their VDOT minus the median
  // heart-rate estimate within 4 weeks of each.
  let calib = null;
  if (maxHR && restHR) {
    const diffs = [];
    for (const e of efforts.filter(x => x.kind !== 'hard run')) {
      const near = (st.runs || []).filter(r => Math.abs(daysBetween(r.date, e.date)) <= 28).map(r => steadyEstimate(r, maxHR, restHR)).filter(Boolean);
      if (near.length >= 3) diffs.push(e.v - median(near));
    }
    if (diffs.length) calib = Math.max(-10, Math.min(10, median(diffs)));
  }

  const parts = efforts.map(e => ({ v: e.v, w: e.w }));
  let hrPart = null;
  if (hrMedian != null) {
    const v = hrMedian + (calib ?? 0);
    const w = (calib != null ? 1 : 0.35) * Math.min(1, hr.length / 8);
    hrPart = { v, w, n: hr.length, calibrated: calib != null };
    parts.push({ v, w });
  }
  const W = parts.reduce((a, x) => a + x.w, 0);
  if (!W) return null;
  const vdot = parts.reduce((a, x) => a + x.v * x.w, 0) / W;
  const spread = Math.sqrt(parts.reduce((a, x) => a + x.w * (x.v - vdot) ** 2, 0) / W);

  const allOut = efforts.filter(e => e.kind !== 'hard run'), hard = efforts.filter(e => e.kind === 'hard run');
  const logged = allOut.filter(e => e.kind !== 'entered'), typed = allOut.filter(e => e.kind === 'entered');
  const bits = [];
  if (logged.length) bits.push(`${logged.length} race${logged.length === 1 ? '' : 's'} or time trial${logged.length === 1 ? '' : 's'}`);
  if (typed.length) bits.push(`${typed.length} time${typed.length === 1 ? '' : 's'} you entered`);
  if (hard.length) bits.push(`${hard.length} hard run${hard.length === 1 ? '' : 's'}`);
  if (hrPart) bits.push(`heart rate on ${hrPart.n} steady run${hrPart.n === 1 ? '' : 's'}`);
  const summary = `${bits.join(', ').replace(/, ([^,]*)$/, ' and $1')} in the last ${hr.length && !efforts.length ? (hr.some(x => daysBetween(x.r.date, today) > 42) ? '90 days' : '6 weeks') : '6 months'}`;
  return {
    vdot, spread: Math.max(0.5, spread), summary,
    efforts: efforts.sort((a, b) => b.date.localeCompare(a.date)),
    hr: hrPart, calibrated: calib != null, calib,
    rough: !allOut.length && !hard.length,
  };
}

/** Recompute the profile's fitness from the log (call inside update()). Keeps the old
 *  value when the log has nothing to go on. Returns true if it changed. */
export function refreshFitness(x, today = ymd()) {
  if (!x.profile) return false;
  // Once: a time typed in before fitness came from the whole log isn't in the log,
  // so it joins the collection as it was. Values from runs are found again anyway.
  if (!x.profile.vdotAuto && x.profile.vdot && /entered/.test(x.profile.vdotFrom || '') && !(x.profile.efforts || []).length)
    x.profile.efforts = [{ date: x.profile.vdotDate || today, v: x.profile.vdot, note: x.profile.vdotFrom }];
  const est = fitnessEstimate(x, today);
  if (!est) return false;
  const v = Math.round(est.vdot * 10) / 10;
  const changed = v !== x.profile.vdot;
  Object.assign(x.profile, { vdot: v, vdotDate: today, vdotFrom: est.summary, vdotAuto: true, vdotSpread: Math.round(est.spread * 10) / 10 });
  return changed;
}

/** A time the runner typed in (or a run they marked as all-out) joins the collection. */
export function addEffort(x, { date, distance, sec, runId = null }) {
  x.profile.efforts = [...(x.profile.efforts || []).filter(e => !(runId && e.runId === runId) && !(e.date === date && e.distance === distance)), { date, distance, sec, runId }]
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  refreshFitness(x);
}

export const effortLabel = e => e.kind === 'entered' ? (e.entry.sec ? `${fmtTime(e.entry.sec)} for ${+(e.entry.distance / 1000).toFixed(2)} km, entered` : `Your earlier fitness figure${e.entry.note ? ` (${e.entry.note})` : ''}`) : `${e.kind === 'hard run' ? 'Hard run' : e.kind === 'race' ? 'Race' : 'Time trial'}: ${(e.run.distance / 1000).toFixed(1)} km in ${fmtTime(e.run.duration)}`;
export const effortDate = e => fmtDate(e.date, { day: true });
