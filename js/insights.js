// Numbers behind the new charts and the lab: best efforts inside runs, pace at a fixed
// heart rate, long-run drift, what predicts a good run, sleep links, ghosts on a route,
// and a personal race model. Pure functions, tested in scripts/test.mjs.

import { hrZones, zoneSeconds, decoupling, efficiencyFactor, riegel } from './science.js';
import { runEffort, estimateRpe } from './effort.js';
import { daysBetween, dayNum, mean, median, ymd, addDays, mondayOf } from './util.js';

// ---- best efforts found inside any run ----
export const BEST_DISTANCES = [[1000, '1 km'], [1609, 'Mile'], [5000, '5K'], [10000, '10K'], [21097.5, 'Half']];
/** Fastest time over `dist` metres inside a run, from its samples ({t, d}). */
// Samples only count when they cover the run: some imports carry a partial track.
const covers = (run, s) => s.length >= 5 && s[s.length - 1].d >= (run.distance || 0) * 0.9 && s[s.length - 1].t >= (run.duration || 0) * 0.85;
export function bestEffort(run, dist) {
  let s = (run.samples || []).filter(p => p.d != null && p.t != null);
  if ((run.distance || 0) < dist * 0.98) return null;
  if (!covers(run, s)) s = [];
  let best = null, j = 0;
  for (let i = 0; i < s.length; i++) {
    while (j < s.length && s[j].d - s[i].d < dist) j++;
    if (j >= s.length) break;
    // Interpolate the moment the distance is reached between samples j-1 and j.
    const a = s[j - 1], b = s[j], need = s[i].d + dist;
    const t = a.t + (b.d > a.d ? (need - a.d) / (b.d - a.d) : 0) * (b.t - a.t) - s[i].t;
    if (t > 0 && (!best || t < best)) best = t;
  }
  // A whole run measured only by its summary still counts for its own distance.
  if (!best && run.distance >= dist * 0.98 && run.distance <= dist * 1.03) best = run.duration * dist / run.distance;
  return best;
}
export function bestEfforts(runs) {
  return BEST_DISTANCES.map(([d, label]) => {
    let best = null;
    for (const r of runs) { const t = bestEffort(r, d); if (t && (!best || t < best.t)) best = { t, run: r }; }
    return best ? { d, label, ...best } : null;
  }).filter(Boolean);
}

// ---- pace at the same heart rate, now against before ----
/** Easy runs with heart rate: pace each would have at `hr`, from efficiency factor. */
export function paceAtHR(runs, hr, today = ymd(), windows = [[0, 28], [84, 140]]) {
  const easy = runs.filter(r => r.avgHR && r.distance && r.duration >= 15 * 60 && r.kind !== 'race' && r.kind !== 'time trial');
  return windows.map(([a, b]) => {
    const xs = easy.filter(r => { const d = daysBetween(r.date, today); return d >= a && d < b; });
    if (xs.length < 3) return null;
    // Efficiency factor = metres per minute per beat, so speed at hr = EF × hr.
    const ef = median(xs.map(efficiencyFactor));
    return { from: a, to: b, n: xs.length, pace: 60 / (ef * hr / 1000) };
  });
}

// ---- long-run drift ----
export function driftTrend(runs) {
  return runs.filter(r => r.duration >= 60 * 60 && r.kind !== 'race' && r.kind !== 'time trial').map(r => ({ r, dc: decoupling(r) })).filter(x => x.dc != null).sort((a, b) => a.r.date.localeCompare(b.r.date));
}

// ---- what predicts a good run ----
// A "good run" is one that felt easier than heart rate says, or easier than usual for
// its heart rate: rating minus the HR estimate (negative = felt easy). For each factor,
// the difference between runs with and without it. Needs about 12 rated runs.
export function predictors(st) {
  // Look-ups built once (this used to scan every reading and every run for each run).
  const sleepBy = new Map(), rhrBy = new Map(), rhrDays = [];
  for (const m of st.metrics) {
    if (m.kind === 'sleep' && !sleepBy.has(m.date)) sleepBy.set(m.date, m.value);
    else if (m.kind === 'rhr') { if (!rhrBy.has(m.date)) rhrBy.set(m.date, m.value); rhrDays.push([dayNum(m.date), m.value]); }
  }
  const dates = [...new Set(st.runs.map(x => x.date))].sort();
  const rows = st.runs.filter(r => r.rpe).map(r => {
    const est = estimateRpe(r, st.profile);
    if (est == null) return null;
    const sleep = sleepBy.get(r.date);
    const rhr = rhrBy.get(r.date);
    const d = dayNum(r.date);
    const base = mean(rhrDays.filter(([k]) => d - k > 3 && d - k <= 35).map(x => x[1]));
    const di = dates.indexOf(r.date), prev = di > 0 ? { date: dates[di - 1] } : null;
    const hour = r.start ? new Date(r.start).getHours() : null;
    return { score: r.rpe - est, sleep, rhrUp: rhr != null && base ? rhr - base : null, rest: prev ? daysBetween(prev.date, r.date) : null, hour, temp: r.temp ?? null };
  }).filter(Boolean);
  if (rows.length < 12) return { n: rows.length, factors: [] };
  const split = (name, test, yes, no) => {
    const a = rows.filter(x => test(x) === true), b = rows.filter(x => test(x) === false);
    if (a.length < 4 || b.length < 4) return null;
    const d = mean(a.map(x => x.score)) - mean(b.map(x => x.score));
    return { name, yes, no, d, n: [a.length, b.length] };
  };
  const factors = [
    split('Sleep', x => x.sleep == null ? null : x.sleep >= 8, '8 h or more the night before', 'under 8 h'),
    split('Resting heart rate', x => x.rhrUp == null ? null : x.rhrUp <= 2, 'at your usual', 'raised'),
    split('Rest before', x => x.rest == null ? null : x.rest >= 2, 'a day off before', 'running the day before'),
    split('Time of day', x => x.hour == null ? null : x.hour < 12, 'mornings', 'afternoons and evenings'),
  ].filter(Boolean).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  return { n: rows.length, factors };
}

