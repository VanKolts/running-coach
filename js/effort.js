// Effort points: how much a run took out of you, and whether a week was too much,
// too little or about right. Run Coach's own measure.
//
// A run's points are its minutes, each weighted by how hard it was:
//   • by heart rate, from the time in each zone: zone 1 counts 1, zone 2 1.5, zone 3
//     2.5, zone 4 4, zone 5 6 (harder minutes cost disproportionately more, as in
//     Banister's and Edwards' training impulse);
//   • without heart rate, by pace against your own training paces, hills taken out;
//   • by your rating (1–10, the Borg CR-10 scale used for session RPE), weight
//     0.75 × 1.26^rating, which puts 3/10 at zone 2 and 7/10 at zone 4.
// With both heart rate and a rating, the two are averaged: heart rate is objective,
// the rating catches heat, hills, tired legs and stress.
//
// A week is judged against your last four weeks (the "acute:chronic" idea): under
// 0.8 is light, 0.8–1.3 is the steady range, over 1.5 is a jump worth easing off.

import { hrZones, zoneSeconds, zoneOf, paces } from './science.js';
import { mondayOf, addDays, daysBetween, ymd, mean } from './util.js';
import { flatPace } from './ideas.js';

export const ZONE_WEIGHT = [1, 1.5, 2.5, 4, 6];
export const rpeWeight = r => 0.75 * Math.pow(1.26, r);
export const RPE_WORDS = ['', 'Very easy', 'Easy', 'Comfortable', 'Steady', 'Somewhat hard', 'Hard', 'Very hard', 'Very, very hard', 'Close to max', 'Max effort'];

function hrPoints(run, zones) {
  if (!zones) return null;
  const zs = run.zoneSec || zoneSeconds(run.samples, zones);
  // Use the samples only if they cover the run sensibly (half to all of it, give or take).
  const cover = zs ? zs.reduce((a, b) => a + b, 0) / run.duration : 0;
  if (zs && cover > 0.5 && cover < 1.25) {
    const known = zs.reduce((a, b) => a + b, 0);
    // Scale to the whole run if some of it had no reading.
    return zs.reduce((a, s, i) => a + s / 60 * ZONE_WEIGHT[i], 0) * (run.duration / known);
  }
  if (run.avgHR) { const z = zoneOf(run.avgHR, zones); if (z != null) return run.duration / 60 * ZONE_WEIGHT[z - 1]; } // zones are numbered 1–5
  return null;
}

function pacePoints(run, vdot) {
  if (!vdot || !run.distance || !run.duration) return null;
  // Hills taken out first ("effort on the flat"), so a hilly easy run isn't scored as
  // easier than it was, nor a flat one as harder.
  const p = paces(vdot), pace = flatPace(run)?.flat ?? run.duration / (run.distance / 1000); // s/km, bigger = slower
  const eSlow = Math.max(...p.E), eFast = Math.min(...p.E);
  const w = pace >= eSlow * 1.05 ? 1 : pace >= eFast ? 1.5 : pace >= p.T * 1.04 ? 2.5 : pace >= p.I * 1.02 ? 4 : 6;
  return run.duration / 60 * w;
}

/** Effort points for one run, with what they came from. */
export function runEffort(run, profile) {
  const zones = hrZones(profile || {});
  const hr = hrPoints(run, zones);
  const pace = hr == null ? pacePoints(run, profile?.vdot) : null;
  const felt = run.rpe ? run.duration / 60 * rpeWeight(run.rpe) : null;
  const measured = hr ?? pace;
  const pts = measured != null && felt != null ? (measured + felt) / 2 : measured ?? felt ?? run.duration / 60 * 1.5;
  return { pts: Math.round(pts), from: [hr != null ? 'heart rate' : pace != null ? 'pace' : null, felt != null ? 'your rating' : null].filter(Boolean) };
}

/** What heart rate (or pace) says the run felt like on the 1–10 scale: the rating
 *  whose weight matches the measured points per minute. Null without either. */
export function estimateRpe(run, profile) {
  const zones = hrZones(profile || {});
  const m = hrPoints(run, zones) ?? pacePoints(run, profile?.vdot);
  if (m == null || !run.duration) return null;
  const w = m / (run.duration / 60);
  return Math.max(1, Math.min(10, Math.round(Math.log(w / 0.75) / Math.log(1.26))));
}

/** Planned points for a session, from its minutes and hard minutes. */
export function plannedEffort(s) {
  if (s.noRun) return s.type === 'strength' ? 25 : 0;
  const hard = s.hardMins || 0, mins = s.mins || 0;
  const w = s.type === 'tt' || s.type === 'race' ? 5 : 4;
  return Math.round((mins - hard) * 1.5 + hard * w);
}

const STRENGTH_POINTS = 25; // a 20–30 min strength session, done

/** Points per calendar week (Mondays), oldest first, for `n` weeks up to this one. */
export function weeklyEffort(st, n = 12, today = ymd()) {
  const thisMon = mondayOf(today);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const mon = addDays(thisMon, -7 * i), sun = addDays(mon, 6);
    const runs = st.runs.filter(r => r.date >= mon && r.date <= sun && r.date <= today);
    let pts = runs.reduce((a, r) => a + runEffort(r, st.profile).pts, 0);
    const w = (st.plan?.weeks || []).find(x => x.monday === mon);
    const strength = w ? w.sessions.filter(s => s.noRun && s.type === 'strength' && s.done).length : 0;
    pts += strength * STRENGTH_POINTS;
    pts += (st.cross || []).filter(c => c.date >= mon && c.date <= sun && c.date <= today).reduce((a, c) => a + (c.pts || 0), 0);
    const planned = w ? w.sessions.reduce((a, s) => a + plannedEffort(s), 0) : null;
    out.push({ mon, pts: Math.round(pts), runs: runs.length, planned });
  }
  return out;
}

/** This week against your last four: the verdict shown on the Effort tab. */
export function effortVerdict(st, today = ymd()) {
  const weeks = weeklyEffort(st, 5, today);
  const cur = weeks[weeks.length - 1], prev = weeks.slice(0, 4).filter(w => w.runs > 0);
  // The last 7 days, so a Monday doesn't always look light.
  const last7 = st.runs.filter(r => daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) < 7).reduce((a, r) => a + runEffort(r, st.profile).pts, 0)
    + (st.cross || []).filter(c => daysBetween(c.date, today) >= 0 && daysBetween(c.date, today) < 7).reduce((a, c) => a + (c.pts || 0), 0);
  if (prev.length < 2) return { cur, last7: Math.round(last7), base: null, ratio: null, level: 'new' };
  const base = mean(prev.map(w => w.pts));
  const ratio = base ? last7 / base : null;
  const level = ratio == null ? 'new' : ratio < 0.8 ? 'light' : ratio <= 1.3 ? 'steady' : ratio <= 1.5 ? 'high' : 'too much';
  return { cur, last7: Math.round(last7), base: Math.round(base), ratio, level, lo: Math.round(base * 0.8), hi: Math.round(base * 1.3) };
}
