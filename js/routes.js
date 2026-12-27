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

// From each point of a to the nearest point of b: the average and the 90th percentile,
// so a run that follows most of a route but leaves it for a stretch doesn't count.
function near(a, b) {
  const ds = a.map(p => { let m = Infinity; for (const q of b) { const d = metres(p, q); if (d < m) m = d; } return m; }).sort((x, y) => x - y);
  return { mean: ds.reduce((s, d) => s + d, 0) / ds.length, p90: ds[Math.floor(ds.length * 0.9)] };
}

// Resampled paths are cached: matching runs against routes is the slow part.
const cache = new WeakMap();
const sampled = (pts, n) => { let c = cache.get(pts); if (!c) cache.set(pts, c = {}); return c[n] || (c[n] = resample(pts, n)); };
const seen = new Map(); // run id + route id → matched?

// The saved route this run followed, if any: about the same length, and close to the
// route both ways (so a run that only shares half of it doesn't count). Either
// direction round a loop counts.
export function matchRoute(run, routes) {
  // A run logged by hand (no Watch, no GPS) can name its route.
  if (run?.routeId) return routes?.find(rt => rt.id === run.routeId) || null;
  if (!run?.route || run.route.length < 6 || !routes?.length) return null;
  let best = null;
  for (const rt of routes) {
    const key = run.id && `${run.id}|${rt.id}|${rt.pts.length}`;
    let score = key && seen.has(key) ? seen.get(key) : undefined;
    if (score === undefined) {
      score = null;
      const len = pathLength(run.route);
      if (Math.abs(len - rt.m) / rt.m <= 0.15) {
        const f = near(sampled(run.route, 40), sampled(rt.pts, 80)), g = near(sampled(rt.pts, 40), sampled(run.route, 80));
        if (Math.max(f.mean, g.mean) <= 60 && Math.max(f.p90, g.p90) <= 120) score = Math.max(f.mean, g.mean);
      }
      if (key) seen.set(key, score);
    }
    if (score != null && (!best || score < best.score)) best = { route: rt, score };
  }
  return best?.route || null;
}

export function newRoute(run, name) {
  const pts = resample(run.route, 80).map(([la, lo]) => [+la.toFixed(5), +lo.toFixed(5)]);
  return { id: uuid(), name: String(name).trim().slice(0, 40) || 'My route', pts, m: Math.round(pathLength(run.route)), added: run.date, from: run.id };
}

export const runsOn = (st, rt) => st.runs.filter(r => (r.routeId ? r.routeId === rt.id : r.route?.length > 5 && matchRoute(r, [rt]))).sort((a, b) => a.date.localeCompare(b.date));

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

// ---------- runs that share part of a route ----------
// A run that isn't a full match can still be about a saved route:
//   'part'     the run stays on the route but covers only some of it (cut short, a shortcut)
//   'contains' the whole route is inside a longer run (an extra loop, the way there and back)
//   'shares'   a long stretch in common, then each goes its own way
// Times aren't compared for these (different distances); they're listed with the route.
const ON_M = 40;           // a point within 40 m of the other path counts as on it (GPS wanders 5–20 m)
const MIN_SHARED_M = 1000; // under a kilometre in common isn't worth saying
const flat = (lat0) => { const k = Math.cos(lat0 * rad); return (a, b) => Math.hypot((b[0] - a[0]) * 111320, (b[1] - a[1]) * 111320 * k); };
const bbox = pts => { let a = 90, b = -90, c = 180, d = -180; for (const [la, lo] of pts) { if (la < a) a = la; if (la > b) b = la; if (lo < c) c = lo; if (lo > d) d = lo; } return [a, b, c, d]; };
const boxes = new WeakMap();
const boxOf = pts => { let b = boxes.get(pts); if (!b) boxes.set(pts, b = bbox(pts)); return b; };
// Share of a's points that lie within ON_M of b. b's points go in a grid of ON_M
// squares, so each lookup checks only the 9 squares around a point.
function onShare(a, b, dist) {
  const lat0 = b[0][0], k = Math.cos(lat0 * rad);
  const cell = p => [Math.floor(p[0] * 111320 / ON_M), Math.floor(p[1] * 111320 * k / ON_M)];
  const grid = new Map();
  for (const q of b) { const [x, y] = cell(q), key = x + ',' + y; (grid.get(key) || grid.set(key, []).get(key)).push(q); }
  let n = 0;
  for (const p of a) {
    const [x, y] = cell(p);
    search: for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const q of grid.get((x + i) + ',' + (y + j)) || []) if (dist(p, q) <= ON_M) { n++; break search; }
    }
  }
  return n / a.length;
}
const overlapSeen = new Map();

