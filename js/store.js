// All app data lives in one object in localStorage, on this device only.
// Backups are plain JSON files the user downloads and loads back.

import { refreshFitness } from './fitness.js';
import { uuid } from './util.js';

const KEY = 'runcoach.v1';
// In the iPhone app, data is kept in a file inside the app (protected by iOS while
// the phone is locked) and the Gemini key in the iOS Keychain. The app hands both
// over at start-up as window.__RC_STATE / window.__RC_KEY.
const NATIVE = typeof window !== 'undefined' ? window.webkit?.messageHandlers?.rc : null;
const VERSION = 1;

function blank() {
  return {
    v: VERSION,
    profile: null,      // see onboarding.js for the fields
    doubtful: [],       // workouts that can't be real runs, kept out of every statistic
    goal: null,         // { type, distance, date, targetSec }
    plan: null,         // see plan.js
    runs: [],           // logged runs, newest first
    metrics: [],        // { id, date, kind: 'rhr'|'hrv'|'vo2'|'weight'|'sleep', value }
    checkins: [],       // { id, date, sleep, legs, stress, note }
    niggles: [],        // { id, date, where, pain, note, resolved }
    shoes: [],          // { id, name, startKm, added, retired }
    routes: [],         // saved routes, see routes.js
    ai: { key: '', model: '' },
    sync: { health: null },  // iPhone app: when Apple Health was last read
    chat: [],           // { role: 'user'|'model', text, at }
    prefs: {},          // app choices (coach tone, what the AI sees, switched-off features…)
  };
}

let loadFailed = false;
let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = NATIVE ? (window.__RC_STATE || localStorage.getItem(KEY)) : localStorage.getItem(KEY);
    const s = raw ? migrate(JSON.parse(raw)) : blank();
    if (NATIVE) {
      if (typeof window.__RC_KEY === 'string' && window.__RC_KEY) s.ai.key = window.__RC_KEY;
      delete window.__RC_STATE; delete window.__RC_KEY;
    }
    return s;
  } catch (e) {
    console.error('Could not read saved data', e);
    loadFailed = true;
    return blank();
  }
}

// Fill in any field a newer version added, so old saves keep loading.
function migrate(s) {
  const b = blank();
  for (const k of Object.keys(b)) if (s[k] === undefined) s[k] = b[k];
  if (!Array.isArray(s.doubtful)) s.doubtful = [];
  setAside(s);
  s.v = VERSION;
  return s;
}

// ---- workouts that can't be real runs ----
// Apple Health keeps some odd "runs": a workout left recording for hours, a walk saved
// as a run, a GPS glitch. They would wreck long-run, best-effort and load numbers, so
// they are kept apart in state.doubtful (out of every statistic) until you say otherwise.
export function runDoubt(r) {
  if (r.trusted) return null;
  const km = (r.distance || 0) / 1000, sec = r.duration || 0;
  if (sec > 5 * 3600) return `${Math.floor(sec / 3600)} hours long: probably a workout left recording`;
  if (km >= 0.5 && sec / km > 15 * 60) { const p = sec / km; return `${Math.floor(p / 60)} min per km, slower than walking: probably left recording or a walk`; }
  if (km >= 1 && sec / km < 160) return 'Faster than the world record: probably a GPS glitch';
  if (km < 0.3 && km > 0 && sec > 15 * 60) return 'Almost no distance for the time';
  return null;
}
function setAside(s) {
  const keep = [];
  for (const r of s.runs || []) {
    const why = runDoubt(r);
    if (!why) { keep.push(r); continue; }
    s.doubtful.push({ ...r, doubt: why });
    for (const w of s.plan?.weeks || []) for (const se of w.sessions) if (se.runId === r.id) { se.runId = null; se.done = false; se.partial = false; }
  }
  s.runs = keep;
}
/** "It was a run": back into the log, and never questioned again. */
export function trustRun(id) {
  const r = state.doubtful.find(x => x.id === id);
  if (!r) return;
  state.doubtful = state.doubtful.filter(x => x.id !== id);
  delete r.doubt; r.trusted = true;
  state.runs.push(r);
  state.runs.sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date));
  refreshFitness(state);
  save();
}
/** Delete it: only a marker stays (start time, no data), so a later sync doesn't bring it back. */
export function dropDoubtful(id) {
  const r = state.doubtful.find(x => x.id === id);
  if (r) { for (const k of Object.keys(r)) if (!['id', 'start', 'date'].includes(k)) delete r[k]; r.dropped = true; }
  save();
}

export function get() { return state; }

let nativeTimer = null, nativeKey = null;
function saveNative() {
  clearTimeout(nativeTimer);
  nativeTimer = null;
  // Never overwrite data we couldn't read with an empty plan (the app also keeps a backup).
  if (loadFailed) { console.error('Not saving: saved data could not be read'); return; }
  const copy = { ...state, ai: { ...state.ai, key: '' } };
  const msg = { json: JSON.stringify(copy) };
  if (state.ai.key !== nativeKey) msg.key = state.ai.key || '';
  NATIVE.postMessage({ cmd: 'state.save', data: msg }).then(() => { if ('key' in msg) nativeKey = msg.key; }, e => console.error('Save failed', e));
}
if (NATIVE) {
  nativeKey = state.ai.key || ''; // what the Keychain already holds
  // Write straight away when the app goes to the background.
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && nativeTimer) saveNative(); });
}

