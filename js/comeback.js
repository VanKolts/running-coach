// Easing back in: the plan follows what happened to you. Pure functions, no drawing.
//
// After an injury, an illness or a long gap, hard sessions, sprints and strides come
// out of the plan for a while, the first long runs are shorter, and a time trial moves
// to a later week. It is worked out again after every change, from the plan as it was
// written: log a pain and the next hard runs turn easy; mark it gone, undo the rest or
// put a run back, and they return by themselves.
//
// How long: no guideline gives one number for a short break, so these lengths are the
// app's own rule, built to fit
//   • NHS return-to-running leaflets (Oxford University Hospitals OMI 86729, 2024;
//     Berkshire Healthcare BH1165q, 2026): easy running first, intensity last, up about
//     10% a week, step back if pain returns
//   • Marathon Handbook (2026): after 7–10 days off no speed work or long run at first;
//     two weeks off, 50–75% of the usual; a month off, speed in week 3
//   • BJSM's graded return after COVID-19 (2022): below the neck, rest first, then light
//     days, about 10 days before normal training
//   • the rulebook's R1.4, R1.5, R5.2 and R9.4

import { HARD_TYPES, planSessions } from './plan.js';
import { painAdvice } from './pain.js';
import { readiness } from './science.js';
import { pick } from './timetrials.js';
import { addDays, daysBetween, fmtDate } from './util.js';

const OUT = new Set(['ill', 'injured']);
const TEST_GAP = 8;           // a week of normal running between "easy only" and an all-out test
const later = (a, b) => (a > b ? a : b);
// Muscles and tendons that sprinting loads most: at least two weeks before fast running.
const SPEED_SPOTS = new Set(['achilles', 'calf', 'ham', 'groin', 'quad']);

/** Days of easy running only, after `days` off. */
export function easyDays(kind, days, { bone = false, speedSpot = false, bad = false, chest = false } = {}) {
  if (kind === 'injured') {
    const n = days <= 3 ? 7 : days <= 7 ? 10 : days <= 14 ? 14 : days <= 28 ? 21 : 28;
    return Math.max(n, bone ? 28 : 0, speedSpot || bad ? 14 : 0);
  }
  if (kind === 'ill') return Math.max(days <= 3 ? 3 : days <= 7 ? 7 : days <= 14 ? 14 : days <= 28 ? 21 : 28, chest ? 7 : 0);
  return days < 8 ? 0 : days <= 10 ? 3 : days <= 14 ? 7 : days <= 28 ? 14 : 28; // away for another reason
}

/** Share of the planned minutes, `week` weeks (0, 1, 2…) after `days` off. */
export function volumeShare(days, week) {
  const steps = days <= 3 ? [] : days <= 7 ? [0.8] : days <= 14 ? [0.7, 0.85] : [0.5, 0.65, 0.8];
  return steps[week] ?? 1;
}

const isStr = d => typeof d === 'string';
const gapWords = d => (d < 14 ? `${d}-day` : d < 60 ? `${Math.round(d / 7)}-week` : `${Math.round(d / 30.4)}-month`);
const nLog = n => (n.log?.length ? n.log : [{ date: n.date, pain: n.pain }]);

