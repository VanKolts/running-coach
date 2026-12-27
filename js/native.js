// The bridge to the iPhone app. In a normal browser `native` is null and every
// helper here does nothing, so the website keeps working exactly as before.
//
// Security: the iPhone app only answers a fixed list of commands, only from the
// app's own bundled page (never from a website). The only things it writes to Apple Health
// are strength sessions and each run's effort score (see syncEfforts).

import { hrZones, paces, predictTime } from './science.js';
import { allSessions, GOALS, HARD_TYPES, findSession } from './plan.js';
import { runsOn } from './routes.js';
import { checkpointLegs, safeTexts, watchRoute } from './ideas.js';
import { isOn } from './features.js';
import { ymd, addDays, parseYmd, DAY_NAMES, fmtPace, fmtTime } from './util.js';
import { usualHour } from './fromhealth.js';
import { workoutSteps, REST_DEFAULT } from './views/workout.js';

const handler = typeof window !== 'undefined' ? window.webkit?.messageHandlers?.rc : null;
export const native = handler ? { platform: 'ios' } : null;
if (native) document.documentElement.classList.add('native');

// Ask the iPhone app to do something. Resolves with its answer; rejects with its error.
export function call(cmd, data = {}) {
  if (!handler) return Promise.reject(new Error('Not in the iPhone app'));
  return handler.postMessage({ cmd, data });
}

// ---------- small conveniences ----------
// Haptics, used sparingly: a result (tick, sync, error), a choice changing, or a
// chart point under the finger. Never on plain taps or navigation.
let lastSel = 0;
export const haptic = (style = 'light') => {
  if (!native) return;
  if (style === 'selection' || style === 'tick') { const t = performance.now(); if (t - lastSel < 35) return; lastSel = t; }
  call('haptic', { style }).catch(() => {});
};

export async function shareFile(name, mime, text) {
  return call('share.file', { name, mime, text });
}
export async function shareImage(name, blob) {
  const b64 = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = bad; r.readAsDataURL(blob); });
  return call('share.file', { name, mime: blob.type || 'image/png', base64: b64 });
}

// ---------- Apple Health ----------
// Reads new runs in batches, so a first sync of years of runs stays responsive.
// onBatch(runs, metricsDone) is called as each batch arrives.
export async function healthSync({ since, metricsSince, onProgress } = {}) {
  await call('health.authorize');
  const runs = [];
  let cursor = since || null, total = null;
  for (let i = 0; i < 200; i++) {
    const res = await call('health.workouts', { since: cursor, limit: 25 });
    total ??= res.total;
    runs.push(...res.workouts);
    onProgress?.(runs.length, total);
    if (!res.more) break;
    cursor = res.next;
  }
  const metrics = (await call('health.metrics', { since: metricsSince || addDays(ymd(), -730) })).metrics;
  return { workouts: runs, metrics };
}

// ---------- Apple Watch: planned sessions as WorkoutKit workouts ----------
// A neutral description the Swift side turns into CustomWorkout. Times in seconds,
// distances in metres, speeds in metres per second, heart rate in bpm.
const parseGoal = str => {
  const m = /(\d+(?:\.\d+)?)\s*(km|min|m|s)\b/.exec(str || '');
  if (!m) return null;
  const n = parseFloat(m[1]);
  return m[2] === 'km' ? { meters: n * 1000 } : m[2] === 'm' ? { meters: n } : m[2] === 'min' ? { seconds: n * 60 } : { seconds: n };
};

