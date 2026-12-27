// Safety rules: pure functions, no drawing. Each one is a guide, not a prediction.
//
// Sources (see the research report in the vault):
//   • week-to-week jumps: Nielsen 2014 (novices, >30% over two weeks), Damsted 2018
//     (half-marathon cohort, >20% a week)
//   • single long run >10% over the longest of the last 30 days: Frandsen et al., BJSM 2025
//   • ~48 km a week as a soft ceiling for teenage boys: bone-density risk in adolescent
//     male runners above 30 miles a week (Sports Med 2015)
//   • bone pain, the neck check and the return ladder: coaching heuristics (Stryd,
//     Runna), not medical guidelines
//   • REDs warning signs for males: IOC consensus 2023

import { runEffort, estimateRpe } from './effort.js';
import { allSessions, HARD_TYPES } from './plan.js';
import { comeback } from './comeback.js';
import { addDays, daysBetween, mean, mondayOf, ymd } from './util.js';

const within = (r, today, a, b) => { const d = daysBetween(r.date, today); return d >= a && d < b; };
const pts = (st, a, b, today) => st.runs.filter(r => within(r, today, a, b)).reduce((s, r) => s + runEffort(r, st.profile).pts, 0)
  + (st.cross || []).filter(c => within(c, today, a, b)).reduce((s, c) => s + (c.pts || 0), 0);
const km = (st, a, b, today) => st.runs.filter(r => within(r, today, a, b)).reduce((s, r) => s + (r.distance || 0), 0) / 1000;

export const KM_CEILING = 48;

/** Load guardrails: the numbers and any amber lines. */
export function loadGuard(st, today = ymd()) {
  const w0 = pts(st, 0, 7, today), w1 = pts(st, 7, 14, today), w2 = pts(st, 14, 21, today);
  const base = mean([7, 14, 21, 28].map(a => pts(st, a, a + 7, today)).filter(x => x > 0));
  const k0 = km(st, 0, 7, today);
  const lines = [];
  const big = x => !base || x > base * 1.15; // back up to your usual after a light week isn't a jump
  if (w1 >= 60 && w0 > w1 * 1.2 && big(w0)) lines.push({ id: 'week', text: `This week is ${Math.round((w0 / w1 - 1) * 100)}% above last week (${w0} against ${w1} points). Keep jumps under about 20%.` });
  if (w2 >= 60 && w0 > w2 * 1.3 && big(w0) && !(w1 >= 60 && w0 > w1 * 1.2)) lines.push({ id: 'two', text: `Up ${Math.round((w0 / w2 - 1) * 100)}% on two weeks ago (${w0} against ${w2} points). Over about 30% in two weeks is a lot.` });
  if (k0 > KM_CEILING) lines.push({ id: 'ceiling', text: `${k0.toFixed(0)} km in 7 days. Above about ${KM_CEILING} km a week, bone stress risk rises for teenage runners.` });
  // The next planned long run against the longest of the last 30 days, by time.
  const last30 = st.runs.filter(r => within(r, today, 0, 30));
  const longest = Math.max(0, ...last30.map(r => r.duration || 0)) / 60;
  const next = allSessions(st.plan).filter(s => (s.type === 'long' || s.type === 'long_rp') && s.date >= today && daysBetween(today, s.date) <= 7 && !s.done).sort((a, b) => b.mins - a.mins)[0];
  if (next && longest >= 20 && next.mins > longest * 1.1 + 2) lines.push({ id: 'long', session: next.id, text: `${next.title} is ${Math.round((next.mins / longest - 1) * 100)}% longer than your longest run in 30 days (${Math.round(longest)} min). Over 10% raised injury rates by about half in a big 2025 study.` });
  return { w0, w1, w2, base: base ? Math.round(base) : null, km: k0, longest, lines };
}

/** A plan week that would trip the guard: for checking the generator. */
export function planWeekJumps(plan) {
  const out = [];
  const w = plan?.weeks || [];
  for (let i = 1; i < w.length; i++) {
    const a = w[i - 1].mins, b = w[i].mins;
    if (a >= 60 && b > a * 1.2 + 10 && !w[i - 1].recovery) out.push({ n: w[i].n, from: a, to: b });
  }
  return out;
}

// ---- bone pain ----
/** Niggles that are bone pain in one spot and have lasted 3+ days, or got worse. */
export function boneFlags(st, today = ymd()) {
  return st.niggles.filter(n => !n.resolved && n.type === 'bone' && (daysBetween(n.date, today) >= 3 || n.worse));
}