/** Every stretch of time off that still matters today, each with how long to go easy. */
export function timeOff(st, today) {
  const out = [];
  const all = planSessions(st.plan).slice().sort((a, b) => a.date.localeCompare(b.date));
  const runDates = [...new Set([...(st.runs || []).filter(r => r.date <= today).map(r => r.date), ...all.filter(s => s.done && !s.noRun && s.date <= today).map(s => s.date)])].sort();
  // 1. Days set aside for illness or an injury, planned ones included.
  const blocks = [];
  for (const s of all) {
    if (s.done || !OUT.has(s.skipped)) continue;
    const b = blocks[blocks.length - 1];
    if (b && b.kind === s.skipped && daysBetween(b.end, s.date) <= 4 && !runDates.some(d => d > b.end && d < s.date)) { b.end = s.date; b.ids.add(s.niggleId); }
    else blocks.push({ kind: s.skipped, start: s.date, end: s.date, ids: new Set([s.niggleId]) });
  }
  for (const b of blocks) b.days = daysBetween(b.start, b.end) + 1;
  for (const b of blocks.filter(q => q.kind === 'ill')) {
    const il = st.illness, chest = il?.level === 'rest' && Math.abs(daysBetween(il.date, b.start)) <= 3;
    const n = easyDays('ill', b.days, { chest });
    out.push({ kind: 'ill', start: b.start, end: b.end, days: b.days, n, open: b.end >= today, label: 'being ill' });
  }
  // A mild cold you kept running through: easy only for those days.
  if (st.mild?.date) out.push({ kind: 'ill', start: st.mild.date, end: addDays(st.mild.date, -1), days: 0, n: st.mild.days || 3, open: false, mild: true, label: 'your cold' });
  // 2. Injuries, with or without rest days. An open one keeps hard running out until it's gone.
  const used = new Set();
  for (const nig of st.niggles || []) {
    const rest = blocks.filter(b => b.kind === 'injured' && b.ids.has(nig.id));
    rest.forEach(b => used.add(b));
    const log = nLog(nig), last = log[log.length - 1]?.date || nig.date;
    const days = rest.reduce((m, b) => Math.max(m, b.days), 0);
    const restEnd = rest.map(b => b.end).sort().pop() || '';
    // Nothing logged for 10 days: it isn't held against you for ever.
    const open = !nig.resolved && daysBetween(last, today) <= 10;
    const end = open ? later(restEnd, today) : later(restEnd, isStr(nig.resolved) ? nig.resolved : last || '');
    if (!end) continue;
    const top = Math.max(0, ...log.map(e => +e.pain || 0));
    const now = painAdvice(nig).level, bone = nig.type === 'bone' || (nig.signs || []).includes('bone');
    // Tight and mild, never rested: a few pain-free days are enough.
    const mild = !days && now === 'green' && top < 3;
    const n = mild ? 3 : easyDays('injured', days, { bone, bad: top >= 5 || now === 'red', speedSpot: SPEED_SPOTS.has(nig.spot) });
    out.push({ kind: 'injured', start: rest.map(b => b.start).sort()[0] || nig.date, end, days, n, open, niggleId: nig.id, label: nig.where && nig.where !== 'somewhere' ? `your ${nig.where}` : 'your injury' });
  }
  for (const b of blocks) if (b.kind === 'injured' && !used.has(b)) out.push({ kind: 'injured', start: b.start, end: b.end, days: b.days, n: easyDays('injured', b.days), open: b.end >= today, label: 'your injury' });
  // 3. A long gap with no reason given.
  const lastRun = runDates[runDates.length - 1];
  const gaps = runDates.slice(1).map((d, i) => [runDates[i], d]);
  if (lastRun) gaps.push([lastRun, addDays(today, 1)]);
  for (const [a, b] of gaps) {
    const days = daysBetween(a, b) - 1, end = addDays(b, -1);
    if (days < 8 || daysBetween(end, today) > 35) continue;
    // Mostly explained by an injury or an illness: that is the reason, not "away".
    const start = addDays(a, 1), over = o => Math.max(0, daysBetween(o.start > start ? o.start : start, o.end < end ? o.end : end) + 1);
    if (out.some(o => o.days && over(o) >= days / 2)) continue;
    out.push({ kind: 'away', start, end, days, n: easyDays('away', days), open: b > today, label: `a ${gapWords(days)} break from running` });
  }
  for (const o of out) { o.easyUntil = addDays(o.end, o.n); o.testFrom = addDays(o.easyUntil, o.mild ? 5 : TEST_GAP); o.stridesFrom = o.n >= 21 ? addDays(o.easyUntil, -6) : addDays(o.easyUntil, 1); }
  return out.filter(o => o.testFrom > today || volumeShare(o.days, Math.floor((daysBetween(o.end, today) - 1) / 7)) < 1);
}