// Writing everything is the heaviest thing the app does (megabytes of runs), so on the phone
// it waits until no animation is playing, up to 1.5 s; going to the background writes at once.
const animating = () => document.getAnimations?.().some(a => a.playState === 'running' && a.effect?.getComputedTiming?.().iterations !== Infinity);
function scheduleNative(delay, waited = 0) {
  clearTimeout(nativeTimer);
  nativeTimer = setTimeout(() => {
    if (waited < 1500 && animating()) { scheduleNative(300, waited + 300); return; }
    saveNative();
  }, delay);
}

export function save() {
  if (NATIVE) {
    scheduleNative(600);
    for (const fn of listeners) fn(state);
    return;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    alert('Your browser refused to save: storage is full. Export a backup, then remove old run details under You.');
    throw e;
  }
  for (const fn of listeners) fn(state);
}

// The plan follows what happened (comeback.js): app.js hands the rule over, and it runs
// after every change. It must never stop a save.
let follow = null;
export function onEachChange(fn) { follow = fn; }
function followed() { try { return follow?.(state) || null; } catch (e) { console.error('Could not adapt the plan', e); return null; } }

export function update(fn) { fn(state); followed(); save(); }
/** For a new day with nothing else changed: saves only if the plan did change. */
export function refollow() { const line = followed(); if (line) save(); return line; }

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function reset() { state = blank(); save(); }

export function exportJSON() {
  const copy = JSON.parse(JSON.stringify(state));
  copy.ai = { key: '', model: copy.ai?.model || '' }; // never put the API key in a backup file
  return JSON.stringify(copy, null, 1);
}

// Replace everything with a backup file's contents. Returns the new state.
export function importJSON(text) {
  const s = JSON.parse(text);
  if (typeof s !== 'object' || !s) throw new Error('That file is not a backup.');
  const key = state.ai?.key || '';
  state = migrate(s);
  if (!state.ai.key) state.ai.key = key;
  for (const list of ['runs', 'metrics', 'checkins', 'niggles', 'shoes']) {
    for (const item of state[list]) if (!item.id) item.id = uuid();
  }
  if (state.profile) state.profile.lastBackup = new Date().toISOString().slice(0, 10);
  followed();
  save();
  return state;
}

// ---- runs and metrics ----

export function addRuns(newRuns) {
  // Skip a run that is already logged: same start minute and distance within 2%.
  const added = [];
  for (const r of newRuns) {
    const dup = state.runs.find(o => o.start && r.start && Math.abs(new Date(o.start) - new Date(r.start)) < 120000
      && Math.abs((o.distance || 0) - (r.distance || 0)) <= 0.02 * Math.max(o.distance || 0, r.distance || 0) + 50);
    // A hand-entered run (or one marked approximate) that the import now has for real:
    // same day (±20 days if approximate) and distance within 5%. Keep its id, ticks and notes.
    const manual = !dup && state.runs.find(o => (o.source === 'manual' || o.approx) && !o.samples?.length && o.distance && r.distance
      && Math.abs(new Date(o.date) - new Date(r.date)) <= (o.approx ? 20 : 0.6) * 864e5
      && Math.abs(o.distance - r.distance) <= 0.05 * o.distance);
    if (manual) {
      const keep = { id: manual.id, sessionId: manual.sessionId, rpe: manual.rpe, notes: manual.notes, kind: manual.kind };
      for (const k of Object.keys(manual)) delete manual[k];
      Object.assign(manual, r, keep);
      added.push(manual);
      continue;
    }
    if (dup) {
      // Enrich a manual or summary-only run with detail from the import.
      if (!dup.samples?.length && r.samples?.length) Object.assign(dup, { samples: r.samples, splits: r.splits, elevGain: r.elevGain ?? dup.elevGain, route: r.route });
      continue;
    }
    if (!r.id) r.id = uuid();
    const why = runDoubt(r);
    if (why) {
      // Set aside, once: the next sync brings the same workout again.
      const seen = state.doubtful.some(o => o.start && r.start && Math.abs(new Date(o.start) - new Date(r.start)) < 120000);
      if (!seen) state.doubtful.push({ ...r, doubt: why });
      continue;
    }
    state.runs.push(r);
    added.push(r);
  }
  state.runs.sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date));
  if (added.length) refreshFitness(state);
  return added;
}

export function addMetrics(list) {
  // One value per kind per day: the newest import wins.
  const byKey = new Map(state.metrics.map(m => [m.kind + '|' + m.date, m]));
  let n = 0;
  for (const m of list) {
    const k = m.kind + '|' + m.date;
    const old = byKey.get(k);
    if (old) { if (old.value !== m.value) { old.value = m.value; n++; } }
    else { const item = { id: uuid(), ...m }; state.metrics.push(item); byKey.set(k, item); n++; }
  }
  state.metrics.sort((a, b) => a.date.localeCompare(b.date));
  return n;
}

export function metricSeries(kind) {
  // Oldest first, so the last item is always the latest reading.
  return state.metrics.filter(m => m.kind === kind).sort((a, b) => a.date.localeCompare(b.date));
}

export function latestMetric(kind) {
  const s = metricSeries(kind);
  return s.length ? s[s.length - 1] : null;
}