function alertFor(code, st) {
  const z = hrZones(st.profile);
  const p = st.profile?.vdot ? paces(st.profile.vdot) : null;
  const speed = secPerKm => 1000 / secPerKm;
  const around = (sec, f = 0.03) => ({ type: 'speed', lo: speed(sec * (1 + f)), hi: speed(sec * (1 - f)) });
  const own = st.plan?.easyHR;
  if (code === 'E' && own) return { type: 'hr', lo: own.lo, hi: own.hi };
  if (code === 'E') return z ? { type: 'hr', lo: z[1].lo, hi: z[1].hi } : p ? { type: 'speed', lo: speed(p.E[0]), hi: speed(p.E[1]) } : null;
  const dist = st.goal?.distance || GOALS[st.goal?.type]?.distance;
  if (code === 'G' && st.goal?.targetSec && dist) return around(st.goal.targetSec / (dist / 1000), 0.02);
  if (!p) return null;
  if (code === 'M') return around(p.M);
  if (code === 'HM') return around(p.HM);
  if (code === 'T' || code === 'I' || code === 'R') return around(p[code]);
  return null;
}

export function workoutSpec(s, st) {
  const plain = plainSpec(s, st);
  if (!plain) return null;
  const route = recorderRoute(s, st);
  const cp = checkpointSpec(s, st);
  // The Workout app gets the checkpoint legs; Run Coach's own recorder follows the
  // session's own steps (`plain`) and calls out the checkpoints from `route`.
  if (cp) return { ...cp, plain: { warmup: plain.warmup, blocks: plain.blocks, cooldown: plain.cooldown }, route };
  return route ? { ...plain, route } : plain;
}

const hardRunOf = st => r => r.kind === 'race' || r.kind === 'time trial' || HARD_TYPES.has(findSession(st.plan, r.sessionId)?.session?.type);

// Checkpoint places and ghost times for the Watch recorder (see watchRoute).
function recorderRoute(s, st) {
  if (!s.routeId || !isOn('checkpoints', st)) return null;
  const rt = st.routes?.find(r => r.id === s.routeId);
  if (!rt) return null;
  const hard = HARD_TYPES.has(s.type), isHard = hardRunOf(st);
  const runs = runsOn(st, rt).filter(r => r.date < s.date && isHard(r) === hard);
  return watchRoute(rt, runs, { hard, bubble: st.prefs?.bubble?.r ? st.prefs.bubble : null });
}

function plainSpec(s, st) {
  if (s.noRun) return null;
  const steps = [];
  for (const part of s.parts || []) {
    const alert = alertFor(part.pace, st);
    if (part.reps) {
      const work = parseGoal(part.work), rec = parseGoal(part.rec);
      steps.push({ kind: 'block', iterations: part.reps, steps: [
        { purpose: 'work', ...(work || {}), alert, name: part.label },
        ...(part.rec ? [{ purpose: 'recovery', ...(rec || {}), name: 'Recover' }] : []),
      ] });
    } else {
      steps.push({ kind: 'step', ...(part.mins ? { seconds: part.mins * 60 } : part.dist ? { meters: part.dist } : {}), alert, name: part.label });
    }
  }
  // Warm-up and cool-down are the first and last plain steps when there is a block in between.
  const hasBlock = steps.some(x => x.kind === 'block');
  let warmup = null, cooldown = null;
  if (hasBlock && steps[0]?.kind === 'step') warmup = steps.shift();
  if (hasBlock && steps.at(-1)?.kind === 'step') cooldown = steps.pop();
  const blocks = steps.map(x => x.kind === 'block' ? x : { kind: 'block', iterations: 1, steps: [{ ...x, purpose: 'work' }] });
  return { id: s.id, date: s.date, name: s.title, warmup, blocks, cooldown };
}