/** What applies now, or null: easy running only until `easyUntil`, no test before `testFrom`. */
export function comeback(st, today) {
  if (!st.plan) return null;
  const list = timeOff(st, today);
  // Two tired or cut-down days in a week: the next couple of days stay easy.
  const tired = planSessions(st.plan).filter(s => !s.noRun && s.date <= today && daysBetween(s.date, today) < 7 && (s.skipReason === 'tired' && s.skipped || ['tired', 'sleep', 'stiff'].includes(s.light?.why)));
  if (tired.length >= 2) {
    const end = tired.map(s => s.date).sort().pop(), easyUntil = addDays(end, 2);
    if (easyUntil >= today) list.push({ kind: 'tired', start: end, end, days: 0, n: 2, easyUntil, testFrom: addDays(end, 7), stridesFrom: addDays(easyUntil, 1), label: 'two tired days this week' });
  }
  const rd = st.metrics && st.checkins && st.niggles ? readiness(st, today) : null;
  if (rd?.level === 'red' && !list.some(o => o.kind === 'injured' && o.easyUntil >= today)) list.push({ kind: 'red', start: today, end: today, days: 0, n: 0, easyUntil: today, testFrom: addDays(today, 4), stridesFrom: addDays(today, 1), label: 'your body needing rest today' });
  if (!list.length) return null;
  // An injury or illness is the reason you'd give, so it is the one named, even when an
  // older gap in your running would keep things easy for longer.
  const live = list.filter(o => o.easyUntil >= today), named = (live.length ? live : list).filter(o => o.kind === 'injured' || o.kind === 'ill');
  const main = [...(named.length ? named : list)].sort((a, b) => b.easyUntil.localeCompare(a.easyUntil) || b.testFrom.localeCompare(a.testFrom))[0];
  return { ...main, list,
    easyUntil: list.map(o => o.easyUntil).sort().pop(), testFrom: list.map(o => o.testFrom).sort().pop(), stridesFrom: list.map(o => o.stridesFrom).sort().pop(),
    active: list.some(o => o.easyUntil >= today) };
}

/** Is `date` still easy running only? */
export const easyOnly = (st, date, today = date) => { const c = comeback(st, today); return !!c && c.easyUntil >= date; };

/** Hops load a leg like sprinting does, so they wait too, after an injury below the waist. */
export const noHops = (st, date) => { if (st.prefs?.off?.comeback || !st.plan) return false; return timeOff(st, date).some(o => o.kind === 'injured' && o.easyUntil >= date); };

// ---- changing the plan, and changing it back ----
const KEYS = ['type', 'title', 'parts', 'mins', 'hardMins', 'why', 'note', 'autoTT', 'keepTT', 'tuneUp', 'orig', 'light'];
const copy = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const weekOfSession = (plan, s) => plan.weeks.find(w => w.sessions.includes(s));

function put(plan, s, to, eased) {
  const w = weekOfSession(plan, s), before = {};
  for (const k of KEYS) if (s[k] !== undefined) before[k] = copy(s[k]);
  if (w) { w.mins = (w.mins || 0) + (to.mins || 0) - (s.mins || 0); w.hardMins = (w.hardMins || 0) + (to.hardMins || 0) - (s.hardMins || 0); }
  for (const k of KEYS) delete s[k];
  Object.assign(s, to, { eased: { ...eased, before } });
}
function back(plan, s) {
  const b = s.eased.before, w = weekOfSession(plan, s);
  if (s.orig) { // made lighter or shortened since: keep that, but "back to the full run" means the real one
    s.orig = { mins: b.mins, title: b.title, parts: b.parts, hardMins: b.hardMins, type: b.type };
    delete s.eased; return;
  }
  if (w) { w.mins = (w.mins || 0) + (b.mins || 0) - (s.mins || 0); w.hardMins = (w.hardMins || 0) + (b.hardMins || 0) - (s.hardMins || 0); }
  for (const k of KEYS) delete s[k];
  Object.assign(s, b); delete s.eased;
}

// A moved time trial you then changed yourself (another day, skipped, made easy), or whose
// old day has gone: it stays where it is from now on, and so does the easy run it left behind.
function settle(s, src) {
  s.autoTT = s.eased.before; s.keepTT = true; delete s.eased;
  if (src?.eased?.movedTo) delete src.eased;
}

