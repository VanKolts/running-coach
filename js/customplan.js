// A plan the runner already follows, loaded from a plan file instead of generated.
// The app then does everything else around it (ticks from Apple Health, Watch
// workouts, readiness, paces from tests) but never rewrites the plan itself.
//
// Plan file:
// { kind: 'run-coach-plan', version: 1, name, start: 'YYYY-MM-DD' (a Monday),
//   goal?: { type, date, targetSec, label }, easyHR?: { lo, hi, max },
//   phases?: { key: 'Label' },
//   weeks: [{ phase, recovery?, note?, days: [[session…] × 7, Monday first] }] }
// A session: { type, title, parts, mins?, hardMins?, noRun?, race?, note?, done? }.
import { SESSION_INFO, HARD_TYPES, sessionsOn, matchSession, completes } from './plan.js';
import { addDays, uuid, parseYmd } from './util.js';

export const PLAN_KIND = 'run-coach-plan';
export const isPlanFile = o => !!o && typeof o === 'object' && o.kind === PLAN_KIND;

const secs = str => {
  const m = /(\d+(?:\.\d+)?)\s*(min|s)\b/.exec(str || '');
  return m ? parseFloat(m[1]) * (m[2] === 'min' ? 60 : 1) : 0;
};
const HARD_PACES = new Set(['T', 'I', 'R', 'G', 'HM', 'M']);

// Running minutes of a session from its parts: warm-up + reps (recoveries between
// reps only) + cool-down. Strides and walk-backs are not counted.
export function partsMinutes(parts) {
  let total = 0, hard = 0;
  for (const p of parts || []) {
    if (p.reps) {
      const w = secs(p.work), r = secs(p.rec);
      if (!w || /stride|sprint/i.test(p.label || '')) continue; // strides and sprints: not counted as running time
      total += (p.reps * w + (p.reps - 1) * r) / 60;
      if (HARD_PACES.has(p.pace) || p.hard) hard += p.reps * w / 60;
    } else if (p.mins) {
      total += p.mins;
      if (HARD_PACES.has(p.pace)) hard += p.mins;
    }
  }
  return { mins: Math.round(total), hardMins: Math.round(hard) };
}

const fail = msg => { throw new Error(msg); };