// ---- illness: the neck check ----
/** answers: { fever, chest, aches, neckOnly } → advice. */
export function neckCheck(a) {
  if (a.chest) return { level: 'rest', days: 7, text: 'Chest symptoms or unusual breathlessness: no running. Back only once you have been free of them for several days, and see a GP if breathing feels wrong. After flu or COVID, take extra care.' };
  if (a.fever || a.aches) return { level: 'rest', days: 3, text: 'Fever or aching muscles: no running. Come back once you have had 24 hours without a fever and feel steady for a day or two.' };
  if (a.neckOnly) return { level: 'easy', days: 2, text: 'Above the neck only: an easy, shorter run is fine if you feel up to it. No hard sessions until it clears. Stop if you feel worse.' };
  return { level: 'easy', days: 1, text: 'Nothing that rules running out: go easy and see how you feel.' };
}

// ---- return ladder ----
/** Days since the last run (or done session), and what to do about it. */
export function returnLadder(st, today = ymd()) {
  const last = st.runs.filter(r => r.date <= today).map(r => r.date).sort().pop();
  if (!last) return null;
  const away = daysBetween(last, today) - 1;
  if (away < 8) return null;
  const before = st.runs.filter(r => daysBetween(r.date, last) >= 0 && daysBetween(r.date, last) < 28);
  const weekKm = before.reduce((a, r) => a + (r.distance || 0), 0) / 4000;
  const step = away <= 14 ? { id: 'repeat', title: 'Repeat your last full week', text: 'After 8–14 days away, run the week before the break again before moving on.' }
    : away <= 28 ? { id: 'back', title: 'Step back a phase', text: 'After 2–4 weeks away, go back about a phase: easy runs first, the hard sessions after a week.' }
    : { id: 'rebuild', title: 'Rebuild from base', text: 'After a month or more away, rebuild the plan from what you can do now, and check the race goal.' };
  return { away, weekKm, cap: weekKm * 0.75, ...step };
}

// ---- readiness, in two parts ----
/** OK to run? OK for quality? From the readiness result, with a calibrating state. */
export function readinessSplit(st, rd, today = ymd()) {
  const nights = st.metrics.filter(m => (m.kind === 'rhr' || m.kind === 'hrv') && daysBetween(m.date, today) >= 0 && daysBetween(m.date, today) < 90);
  const n = new Set(nights.map(m => m.date)).size;
  const calibrating = n < 14 ? n : null;
  const run = rd.level !== 'red';
  const cb = st.prefs?.off?.comeback ? null : comeback(st, today);
  const quality = rd.level === 'green' && !(cb && cb.easyUntil >= today);
  return { run, quality, calibrating,
    words: rd.level === 'green' && quality ? 'Run: yes · Hard: yes' : rd.level !== 'red' ? 'Run: yes, easy · Hard: not today' : 'Run: rest or very easy · Hard: no' };
}

// ---- recovery timer ----
/** Hours until ready for hard again after the last hard run, or null. */
export function recoveryTimer(st, now = new Date()) {
  const today = ymd(now);
  const hard = st.runs.filter(r => daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) <= 3).find(r => {
    const s = r.sessionId && allSessions(st.plan).find(x => x.id === r.sessionId);
    const ppm = runEffort(r, st.profile).pts / Math.max(1, r.duration / 60);
    return r.kind === 'race' || r.kind === 'time trial' || (s && HARD_TYPES.has(s.type)) || ppm >= 2.6 || r.duration >= 85 * 60;
  });
  if (!hard) return null;
  let h = 36;
  if (hard.duration >= 85 * 60) h = 48;
  if (hard.kind === 'race' && hard.distance >= 15000) h = 96;
  else if (hard.kind === 'race' || hard.kind === 'time trial') h = 48;
  const slept = st.metrics.find(m => m.kind === 'sleep' && m.date === today);
  if (slept && slept.value < 7) h += 12;
  // A run with no real time (typed in for today) can't have finished later than now.
  const done = Math.min(new Date(hard.start || hard.date + 'T12:00').getTime() + (hard.duration || 0) * 1000, now.getTime());
  const end = done + h * 3600e3;
  const left = Math.round((end - now.getTime()) / 3600e3);
  return left > 0 ? { run: hard, hours: h, left, at: new Date(end) } : null;
}

// ---- bad night: offer a swap ----
export function badNight(st, today = ymd()) {
  const slept = st.metrics.find(m => m.kind === 'sleep' && m.date === today);
  if (!slept || slept.value >= 6) return null;
  const rhr = st.metrics.filter(m => m.kind === 'rhr');
  const base = mean(rhr.filter(m => daysBetween(m.date, today) > 7 && daysBetween(m.date, today) <= 42).map(m => m.value));
  const now = rhr.find(m => m.date === today)?.value ?? rhr.find(m => m.date === addDays(today, -1))?.value;
  if (!base || now == null || now - base < 2) return null;
  const ss = allSessions(st.plan);
  const hard = ss.find(s => s.date === today && HARD_TYPES.has(s.type) && !s.done && !s.skipped);
  if (!hard) return null;
  const mon = mondayOf(today), sun = addDays(mon, 6);
  const easy = ss.find(s => s.date > today && s.date <= sun && !s.noRun && !HARD_TYPES.has(s.type) && s.type !== 'long' && !s.done);
  return easy ? { hard, easy, sleep: slept.value, up: Math.round(now - base) } : null;
}