/** The plan as written, from today on. Runs already done keep the version you ran. */
export function unease(plan, today) {
  if (!plan) return;
  const all = planSessions(plan), byId = new Map(all.map(s => [s.id, s]));
  const ran = s => s.done || s.runId || s.partial;
  for (const s of all) { // the moved tests first: they need to see where they came from
    if (s.eased?.kind !== 'test') continue;
    const src = byId.get(s.eased.from);
    if (!src?.eased || src.date < today || ran(src) || src.orig || ran(s) || s.orig || s.skipped === true || s.date !== s.eased.at) settle(s, src);
    else back(plan, s);
  }
  for (const s of all) if (s.eased && !ran(s) && s.date >= today) back(plan, s);
}

const easyParts = mins => ({ mins, hardMins: 0, title: `Easy ${mins} min`, parts: [{ label: 'Easy', mins, pace: 'E' }] });
const r5 = m => Math.max(10, Math.round(m / 5) * 5);
const inRest = s => !s.skipped || OUT.has(s.skipped);

/** Weeks a time trial could move to, from `from` on: [{ week, session, date }]. */
export function testWeeks(plan, from, { except = null, gap = 0 } = {}) {
  const weeks = plan?.weeks || [], out = [];
  const raceIdx = weeks.findIndex(w => w.sessions.some(s => s.type === 'race'));
  weeks.forEach((w, i) => {
    if (addDays(w.monday, 6) < from) return;
    if (w.phase === 'taper' || /taper|race/i.test(w.phaseLabel || '') || (raceIdx >= 0 && i >= raceIdx - 2)) return;
    const clash = weeks.some((q, j) => Math.abs(j - i) <= gap && q.sessions.some(s => s.id !== except && (s.type === 'tt' || s.type === 'race') && !(s.skipped && !s.done)));
    if (clash) return;
    const s = pick(w, [...(weeks[i - 1]?.sessions || []), ...w.sessions, ...(weeks[i + 1]?.sessions || [])], from);
    // Never the day before or after a long or hard run: tired legs make a useless test.
    const beside = s && [weeks[i - 1], w, weeks[i + 1]].some(q => q?.sessions.some(y => y.id !== s.id && y.id !== except && !y.noRun && !y.skipped && (HARD_TYPES.has(y.type) || /^long/.test(y.type)) && Math.abs(daysBetween(y.date, s.date)) === 1));
    if (s && !beside) out.push({ week: w, session: s, date: s.date });
  });
  return out;
}

const longest30 = (st, today) => {
  const rs = (st.runs || []).filter(r => r.date <= today && daysBetween(r.date, today) <= 30);
  return rs.length >= 4 ? Math.max(...rs.map(r => r.duration || 0)) / 60 : 0;
};

/**
 * Makes the plan fit what has happened (call inside a change to the state). Works from
 * the plan as written each time, so calling it again changes nothing.
 * Returns { easy: [sessions], moved: [{ title, from, to }] } for what is new.
 */