export function overlapWith(run, rt) {
  if (!run?.route || run.route.length < 6 || !rt?.pts?.length) return null;
  const key = run.id && `${run.id}|${rt.id}|${rt.pts.length}`;
  if (key && overlapSeen.has(key)) return overlapSeen.get(key);
  let res = null;
  const [a0, a1, a2, a3] = boxOf(run.route), [b0, b1, b2, b3] = boxOf(rt.pts), pad = 0.001; // ~100 m
  if (a0 <= b1 + pad && b0 <= a1 + pad && a2 <= b3 + pad && b2 <= a3 + pad) {
    const len = pathLength(run.route);
    // About one point every 25 m on each path, capped so long runs stay quick.
    const rp = sampled(run.route, Math.max(20, Math.min(240, Math.round(len / 25))));
    const tp = sampled(rt.pts, Math.max(20, Math.min(240, Math.round(rt.m / 25))));
    const dist = flat(rt.pts[0][0]);
    const runOn = onShare(rp, tp, dist), routeCov = onShare(tp, rp, dist);
    const shared = Math.round(routeCov * rt.m);
    if (shared >= MIN_SHARED_M) {
      if (routeCov >= 0.9 && runOn < 0.85) res = { route: rt, kind: 'contains', sharedM: rt.m, extraM: Math.max(0, Math.round(len - rt.m)) };
      else if (runOn >= 0.85 && routeCov < 0.9) res = { route: rt, kind: 'part', sharedM: shared };
      else if (routeCov >= 0.5 || shared >= 2000) res = { route: rt, kind: 'shares', sharedM: shared };
    }
  }
  if (key) overlapSeen.set(key, res);
  return res;
}

// The saved route a run has most in common with, when it isn't a full match.
export function routeOverlap(run, routes) {
  if (!routes?.length || matchRoute(run, routes)) return null;
  let best = null;
  for (const rt of routes) { const o = overlapWith(run, rt); if (o && (!best || o.sharedM > best.sharedM)) best = o; }
  return best;
}

// Runs that covered part of a route, or all of it inside a longer run: newest first.
export const runsPartlyOn = (st, rt) => st.runs
  .filter(r => !r.routeId && r.route?.length > 5 && !matchRoute(r, [rt]))
  .map(r => ({ run: r, o: overlapWith(r, rt) })).filter(x => x.o)
  .sort((a, b) => b.run.date.localeCompare(a.run.date));

export function overlapText(o, { short = false } = {}) {
  const km = m => (m / 1000).toFixed(1);
  if (short) return o.kind === 'contains' ? `All of it${o.extraM >= 300 ? `, plus ${km(o.extraM)} km more` : ''}` : o.kind === 'part' ? `Part of it: ${km(o.sharedM)} of ${km(o.route.m)} km` : `${km(o.sharedM)} km in common`;
  if (o.kind === 'contains') return `The whole ${o.route.name}${o.extraM >= 300 ? `, plus ${km(o.extraM)} km more` : ''}`;
  if (o.kind === 'part') return `Part of ${o.route.name}: ${km(o.sharedM)} of ${km(o.route.m)} km`;
  return `${km(o.sharedM)} km of ${o.route.name}`;
}