// ---- sleep ----
/** Sleep debt over the last 7 nights against a target. */
export function sleepDebt(st, today = ymd(), target = 8.5) {
  const nights = st.metrics.filter(m => m.kind === 'sleep' && daysBetween(m.date, today) >= 0 && daysBetween(m.date, today) < 7);
  if (nights.length < 4) return null;
  const debt = nights.reduce((a, m) => a + (target - m.value), 0);
  return { nights: nights.length, debt, avg: mean(nights.map(m => m.value)) };
}
/** Your best-feeling runs this month and the sleep before them. */
export function sleepLink(st, today = ymd()) {
  const runs = st.runs.filter(r => r.rpe && daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) < 60)
    .map(r => ({ r, est: estimateRpe(r, st.profile), sleep: st.metrics.find(m => m.kind === 'sleep' && m.date === r.date)?.value }))
    .filter(x => x.est != null && x.sleep != null).sort((a, b) => (a.r.rpe - a.est) - (b.r.rpe - b.est));
  if (runs.length < 6) return null;
  const best = runs.slice(0, 3), rest = runs.slice(3);
  return { best: mean(best.map(x => x.sleep)), rest: mean(rest.map(x => x.sleep)), n: runs.length };
}

// ---- ghosts on a saved route ----
/** Elapsed seconds at each whole km of a run. */
export function kmMarks(run) {
  let s = (run.samples || []).filter(p => p.d != null && p.t != null);
  if (!covers(run, s)) s = [];
  const out = [];
  let k = 1;
  for (let i = 1; i < s.length && k * 1000 <= (run.distance || 0); i++) {
    while (s[i].d >= k * 1000 && s[i - 1].d < k * 1000 + 1e-9) {
      const a = s[i - 1], b = s[i], f = b.d > a.d ? (k * 1000 - a.d) / (b.d - a.d) : 0;
      out.push(a.t + f * (b.t - a.t)); k++;
      if (k * 1000 > run.distance) break;
    }
  }
  if (!out.length && run.splits?.length) { let t = 0; for (const sp of run.splits) { t += sp.sec; if (sp.km >= 0.99) out.push(t); } }
  return out;
}
/** Your run against the ghosts of earlier runs on the same route: last, typical, best. */
export function ghostPack(run, others) {
  const prior = others.filter(r => r.id !== run.id && r.date < run.date && r.duration);
  if (!prior.length) return null;
  const me = kmMarks(run);
  if (me.length < 2) return null;
  const last = prior[prior.length - 1];
  const byTime = [...prior].sort((a, b) => a.duration - b.duration);
  const best = byTime[0], typical = byTime[Math.floor(byTime.length / 2)];
  const ghosts = [['Last time', last], ['Typical', typical], ['Best', best]].filter(([, r], i, a) => r && a.findIndex(x => x[1] === r) === i);
  const rows = me.map((t, i) => ({ km: i + 1, t, gaps: ghosts.map(([n, r]) => { const m = kmMarks(r)[i]; return m != null ? t - m : null; }) }));
  return { ghosts: ghosts.map(([n, r]) => ({ name: n, run: r })), rows, finish: ghosts.map(([, r]) => run.duration - r.duration) };
}