export function adaptPlan(st, today) {
  const plan = st.plan;
  if (!plan?.weeks) return { easy: [], moved: [] };
  const all = planSessions(plan);
  const was = new Map(all.filter(s => s.eased).map(s => [s.id, `${s.title}|${s.date}`]));
  unease(plan, today);
  const cb = comeback(st, today), moved = [];
  const free = s => !s.done && !s.runId && !s.partial && !s.noRun && s.date >= today && s.type !== 'race';
  // "Keep it hard" is your call, except with an injury.
  const kept = s => s.keep && !cb?.list.some(o => o.kind === 'injured' && o.easyUntil >= s.date);
  const raceWeek = s => { const w = weekOfSession(plan, s); return w?.sessions.some(q => q.type === 'race'); };

  if (cb) {
    // Time trials first: an all-out test waits for a week of normal running.
    for (const s of all.filter(q => q.type === 'tt' && free(q) && inRest(q) && !kept(q) && q.date < cb.testFrom)) {
      const near = weekOfSession(plan, s).sessions.filter(q => /^easy/.test(q.type) && !q.eased).map(q => q.mins);
      const mins = r5(Math.min(35, near.length ? Math.max(...near) : 30)), test = { type: 'tt', title: s.title, parts: copy(s.parts), mins: s.mins, hardMins: s.hardMins, why: s.why };
      const from = s.date, tune = !!s.tuneUp; // a race day can't be moved, only skipped
      const spot = tune ? null : testWeeks(plan, cb.testFrom, { except: s.id, gap: 2 })[0];
      // Past the easy days, a slot the test had borrowed gets its own session back.
      const own = s.autoTT && s.date > cb.easyUntil ? copy(s.autoTT) : null;
      put(plan, s, own || { type: 'easy', ...easyParts(mins) }, { why: cb.label, kind: cb.kind, until: cb.testFrom, movedTo: spot?.date || null, ...(spot ? {} : { next: all.filter(q => q.type === 'tt' && !q.skipped && q.date >= cb.testFrom).map(q => q.date).sort()[0] || null }) });
      if (spot) { put(plan, spot.session, test, { kind: 'test', from: s.id, day: from, at: spot.date }); moved.push({ title: test.title, from, to: spot.date, id: spot.session.id }); }
      else moved.push({ title: test.title, from, to: null, next: s.eased.next, id: s.id });
    }
    for (const s of all) {
      if (!free(s) || s.skipped || s.eased || kept(s) || raceWeek(s)) continue;
      const tag = { why: cb.label, kind: cb.kind, until: cb.easyUntil };
      const src = cb.list.filter(o => s.date > o.end || o.open);
      const share = Math.min(1, ...src.map(o => volumeShare(o.days, Math.max(0, Math.floor((daysBetween(o.end, s.date) - 1) / 7)))));
      if (s.date <= cb.easyUntil && (HARD_TYPES.has(s.type) || HARD_TYPES.has(s.orig?.type) && !s.light)) {
        const long = s.type === 'long_rp', mins = r5(s.mins * share);
        put(plan, s, { type: long ? 'long' : 'easy', ...easyParts(mins), ...(long ? { title: `Long run ${mins} min` } : {}) }, tag);
      } else if (s.type === 'easy_strides' && s.date < cb.stridesFrom && s.date <= cb.easyUntil) {
        const mins = r5((s.parts.find(p => p.pace === 'E')?.mins || s.mins - 6) * share);
        put(plan, s, { type: 'easy', ...easyParts(mins) }, tag);
      } else if (share < 1 && (s.type === 'easy' || s.type === 'long') && s.mins * share < s.mins - 2) {
        const mins = r5(s.mins * share);
        put(plan, s, { type: s.type, ...easyParts(mins), ...(s.type === 'long' ? { title: `Long run ${mins} min` } : {}) }, { ...tag, until: null, shorter: true });
      }
    }
  }
  // The next long run never jumps more than 10% past the longest of the last 30 days
  // (not at all while an injury is fresh), whatever the plan says.
  const top = longest30(st, today);
  if (top >= 20) for (const s of all) {
    if (!free(s) || s.skipped || kept(s) || raceWeek(s) || daysBetween(today, s.date) > 7 || !(s.type === 'long' || s.type === 'long_rp')) continue;
    const hurt = cb?.kind === 'injured' && s.date <= cb.easyUntil;
    const cap = Math.floor(hurt ? top : top * 1.1);
    if (s.mins <= cap + 2) continue;
    if (s.eased) { const w = weekOfSession(plan, s); w.mins += cap - s.mins; Object.assign(s, easyParts(cap), { title: `Long run ${cap} min` }); }
    else put(plan, s, { type: 'long', ...easyParts(cap), title: `Long run ${cap} min` }, { why: `your longest run in 30 days is ${Math.round(top)} min`, kind: hurt ? cb.kind : 'cap', until: null, shorter: true });
  }
  const fresh = s => s.eased && was.get(s.id) !== `${s.title}|${s.date}`;
  return { easy: all.filter(s => fresh(s) && s.eased.kind !== 'test' && s.eased.before.type !== 'tt'), moved: moved.filter(m => fresh(all.find(s => s.id === m.id))) };
}

