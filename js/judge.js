// What your own data says, in a line each: the last run, this week and one tip; the last run like
// a planned one; and every stretch of time off in one list. Pure functions, so whichever layout is
// chosen for Today, the session details and time off only has to draw them.
import { planSessions, allSessions, counts, plannedMins, weekOf, HARD_TYPES } from './plan.js';
import { hrZones, runZones } from './science.js';
import { pacingAnalysis } from './analysis.js';
import { sleepDebt } from './insights.js';
import { painAdvice } from './pain.js';
import { addDays, daysBetween, fmtTime, ymd } from './util.js';

const EASY = new Set(['easy', 'easy_strides', 'recovery']);
const group = t => (EASY.has(t) ? 'easy' : t);
const at = r => r.start || r.date;

/** Runs done for a session of the same kind and about the same length, newest first. */
export function runsLike(st, s, { n = 4, before = s.date } = {}) {
  const runs = new Map((st.runs || []).map(r => [r.id, r]));
  return planSessions(st.plan).filter(q => q.id !== s.id && q.runId && q.date < before && group(q.type) === group(s.type)
    && (!s.mins || !q.mins || Math.abs(q.mins / s.mins - 1) <= 0.3) && runs.has(q.runId))
    .map(q => ({ session: q, run: runs.get(q.runId) })).sort((a, b) => (at(b.run) > at(a.run) ? 1 : -1)).slice(0, n);
}

/** One thing that went well and one to change, from a run's own numbers. Either can be null. */
export function sayRun(run, type, st) {
  const hard = HARD_TYPES.has(type), z = hrZones(st.profile), sec = z && runZones(run, z);
  const total = sec ? sec.reduce((a, b) => a + b, 0) : 0, min = x => Math.round(x / 60);
  const good = [], better = [];
  if (!hard && total > 300) {
    const easy = sec[0] + sec[1], over = total - easy;
    if (over / total > 0.35) better.push({ id: 'fast', head: 'Too fast for an easy day', text: `${min(over)} of ${min(total)} minutes were above zone 2. Start the next one slower.` });
    else if (easy / total >= 0.7) good.push({ id: 'easy', head: 'A proper easy run', text: `${min(easy)} of ${min(total)} minutes were in zone 2 or below.` });
  }
  const full = (run.splits || []).filter(q => q.km >= 0.99).map(q => q.sec), p = full.length >= 3 ? pacingAnalysis(run) : null;
  if (p && !hard) { // splits say nothing about a session with fast and slow parts
    const spread = Math.round(Math.max(...full) - Math.min(...full));
    if (full[0] === Math.min(...full) && spread > 12) better.push({ id: 'start', head: 'Start slower', text: `The first kilometre was your fastest (${fmtTime(full[0])}).` });
    else if (p.even || spread <= 12) good.push({ id: 'even', head: 'Even pace', text: `${spread} seconds between your fastest and slowest kilometre.` });
  }
  if (run.rpe && !hard && run.rpe >= 6) better.push({ id: 'felt', head: 'It felt hard', text: `You gave an easy run ${run.rpe} out of 10. Slow down, or rest if it keeps happening.` });
  return { good: good[0] || null, better: better[0] || null };
}