// An easy run on a saved route with checkpoints: one step per leg, so the Workout app
// buzzes at each checkpoint, with the session's own easy alert. Intervals keep their steps.
function checkpointSpec(s, st) {
  if (!s.routeId || !isOn('checkpoints', st)) return null;
  const rt = st.routes?.find(r => r.id === s.routeId);
  if (!rt) return null;
  const hardRun = hardRunOf(st);
  const easyRuns = runsOn(st, rt).filter(r => r.date < s.date && !hardRun(r));
  const p = st.profile?.vdot ? paces(st.profile.vdot) : null;
  const L = checkpointLegs(s, rt, easyRuns, p ? { easyPace: (p.E[0] + p.E[1]) / 2 } : {});
  if (!L) return null;
  const alert = alertFor('E', st);
  const blocks = [{ kind: 'block', iterations: L.laps, steps: L.legs.map(l => ({ purpose: 'work', meters: l.m, alert, name: l.name })) }];
  if (L.extra) blocks.push({ kind: 'block', iterations: 1, steps: [{ purpose: 'work', seconds: L.extra, alert, name: 'Easy to finish' }] });
  return { id: s.id, date: s.date, name: `${s.title} · ${rt.name}`.slice(0, 60), warmup: null, blocks, cooldown: null,
    checkpoints: rt.cps.map(c => c.name), laps: L.laps };
}

let schedTimer = null, lastSent = '';
// Keep the next 7 days of runs on the Watch. Called after anything changes; it only
// talks to the phone when the list actually changed.
export function syncWatch(st) {
  if (!native || !st.plan || st.sync?.watch === false) return;
  clearTimeout(schedTimer);
  schedTimer = setTimeout(async () => {
    const today = ymd(), end = addDays(today, 7);
    const specs = allSessions(st.plan).filter(s => s.date >= today && s.date < end && !s.done && !s.skipped).map(s => { const w = workoutSpec(s, st); if (w) w.hour = usualHour(st.runs, parseYmd(s.date).getDay(), today); return w; }).filter(Boolean);
    const key = JSON.stringify(specs);
    if (key === lastSent) return;
    try { await call('watch.schedule', { workouts: specs }); lastSent = key; } catch (e) { console.warn('Watch schedule failed', e); }
  }, 1500);
}

// ---------- Home Screen widget and Watch app ----------
// A small summary (no health data) that the widget and the Watch app show.
let snapTimer = null, lastSnap = '';
export function sendSnapshot(st) {
  if (!native) return;
  clearTimeout(snapTimer);
  snapTimer = setTimeout(() => {
    const today = ymd();
    const sessions = st.plan ? allSessions(st.plan) : [];
    const runOf = s => s && { id: s.id, date: s.date, day: DAY_NAMES[parseYmd(s.date).getDay()], title: s.title, mins: s.mins || null, kind: kindOf(s), done: !!s.done, skipped: !!s.skipped, parts: (s.parts || []).map(p => p.reps ? `${p.reps} × ${p.work}` : p.mins ? `${p.mins}′ ${p.label.toLowerCase()}` : p.dist ? `${p.dist >= 1000 ? p.dist / 1000 + ' km' : p.dist + ' m'} ${p.label.toLowerCase()}` : p.label), workout: s.type === 'strength' ? strengthSpec(s, st) : workoutSpec(s, st) };
    const withCps = r => { if (r?.workout?.checkpoints) r.parts = [...r.parts, `Buzzes at ${r.workout.checkpoints.join(', ')}${r.workout.laps > 1 ? `, ${r.workout.laps} laps` : ''}`]; return r; };
    // Strength days go to the Watch too (a timed strength workout in the Workout app),
    // so they're no longer shown there as rest days.
    const shown = s => !s.noRun || s.type === 'strength';
    const todays = sessions.filter(s => s.date === today && shown(s)).sort((a, b) => (a.noRun ? 1 : 0) - (b.noRun ? 1 : 0));
    const week = st.plan?.weeks.find(w => w.sessions.some(s => s.date === today)) || null;
    const runs = week ? week.sessions.filter(s => !s.noRun) : [];
    const snap = {
      generated: new Date().toISOString(),
      today: withCps(runOf(todays[0])) || null,
      restDay: !!st.plan && !todays.length,
      week: week ? { n: week.n, of: st.plan.weeks.length, done: runs.filter(s => s.done).length, runs: runs.length,
        doneMins: runs.filter(s => s.done).reduce((a, s) => a + (s.mins || 0), 0), mins: runs.reduce((a, s) => a + (s.mins || 0), 0) } : null,
      next: sessions.filter(s => s.date > today && shown(s)).slice(0, 4).map(s => withCps(runOf(s))),
      goal: st.goal?.date ? { label: st.goal.label || null, date: st.goal.date } : null,
      paces: watchPaces(st),
      safe: safeForWatch(st, today),
    };
    const key = JSON.stringify({ ...snap, generated: 0 });
    if (key === lastSnap) return;
    lastSnap = key;
    call('snapshot', snap).catch(e => console.warn('Snapshot failed', e));
  }, 800);
}
// A strength session for the Watch's own strength player: the same exercises, sets,
// reps and starting weights as the phone's player, plus the rest between sets.
function strengthSpec(s, st) {
  let exercises = [];
  try {
    exercises = workoutSteps(s, st).map(e => ({ name: e.name, sets: e.sets, reps: String(e.reps || ''), hold: e.hold || 0, kg: e.kg || 0, perHand: !!e.perHand }));
  } catch (e) { console.warn('Strength steps failed', e); }
  return { strength: true, minutes: s.mins || 20, name: s.title, rest: REST_DEFAULT, exercises };
}