/** One line for the plan's change log, or null. */
export function changeLine(res) {
  const bits = [];
  const why = res.easy.find(s => !s.eased.shorter)?.eased.why;
  const hard = res.easy.filter(s => !s.eased.shorter), short = res.easy.filter(s => s.eased.shorter);
  if (hard.length) bits.push(hard.length <= 2 ? `${hard.map(s => `${s.eased.before.title} on ${fmtDate(s.date)}`).join(' and ')} made easy` : `${hard.length} runs made easy, to ${fmtDate(hard.map(s => s.date).sort().pop())}`);
  if (short.length) bits.push(`${short.length === 1 ? `${short[0].eased.before.title} on ${fmtDate(short[0].date)}` : `${short.length} runs`} shortened`);
  for (const m of res.moved) bits.push(m.to ? `${m.title} moved from ${fmtDate(m.from)} to ${fmtDate(m.to)}` : `${m.title} on ${fmtDate(m.from)} made easy${m.next ? `, the next one is on ${fmtDate(m.next)}` : ''}`);
  return bits.length ? `${why ? `Easing back after ${why}: ` : ''}${bits.join('; ')}` : null;
}

/** Adapts the plan and writes what changed in its log. */
export function followPlan(st, today) {
  if (!st.plan) return null;
  const res = adaptPlan(st, today), line = changeLine(res);
  if (line) st.plan.changes = [...(st.plan.changes || []), { date: today, text: line[0].toUpperCase() + line.slice(1) }].slice(-200);
  return line;
}

// ---- your own changes ----
/** Moves a time trial to the week starting `monday`. Returns the new date, or null. */
export function moveTest(plan, id, monday, today) {
  const shown = planSessions(plan).find(q => q.id === id);
  if (shown?.eased?.kind === 'test' && planSessions(plan).some(q => q.id === shown.eased.from && q.eased && q.date >= today)) id = shown.eased.from;
  unease(plan, today);
  const s = planSessions(plan).find(q => q.id === id);
  if (!s || s.type !== 'tt' || s.done) return null;
  const spot = testWeeks(plan, today, { except: id }).find(o => o.week.monday === monday);
  if (!spot || spot.session.id === id) return null;
  const w = weekOfSession(plan, s), auto = s.autoTT && !s.keepTT;
  const pickKeys = q => Object.fromEntries(['type', 'title', 'parts', 'mins', 'hardMins', 'why', 'note', 'tuneUp'].filter(k => q[k] !== undefined).map(k => [k, copy(q[k])]));
  const swap = (wk, q, to) => { wk.mins = (wk.mins || 0) + (to.mins || 0) - (q.mins || 0); wk.hardMins = (wk.hardMins || 0) + (to.hardMins || 0) - (q.hardMins || 0); for (const k of KEYS) delete q[k]; Object.assign(q, to); };
  const test = pickKeys(s), under = pickKeys(spot.session);
  const near = w.sessions.filter(q => /^easy/.test(q.type)).map(q => q.mins);
  swap(w, s, s.autoTT ? pickKeys(s.autoTT) : { type: 'easy', ...easyParts(r5(Math.min(35, near.length ? Math.max(...near) : 30))) });
  swap(spot.week, spot.session, { ...test, autoTT: under, ...(auto ? {} : { keepTT: true }) });
  return spot.date;
}

/** A hard session as an easy run of about the same length. Undone with undoLighter. */
export function swapForEasy(s) {
  const orig = { mins: s.mins, title: s.title, parts: copy(s.parts), hardMins: s.hardMins, type: s.type };
  const mins = s.type === 'tt' ? 30 : r5(Math.min(s.mins || 30, s.type === 'long_rp' ? 999 : 45));
  const long = s.type === 'long_rp';
  if (!s.orig) s.orig = orig; else if (!s.orig.type) s.orig.type = s.type;
  Object.assign(s, easyParts(mins), { type: long ? 'long' : 'easy', light: { why: 'swap', from: s.orig.mins } });
  if (long) s.title = `Long run ${mins} min`;
}