export function planFromFile(file, now = new Date()) {
  if (!isPlanFile(file)) fail('This is not a plan file.');
  if (file.version !== 1) fail('This plan file is from a newer version of the app.');
  const start = file.start;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || '') || parseYmd(start).getDay() !== 1) fail('The plan has to start on a Monday.');
  if (!Array.isArray(file.weeks) || !file.weeks.length || file.weeks.length > 104) fail('The plan has no weeks.');
  const runDayCount = new Map(), strengthDayCount = new Map();
  const weeks = file.weeks.map((wk, i) => {
    const monday = addDays(start, i * 7);
    if (!Array.isArray(wk.days) || wk.days.length !== 7) fail(`Week ${i + 1} needs 7 days.`);
    const sessions = [];
    wk.days.forEach((day, d) => {
      const date = addDays(monday, d);
      for (const s of day || []) {
        if (!s || !SESSION_INFO[s.type]) fail(`Week ${i + 1}: unknown session type "${s?.type}".`);
        if (typeof s.title !== 'string' || !s.title) fail(`Week ${i + 1}: a session has no title.`);
        const parts = Array.isArray(s.parts) ? s.parts : [];
        const calc = partsMinutes(parts);
        const noRun = !!s.noRun || s.type === 'strength';
        sessions.push({
          id: uuid(), date, done: !!s.done, skipped: false, runId: null,
          type: s.type, title: s.title, parts,
          mins: Number.isFinite(s.mins) ? s.mins : noRun ? 20 : calc.mins,
          hardMins: Number.isFinite(s.hardMins) ? s.hardMins : HARD_TYPES.has(s.type) ? calc.hardMins : 0,
          ...(noRun ? { noRun: true } : {}), ...(s.race ? { race: true } : {}), ...(s.note ? { note: String(s.note) } : {}),
        });
        const dow = parseYmd(date).getDay();
        const m = noRun ? strengthDayCount : runDayCount;
        m.set(dow, (m.get(dow) || 0) + 1);
      }
    });
    const runs = sessions.filter(s => !s.noRun);
    const long = runs.find(s => s.type === 'long' || s.type === 'long_rp');
    const easies = runs.filter(s => s.type === 'easy' || s.type === 'easy_strides').map(s => s.mins).sort((a, b) => a - b);
    return {
      n: i + 1, monday, phase: wk.phase || 'base', phaseLabel: file.phases?.[wk.phase] || null, recovery: !!wk.recovery,
      mins: runs.reduce((t, s) => t + s.mins, 0), hardMins: runs.reduce((t, s) => t + (s.hardMins || 0), 0),
      sessions, notes: wk.note ? [String(wk.note)] : [],
      meta: { long: long ? long.mins : null, easy: easies.length ? easies[easies.length >> 1] : null },
    };
  });
  // Usual days: those used in at least a third of the weeks.
  const usual = m => [...m].filter(([, n]) => n >= weeks.length / 3).map(([d]) => d).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const total = weeks.reduce((t, w) => t + w.mins, 0), hard = weeks.reduce((t, w) => t + w.hardMins, 0);
  const goal = file.goal?.type ? { type: file.goal.type, date: file.goal.date || null, targetSec: file.goal.targetSec || null, ...(file.goal.label ? { label: file.goal.label } : {}) } : null;
  const plan = {
    id: uuid(), version: 2, createdAt: now.toISOString(), start, end: addDays(start, weeks.length * 7 - 1),
    raceDate: goal?.date || null,
    custom: { name: String(file.name || 'My plan'), loadedAt: now.toISOString().slice(0, 10) },
    ...(file.easyHR?.lo && file.easyHR?.hi ? { easyHR: { lo: +file.easyHR.lo, hi: +file.easyHR.hi, max: +(file.easyHR.max || file.easyHR.hi) } } : {}),
    input: { start, runDays: usual(runDayCount), strengthDays: usual(strengthDayCount), goal, custom: true },
    weeks, warnings: [], build: null,
    easyShare: total ? 1 - hard / total : 1,
    peakLong: Math.max(0, ...weeks.map(w => w.meta.long || 0)),
  };
  return { plan, goal };
}

// After loading: tick the plan off from runs already done. Runs from the old plan
// lose their link; each run since the start links to the planned run that day.
// A session the file already marks done takes a run on that day if there is one.
export function relinkRuns(plan, runs, today) {
  let n = 0;
  const inRange = r => r.date >= plan.start && r.date <= today;
  for (const r of runs) if (inRange(r)) delete r.sessionId;
  const ordered = runs.filter(inRange).sort((a, b) => (a.start || a.date).localeCompare(b.start || b.date));
  // Same-day runs first, so a moved run can't take a day that has its own run.
  for (const otherDays of [false, true]) for (const r of ordered) {
    if (r.sessionId) continue;
    const s = matchSession(plan, r, { otherDays });
    if (!s) continue;
    const ok = completes(r, s);
    // Marked done in the plan file stays done.
    s.done = ok || !!s.done; s.partial = !s.done; s.runId = r.id; r.sessionId = s.id; n++;
  }
  return n;
}

// Short description for the confirm sheet.
export function planSummary(plan) {
  const runs = plan.weeks.flatMap(w => w.sessions).filter(s => !s.noRun);
  return { weeks: plan.weeks.length, runs: runs.length, start: plan.start, end: plan.end, peakLong: plan.peakLong,
    hard: runs.filter(s => HARD_TYPES.has(s.type)).length, biggest: Math.max(...plan.weeks.map(w => w.mins)) };
}