// Safe home: after the leaving text, the back-by time and the two texts, so the Watch
// can ask "Back yet?" then. Ivan sends them himself; nothing is sent automatically, and
// no place or health data goes with them.
function safeForWatch(st, today) {
  const sf = st.prefs?.safe;
  if (!sf || sf.date !== today || sf.home || !isOn('safehome', st)) return null;
  const se = st.plan ? findSession(st.plan, sf.sessionId)?.session : null;
  const T = safeTexts(se, new Date(sf.left));
  return { left: sf.left, back: sf.back, home: T.home, late: T.late };
}

// Training paces for the Watch's Paces card: worked out from the fitness score, no
// heart rate or other health data.
function watchPaces(st) {
  const v = st.profile?.vdot, p = v ? paces(v) : null;
  if (!p) return null;
  const f = x => fmtPace(x, false);
  return {
    vdot: Math.round(v * 10) / 10,
    half: fmtTime(predictTime(v, 21097.5)),
    rows: [
      { name: 'Easy', value: `${f(Math.min(...p.E))}–${f(Math.max(...p.E))}` },
      { name: 'Threshold', value: f(p.T) },
      { name: 'Interval', value: f(p.I) },
      { name: 'Half marathon', value: f(p.HM) },
    ],
  };
}
function kindOf(s) {
  if (s.type === 'strength') return 'strength';
  if (s.type === 'long') return 'long';
  if (s.type === 'tt' || s.type === 'race') return 'test';
  if (['fartlek', 'interval', 'threshold', 'reps', 'long_rp'].includes(s.type)) return 'quality';
  return 'easy';
}

// ---------- Effort in the Fitness app ----------
// Each Apple Health run you rate (how hard it felt, 1–10) gets that number in its
// Effort box in Fitness. Sent a few seconds after the rating settles, one run at a
// time; a run is sent again only when its rating changes. Off with prefs.healthEffort.
let effortTimer = null, effortBusy = false;
export function syncEfforts(getState, markSent) {
  if (!native) return;
  clearTimeout(effortTimer);
  effortTimer = setTimeout(async () => {
    const st = getState();
    if (effortBusy || st.prefs?.healthEffort === false) return;
    const due = st.runs.filter(r => r.hkId && r.rpe >= 1 && r.rpe <= 10 && r.rpeSent !== r.rpe).slice(-20);
    if (!due.length) return;
    effortBusy = true;
    try {
      for (const r of due) {
        try { await call('health.effort', { uuid: r.hkId, score: r.rpe }); markSent(r.id, r.rpe); }
        catch { break; }   // not allowed or Health unavailable: try again next time
      }
    } finally { effortBusy = false; }
  }, 4000);
}