/** The three judgements for Today, and which one matters most: pain, then easy runs too fast, then the week, then the tip. */
export function judgements(st, today = ymd()) {
  const out = { last: null, week: null, tip: null, main: null };
  const run = (st.runs || []).filter(r => r.date <= today && !r.cross).reduce((a, r) => (!a || at(r) > at(a) ? r : a), null);
  const type = run && (planSessions(st.plan).find(s => s.runId === run.id)?.type || (run.kind === 'race' || run.kind === 'time trial' ? 'tt' : 'easy'));
  if (run) {
    const ago = daysBetween(run.date, today), said = sayRun(run, type, st), x = said.better || said.good;
    const facts = [run.distance ? `${(run.distance / 1000).toFixed(2)} km` : null, fmtTime(run.duration), run.avgHR ? `${Math.round(run.avgHR)} bpm average` : null].filter(Boolean).join(', ');
    out.last = ago > 6 ? { id: 'ago', head: `Your last run was ${ago} days ago`, text: '', why: facts } : { id: x?.id || 'done', head: x?.head || 'Run done', text: x?.text || '', why: facts, care: !!said.better };
  }
  const pain = (st.niggles || []).filter(n => !n.resolved).map(n => ({ n, a: painAdvice(n) })).find(q => q.a.level !== 'green' && daysBetween((q.n.log || []).at(-1)?.date || q.n.date, today) <= 10);
  const w = st.plan && weekOf(st.plan, today);
  if (w) {
    const mine = w.sessions.filter(counts), done = mine.filter(s => s.done).length, missed = mine.filter(s => !s.done && s.date < today).length;
    const rested = w.sessions.filter(s => !s.noRun && !counts(s)).length, left = mine.length - done - missed;
    const why = `${done} of ${mine.length} runs done${missed ? `, ${missed} missed` : ''}${rested ? `, ${rested} rested` : ''}`;
    out.week = rested && !left ? { id: 'rest', head: 'Resting is the plan', text: 'This doesn\u2019t count as missed, and your streak is safe.', why }
      : missed ? { id: 'missed', head: missed === 1 ? 'One run missed' : `${missed} runs missed`, text: left ? `${left} left this week. No need to make up for it.` : 'Carry on with next week as planned.', why, care: missed > 1 }
      : { id: 'on', head: left ? 'On track' : 'Week done', text: left ? `${left} ${left === 1 ? 'run' : 'runs'} to go, ${plannedMins(w)} minutes planned.` : 'Every run done. Rest well.', why };
  }
  const debt = sleepDebt(st, today), hot = allSessions(st.plan).filter(s => s.runId && s.date <= today && daysBetween(s.date, today) <= 21 && (EASY.has(s.type) || s.type === 'long'))
    .map(s => st.runs.find(r => r.id === s.runId)).filter(Boolean).slice(-3).filter(r => sayRun(r, 'easy', st).better?.id === 'fast').length;
  out.tip = pain ? { id: 'pain', head: 'Look after the sore spot first', text: [pain.a.title, pain.a.why[0]].filter(Boolean).join('. '), why: 'Your pain log' }
    : hot >= 2 ? { id: 'talk', head: 'Use the talk test', text: 'If you can\u2019t say a full sentence, slow down until you can.', why: `${hot} of your last 3 easy runs were too fast` }
    : debt && debt.avg < 7.5 ? { id: 'sleep', head: 'Get to bed earlier', text: `You\u2019ve averaged ${debt.avg.toFixed(1)} hours of sleep this week. Aim for 8 or more.`, why: `Sleep from Apple Health, ${debt.nights} nights` } : null;
  out.main = pain ? 'tip' : out.last?.care ? 'last' : out.week?.care ? 'week' : out.tip ? 'tip' : out.week ? 'week' : out.last ? 'last' : null;
  return out;
}

const NAMES = { ill: 'Ill', injured: 'Injured' };
/** Illness, injury rest, colds, busy and travel weeks in one list, newest first. */
export function interruptions(st) {
  const out = [], all = planSessions(st.plan).slice().sort((a, b) => a.date.localeCompare(b.date));
  for (const s of all) {
    if (s.done || !NAMES[s.skipped]) continue;
    const b = out.find(q => q.kind === s.skipped && daysBetween(q.end, s.date) <= 4 && !all.some(r => r.done && !r.noRun && r.date > q.end && r.date < s.date));
    if (b) { b.end = s.date; b.ids.push(s.id); } else out.push({ id: `${s.skipped}-${s.date}`, kind: s.skipped, title: NAMES[s.skipped], start: s.date, end: s.date, ids: [s.id] });
  }
  if (st.mild?.date) out.push({ id: 'mild', kind: 'mild', title: 'A cold, easy runs only', start: st.mild.date, end: addDays(st.mild.date, (st.mild.days || 3) - 1), ids: [] });
  for (const w of st.plan?.weeks || []) for (const k of ['busy', 'travel']) if (w[k]) out.push({ id: `${k}-${w.n}`, kind: k, title: k === 'busy' ? 'Busy week' : 'Travel week', start: w.monday, end: addDays(w.monday, 6), week: w.n, ids: [] });
  return out.sort((a, b) => b.start.localeCompare(a.start));
}

/** Takes illness, injury rest or a cold off the plan (busy and travel weeks undo themselves in review.js). Returns what puts it back. */
export function removeInterruption(x, it) {
  if (it.kind === 'mild') { const was = x.mild; delete x.mild; return y => { y.mild = was; }; }
  const was = planSessions(x.plan).filter(s => it.ids.includes(s.id)).map(s => [s.id, s.skipped, s.niggleId]);
  const illness = x.illness;
  for (const s of planSessions(x.plan)) if (it.ids.includes(s.id)) { s.skipped = false; delete s.niggleId; }
  if (it.kind === 'ill' && illness && illness.date >= addDays(it.start, -3) && illness.date <= it.end) delete x.illness;
  return y => { for (const [id, sk, nid] of was) { const s = planSessions(y.plan).find(q => q.id === id); if (s && !s.done) { s.skipped = sk; if (nid) s.niggleId = nid; } } if (illness) y.illness = illness; };
}
