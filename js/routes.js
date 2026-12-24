// Saved routes: name a loop you run often, and later runs on it are recognised.
//
// Not a leaderboard. On easy runs the app only shows your usual pace and heart rate
// there (slower is fine, it's easy). Only hard sessions, time trials and races compare
// times. Routes stay on this device; the export for an AI includes names only.

import { uuid } from './util.js';

const R = 6371000, rad = Math.PI / 180;
export function metres(a, b) {
  const dLa = (b[0] - a[0]) * rad, dLo = (b[1] - a[1]) * rad;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// n points evenly spaced along the path.
export function resample(pts, n) {
  if (!pts?.length) return [];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + metres(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1];
  if (!total) return [pts[0]];
  const out = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const d = total * k / (n - 1);
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const f = cum[j + 1] > cum[j] ? (d - cum[j]) / (cum[j + 1] - cum[j]) : 0;
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f]);
  }
  return out;
}
export const pathLength = pts => pts.slice(1).reduce((a, p, i) => a + metres(pts[i], p), 0);

// Average distance from each point of a to the nearest point of b.
function near(a, b) {
  let sum = 0;
  for (const p of a) { let m = Infinity; for (const q of b) { const d = metres(p, q); if (d < m) m = d; } sum += m; }
  return sum / a.length;
}

// The saved route this run followed, if any: about the same length, and close to the
// route both ways (so a run that only shares half of it doesn't count). Either
// direction round a loop counts.
export function matchRoute(run, routes) {
  if (!run?.route || run.route.length < 6 || !routes?.length) return null;
  const len = pathLength(run.route);
  const a = resample(run.route, 40);
  let best = null;
  for (const rt of routes) {
    if (Math.abs(len - rt.m) / rt.m > 0.15) continue;
    const b = resample(rt.pts, 80);
    const score = Math.max(near(a, b), near(resample(rt.pts, 40), resample(run.route, 80)));
    if (score <= 60 && (!best || score < best.score)) best = { route: rt, score };
  }
  return best?.route || null;
}

export function newRoute(run, name) {
  const pts = resample(run.route, 80).map(([la, lo]) => [+la.toFixed(5), +lo.toFixed(5)]);
  return { id: uuid(), name: String(name).trim().slice(0, 40) || 'My route', pts, m: Math.round(pathLength(run.route)), added: run.date, from: run.id };
}

export const runsOn = (st, rt) => st.runs.filter(r => r.route?.length > 5 && matchRoute(r, [rt])).sort((a, b) => a.date.localeCompare(b.date));

const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))]; };

// What a route says about one run. Easy: your usual range there. Hard: against your best.
export function routeNote(run, rt, others, hard) {
  const prior = others.filter(r => r.id !== run.id && r.distance && r.duration);
  const nth = others.filter(r => r.date <= run.date).length;
  if (hard) {
    const hardOnes = prior.filter(r => r.hard);
    const best = hardOnes.sort((a, b) => a.duration - b.duration)[0];
    return { nth, best, diff: best ? run.duration - best.duration : null };
  }
  const easy = prior.filter(r => !r.hard);
  if (easy.length < 2) return { nth };
  const paces = easy.map(r => r.duration / (r.distance / 1000));
  const hrs = easy.map(r => r.avgHR).filter(Boolean);
  return { nth, pace: [pct(paces, 0.25), pct(paces, 0.75)], hr: hrs.length >= 2 ? [pct(hrs, 0.25), pct(hrs, 0.75)] : null };
}
