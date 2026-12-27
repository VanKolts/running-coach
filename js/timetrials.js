// Regular 5K time trials: you choose how often, the app finds the best day.
//
// A test goes in a normal training week (not a recovery week, not the taper, not the
// two weeks before a race), at least `every` weeks after the last test or race. In
// that week it takes the place of the hard session if there is one (like for like),
// otherwise of an easy run that comes after a rest or easy day and isn't the day
// before the long run. Sessions it replaced are kept and come back if you change your
// mind. Your own runs, done sessions and races are never touched.

import { mondayOf, daysBetween } from './util.js';
import { HARD_TYPES } from './plan.js';
import { unease } from './comeback.js';

export const TT_CHOICES = [[4, 'Every 4 weeks'], [6, 'Every 6 weeks'], [8, 'Every 8 weeks'], [0, 'Only the ones in my plan']];

const testSession = () => ({ type: 'tt', title: '5K time trial', parts: [{ label: 'Warm-up + drills', mins: 12, pace: 'E' }, { label: 'Time trial', dist: 5000, pace: 'TT' }, { label: 'Cool-down', mins: 10, pace: 'E' }], mins: 50, hardMins: 25 });
const KEEP = new Set(['id', 'date', 'done', 'skipped', 'runId']);

function restore(w, s) {
  const orig = s.autoTT;
  w.mins += (orig.mins || 0) - (s.mins || 0);
  w.hardMins = (w.hardMins || 0) + (orig.hardMins || 0) - (s.hardMins || 0);
  for (const k of Object.keys(s)) if (!KEEP.has(k)) delete s[k];
  Object.assign(s, orig);
}

function convert(w, s) {
  const orig = {};
  for (const k of Object.keys(s)) if (!KEEP.has(k)) orig[k] = s[k];
  const t = testSession();
  w.mins += t.mins - (s.mins || 0);
  w.hardMins = (w.hardMins || 0) + t.hardMins - (s.hardMins || 0);
  for (const k of Object.keys(s)) if (!KEEP.has(k)) delete s[k];
  Object.assign(s, t, { autoTT: orig, why: 'A regular 5K test: it shows your progress and resets your training paces.' });
}

/** Returns how many tests were placed. `every` = weeks between tests (0 = none added). */
export function scheduleTimeTrials(plan, every, today) {
  if (!plan) return 0;
  unease(plan, today); // from the plan as written; it eases back in again afterwards
  // Undo the tests added before (unless already run).
  for (const w of plan.weeks) for (const s of w.sessions) if (s.autoTT && !s.keepTT && !s.done) restore(w, s);
  if (!every) return 0;
  const thisMon = mondayOf(today);
  const raceIdx = plan.weeks.findIndex(w => w.sessions.some(s => s.type === 'race'));
  let last = -Infinity, n = 0;
  plan.weeks.forEach((w, i) => {
    if (w.sessions.some(s => s.type === 'tt' || s.type === 'race')) { last = i; return; }
    if (w.monday <= thisMon) return;
    const taper = w.phase === 'taper' || /taper|race/i.test(w.phaseLabel || '');
    if (w.recovery || taper || (raceIdx >= 0 && i >= raceIdx - 2) || i - last < every) return;
    const s = pick(w, [...(plan.weeks[i - 1]?.sessions || []), ...w.sessions, ...(plan.weeks[i + 1]?.sessions || [])]);
    if (!s) return;
    convert(w, s); last = i; n++;
  });
  return n;
}

// near: this week's sessions plus the weeks either side, so a Monday sees the Sunday before.
// from: no earlier than this date.
export function pick(w, near = w.sessions, from = '') {
  const runsOn = d => w.sessions.filter(x => !x.noRun && daysBetween(x.date, d) === 0);
  const dayBefore = d => near.filter(x => !x.noRun && daysBetween(x.date, d) === 1);
  const dayAfter = d => near.filter(x => !x.noRun && daysBetween(d, x.date) === 1);
  let best = null, bestScore = Infinity;
  for (const s of w.sessions) {
    if (s.noRun || s.done || s.skipped || s.runId || s.type === 'race' || s.type === 'long' || s.type === 'long_rp' || s.type === 'tt' || s.date < from) continue;
    if (runsOn(s.date).length > 1) continue;
    let score = HARD_TYPES.has(s.type) ? 0 : 2;
    const prev = dayBefore(s.date), next = dayAfter(s.date);
    if (!prev.length) score -= 1;                                   // fresh after a rest day
    if (prev.some(x => HARD_TYPES.has(x.type) || x.type === 'long')) score += 3;
    if (next.some(x => x.type === 'long' || x.type === 'long_rp' || HARD_TYPES.has(x.type))) score += 2;
    if (score < bestScore) { best = s; bestScore = score; }
  }
  return best;
}
