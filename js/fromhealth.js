// What the app can work out from Apple Health instead of asking: age, weight, resting
// and maximum heart rate, how much you run now, and your fitness (paces) from your
// hardest recent run. Pure functions, so they are tested in scripts/test.mjs.

import { vdotFromRace, bestRecentVdot } from './science.js';
import { ymd, daysBetween, mean } from './util.js';

const median = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

export function ageFrom(birthDate, today = ymd()) {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

// Resting HR: the median of the last 7 days that have a value (one odd night doesn't move it).
export function restingHR(metrics, today = ymd()) {
  const xs = metrics.filter(m => m.kind === 'rhr' && daysBetween(m.date, today) >= 0 && daysBetween(m.date, today) <= 7).map(m => m.value);
  return xs.length ? Math.round(median(xs)) : null;
}

export function latestValue(metrics, kind, days = 60, today = ymd()) {
  const xs = metrics.filter(m => m.kind === kind && daysBetween(m.date, today) >= 0 && daysBetween(m.date, today) <= days).sort((a, b) => b.date.localeCompare(a.date));
  return xs[0] ? xs[0].value : null;
}

// Highest heart rate the Watch recorded in a run over the last year. Readings above
// 220 or from very short runs are ignored (strap or optical glitches).
export function maxHRSeen(runs, today = ymd()) {
  let best = null;
  for (const r of runs) {
    if (!r.maxHR || r.maxHR > 220 || r.maxHR < 120 || !(r.duration >= 600)) continue;
    if (daysBetween(r.date, today) > 365) continue;
    if (!best || r.maxHR > best.bpm) best = { bpm: r.maxHR, run: r };
  }
  return best;
}

// How much you run now, from the last 30 days (what the plan builds on).
export function runningNow(runs, today = ymd()) {
  const recent = runs.filter(r => r.duration > 0 && r.date <= today && daysBetween(r.date, today) <= 30);
  if (!recent.length) return null;
  const mins = recent.map(r => r.duration / 60).sort((a, b) => a - b);
  return {
    runsNow: Math.max(1, Math.round(recent.length / (30 / 7))),
    longest: Math.round(mins[mins.length - 1]),
    typical: Math.round(mins[Math.floor(mins.length / 2)]),
    count: recent.length,
  };
}

// A starting guess at the level question, from the last 8 weeks.
export function levelGuess(runs, today = ymd()) {
  const r8 = runs.filter(r => r.duration > 0 && r.date <= today && daysBetween(r.date, today) <= 56);
  if (!r8.length) return runs.some(r => daysBetween(r.date, today) <= 730) ? 'returning' : null;
  const perWeek = r8.length / 8;
  const longest = Math.max(...r8.map(r => r.duration)) / 60;
  if (perWeek >= 3 && longest >= 40) return 'regular';
  if (longest < 20) return 'new';
  return 'returning';
}

// Fitness for paces: a race or time trial if there is one, otherwise the hardest
// steady run of at least 3 km in the last 90 days, counted only if your average heart
// rate shows it was a real effort (at least 88% of your maximum). An easy run tells us
// little about what you can do flat out, so without such a run there is no estimate.
export function bestEffort(runs, maxHR, today = ymd(), days = 90) {
  const race = bestRecentVdot(runs, today, days);
  let best = race ? { vdot: race.vdot, run: race.run, how: 'race' } : null;
  if (maxHR) {
    for (const r of runs) {
      if (!(r.distance >= 3000) || !(r.duration >= 600) || !r.avgHR) continue;
      if (daysBetween(r.date, today) < 0 || daysBetween(r.date, today) > days) continue;
      if (r.avgHR < 0.88 * maxHR) continue;
      const v = vdotFromRace(r.distance, r.duration);
      if (!v || v > 85) continue; // GPS glitch
      if (!best || v > best.vdot) best = { vdot: v, run: r, how: 'hard run' };
    }
  }
  return best;
}

// When you usually run on a given weekday (0 = Sunday), from the start times of your
// recorded runs in the last 90 days, so a planned workout appears on the Watch then.
// Falls back to all days, then to 7 am.
export function usualHour(runs, weekday, today = ymd()) {
  const timed = runs.filter(r => r.source !== 'manual' && r.start && r.start.length > 10 && daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) <= 90)
    .map(r => new Date(r.start)).filter(d => !isNaN(d));
  const hours = ds => ds.map(d => d.getHours() + d.getMinutes() / 60);
  const day = timed.filter(d => d.getDay() === weekday);
  const pick = day.length >= 2 ? hours(day) : timed.length >= 3 ? hours(timed) : null;
  return pick ? Math.floor(median(pick)) : 7;
}

// Everything at once, for setup and Settings.
export function healthFacts(state, today = ymd(), profile = {}) {
  const runs = state.runs || [], metrics = state.metrics || [];
  const max = maxHRSeen(runs, today);
  const maxHR = max?.bpm || null;
  return {
    age: ageFrom(profile.birthDate, today),
    weight: latestValue(metrics, 'weight', 120, today),
    restHR: restingHR(metrics, today),
    maxHR, maxRun: max?.run || null,
    now: runningNow(runs, today),
    level: levelGuess(runs, today),
    effort: bestEffort(runs, maxHR, today),
    sleepLast: latestValue(metrics, 'sleep', 1, today),
  };
}

// After a sync: keep the profile in step with Health, except values you set by hand
// (profile.manual[key] = true when edited in Settings).
export function refreshProfile(x, healthProfile = {}, today = ymd()) {
  if (!x.profile) return [];
  const p = x.profile, manual = p.manual || {};
  const f = healthFacts(x, today, healthProfile);
  const changed = [];
  const set = (k, v) => { if (v != null && !manual[k] && p[k] !== v) { p[k] = v; changed.push(k); } };
  if (healthProfile.birthDate) p.birthDate = healthProfile.birthDate;
  set('age', f.age);
  set('weight', f.weight);
  set('restHR', f.restHR);
  // Max HR only goes up from what the runs show, and replaces a formula estimate.
  if (f.maxHR && !manual.maxHR && (p.maxEstimated || !p.maxHR || f.maxHR > p.maxHR)) {
    p.maxHR = f.maxHR; p.maxEstimated = false; changed.push('maxHR');
  }
  p.fromHealth = { ...(p.fromHealth || {}), at: today };
  return changed;
}

export { mean };