// ---- personal race model ----
/** Riegel with your own exponent, and critical speed with D′, from your efforts. */
export function raceModel(st, today = ymd(), days = 180) {
  const recent = st.runs.filter(r => daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) <= days);
  // Best efforts from 1 km to 10K, whole runs and inside them.
  const pts = [];
  for (const [d] of BEST_DISTANCES.slice(0, 4)) {
    let best = null;
    for (const r of recent) { const t = bestEffort(r, d); if (t && (!best || t < best)) best = t; }
    if (best) pts.push({ d, t: best });
  }
  if (pts.length < 2) return null;
  // Riegel exponent from the log-log slope (only if efforts span enough distance).
  const lx = pts.map(p => Math.log(p.d)), ly = pts.map(p => Math.log(p.t));
  const mx = mean(lx), my = mean(ly);
  let k = lx.reduce((a, x, i) => a + (x - mx) * (ly[i] - my), 0) / lx.reduce((a, x) => a + (x - mx) ** 2, 0);
  const own = isFinite(k) && k > 1.0 && k < 1.2;
  if (!own) k = 1.06;
  const ref = pts.reduce((a, p) => (p.d > a.d ? p : a), pts[0]);
  const half = riegel(ref.d, ref.t, 21097.5, k);
  // Critical speed: distance = CS × time + D′, over efforts of about 2 to 30 minutes.
  const cs = pts.filter(p => p.t >= 120 && p.t <= 1800);
  let CS = null, Dp = null, halfCS = null;
  if (cs.length >= 2) {
    const tx = mean(cs.map(p => p.t)), dx = mean(cs.map(p => p.d));
    CS = cs.reduce((a, p) => a + (p.t - tx) * (p.d - dx), 0) / cs.reduce((a, p) => a + (p.t - tx) ** 2, 0);
    Dp = dx - CS * tx;
    if (!(CS > 1.5 && CS < 7 && Dp > 0 && Dp < 600)) { CS = null; Dp = null; }
    // A half marathon is raced at roughly 93–96% of critical speed.
    if (CS) halfCS = [21097.5 / (CS * 0.96), 21097.5 / (CS * 0.93)];
  }
  return { pts, k, own, ref, half, CS, Dp, halfCS };
}

// ---- weekly minutes by intensity (the effort river) ----
export function riverWeeks(st, n = 12, today = ymd()) {
  const z = hrZones(st.profile);
  const thisMon = mondayOf(today);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const mon = addDays(thisMon, -7 * i), sun = addDays(mon, 6);
    let easy = 0, mod = 0, hard = 0;
    for (const r of st.runs.filter(x => x.date >= mon && x.date <= sun)) {
      const zs = z ? zoneSeconds(r.samples, z) : null;
      const t = r.duration / 60;
      if (zs) { const tot = zs.reduce((a, b) => a + b, 0) || 1; easy += t * (zs[0] + zs[1]) / tot; mod += t * zs[2] / tot; hard += t * (zs[3] + zs[4]) / tot; }
      else { const ppm = runEffort(r, st.profile).pts / Math.max(1, t); if (ppm < 2) easy += t; else if (ppm < 3.2) mod += t; else hard += t; }
    }
    out.push({ mon, easy, mod, hard });
  }
  return out;
}

// ---- headline sentences for charts ----
export function sleepHeadline(series, today = ymd()) {
  const last7 = series.filter(m => daysBetween(m.date, today) >= 0 && daysBetween(m.date, today) < 7);
  if (last7.length < 3) return null;
  const under = last7.filter(m => m.value < 8).length;
  const short = last7.reduce((a, m) => (m.value < a.value ? m : a), last7[0]);
  const hm = v => { const m = Math.round(v * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
  return `Under 8 h on ${under} of the last ${last7.length} nights; shortest ${hm(short.value)}.`;
}
export function trendHeadline(series, unit, today = ymd(), dp = 0) {
  const a = series.filter(m => daysBetween(m.date, today) >= 0 && daysBetween(m.date, today) < 7).map(m => m.value);
  const b = series.filter(m => daysBetween(m.date, today) >= 7 && daysBetween(m.date, today) < 35).map(m => m.value);
  if (a.length < 3 || b.length < 7) return null;
  const d = mean(a) - mean(b);
  const lo = Math.min(...b), hi = Math.max(...b);
  return Math.abs(d) < (unit === 'ms' ? 2 : 1) ? `This week is at your usual (${lo.toFixed(dp)}–${hi.toFixed(dp)} ${unit}).` : `This week is ${Math.abs(d).toFixed(dp)} ${unit} ${d > 0 ? 'above' : 'below'} your usual.`;
}
/** A personal normal band: 10th to 90th percentile of the 28 days before each point. */
export function normalBand(series) {
  // Each day's usual range: the 10th to 90th percentile of the 28 days before it. A sliding
  // window over the sorted series (it used to compare every day with every other day).
  const s = [...series].sort((a, b) => a.date.localeCompare(b.date)), day = s.map(m => dayNum(m.date));
  const out = [];
  let lo = 0, hi = 0;
  for (let i = 0; i < s.length; i++) {
    while (lo < i && day[i] - day[lo] > 28) lo++;
    while (hi < s.length && day[hi] < day[i]) hi++;
    if (hi - lo < 7) continue;
    const w = [];
    for (let j = lo; j < hi; j++) w.push(s[j].value);
    w.sort((a, b) => a - b);
    out.push({ date: s[i].date, lo: w[Math.floor(w.length * 0.1)], hi: w[Math.min(w.length - 1, Math.floor(w.length * 0.9))] });
  }
  return out;
}