// ---- effort rating against heart rate ----
export function rpeMismatch(run, profile) {
  if (!run.rpe) return null;
  const est = estimateRpe(run, profile);
  if (est == null || Math.abs(run.rpe - est) < 3) return null;
  return { est, harder: run.rpe > est };
}

// ---- "having to" run ----
/** Signs that rest is being squeezed out: runs during an illness pause, or rest days
 *  repeatedly turned into runs. Returns lines or null. */
export function restSqueeze(st, today = ymd()) {
  const ss = allSessions(st.plan);
  const recent = st.runs.filter(r => within(r, today, 0, 28));
  const illRuns = recent.filter(r => ss.some(s => s.date === r.date && (s.skipped === 'ill' || s.skipped === 'injured')));
  const runDays = new Set(ss.filter(s => !s.noRun).map(s => s.date));
  const restRuns = st.plan ? recent.filter(r => !runDays.has(r.date) && r.date >= st.plan.start && !r.cross) : [];
  const restDays = new Set(restRuns.map(r => r.date)).size;
  if (illRuns.length) return { kind: 'ill', n: illRuns.length, text: `You ran on ${illRuns.length === 1 ? 'a day' : illRuns.length + ' days'} you had set aside to rest, for illness or an injury. Rest is what gets you back fastest.` };
  if (restDays >= 3) return { kind: 'rest', n: restDays, text: `You\u2019ve trained through ${restDays} planned rest days in 4 weeks. Rest is when the fitness actually arrives. Want to protect the next one?` };
  return null;
}

// ---- monthly energy check (REDs signs) ----
export const ENERGY_QS = [
  ['tired', 'Unusually tired most days, even after sleep'],
  ['ill', 'Ill more than once in the last month'],
  ['weight', 'Lost weight without trying'],
  ['bone', 'Bone pain that keeps coming back'],
  ['drive', 'Less interest in sex, or fewer morning erections, than usual'],
];
export function energyResult(ans) {
  const n = ENERGY_QS.filter(([k]) => ans[k]).length;
  if (n >= 2) return { n, level: 'see', text: 'Two or more of these together can mean your body isn\u2019t getting enough energy for the training. Talk to your GP, and eat a little more around training in the meantime. This is a check, not a diagnosis.' };
  if (n === 1) return { n, level: 'watch', text: 'One sign on its own is common. If it\u2019s still there next month, mention it to your GP.' };
  return { n, level: 'ok', text: 'Nothing to flag this month.' };
}
/** The monthly check-up: from the 1st to the 14th, once the plan is two weeks old, until this month's is done. */
export const checkupDue = (st, today = ymd()) => !!st.plan && daysBetween(st.plan.start, today) >= 14 && +today.slice(8) <= 14 && !(st.energy || []).some(e => e.date.slice(0, 7) === today.slice(0, 7));

// ---- vitamin D: October to early March ----
export const vitDSeason = (today = ymd()) => { const m = +today.slice(5, 7), d = +today.slice(8); return m >= 10 || m <= 2 || (m === 3 && d <= 10); };

// ---- double-day guard ----
export function doubleDay(st, today = ymd()) {
  const ran = st.runs.filter(r => r.date === today && !r.cross);
  const later = allSessions(st.plan).filter(s => s.date === today && !s.noRun && !s.done && !s.skipped);
  return ran.length && later.length ? { ran: ran[0], session: later[0] } : null;
}

// ---- weather: pace by effort ----
/** From the advice numbers: how much slower is fine, or null. Runna starts at ~16 °C. */
export function heatAdjust(a) {
  const out = [];
  let lo = 0, hi = 0;
  if (a.feels >= 16) { const k = Math.min(4, Math.floor((a.feels - 16) / 4) + 1); lo += 5 * k; hi += 8 * k; out.push(`${a.feels}° feels-like`); }
  if (a.wind >= 25) { lo += 5; hi += 10; out.push(`wind ${a.wind} km/h`); }
  return lo ? { lo, hi, why: out.join(' and ') } : null;
}

/** A notification on the 1st when a monthly check-up is due (only if notifications are on). */
export function checkupReminder(st, now = new Date()) {
  if (!st.plan || st.prefs?.off?.energy) return [];
  const d = new Date(now.getFullYear(), now.getMonth() + 1, 1, 10, 0, 0, 0), day = ymd(d);
  if ((d - now) / 864e5 > 14 || daysBetween(st.plan.start, day) < 14) return [];
  return [{ id: 'checkup-' + day.slice(0, 7), at: +d, title: 'Your monthly check-up', body: 'Five quick questions about how the last month felt. Open Run Coach to answer.' }];
}
