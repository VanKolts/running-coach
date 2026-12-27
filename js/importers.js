// Getting runs in: GPX files, and Apple Health's "Export All Health Data"
// (export.zip, or the export.xml inside it). Everything is read in the browser;
// nothing is uploaded anywhere.

import { ymd, uuid, mean, sleepByNight } from './util.js';

// ---------- GPX ----------

const R = 6371000;
function haversine(a, b) {
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Parse a GPX file into track points [{time(ms), lat, lon, ele, hr}].
export function parseGpxPoints(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('This file is not valid GPX.');
  const pts = [];
  for (const el of doc.getElementsByTagNameNS('*', 'trkpt')) {
    const lat = parseFloat(el.getAttribute('lat')), lon = parseFloat(el.getAttribute('lon'));
    const timeEl = el.getElementsByTagNameNS('*', 'time')[0];
    const eleEl = el.getElementsByTagNameNS('*', 'ele')[0];
    // Heart rate lives in an extension: gpxtpx:hr, ns3:hr, or just <hr>.
    let hr = null;
    for (const c of el.getElementsByTagNameNS('*', 'hr')) { hr = parseFloat(c.textContent); break; }
    if (!isFinite(lat) || !isFinite(lon)) continue;
    pts.push({ time: timeEl ? Date.parse(timeEl.textContent.trim()) : null, lat, lon, ele: eleEl ? parseFloat(eleEl.textContent) : null, hr: isFinite(hr) ? hr : null });
  }
  if (!pts.length) throw new Error('No track points in this file. Is it a planned route rather than a recorded run?');
  if (pts.some(p => p.time == null || !isFinite(p.time))) throw new Error('This GPX has no times, so it is a route, not a recorded run.');
  return pts;
}

// Turn track points (plus optional separate HR samples) into a run.
export function runFromPoints(pts, hrSamples = null, meta = {}) {
  pts = pts.slice().sort((a, b) => a.time - b.time);
  const t0 = pts[0].time;
  let d = 0, gain = 0, eleSmooth = pts[0].ele;
  const samples = [{ t: 0, d: 0, hr: pts[0].hr, e: eleSmooth ?? null }];
  for (let i = 1; i < pts.length; i++) {
    const step = haversine(pts[i - 1], pts[i]);
    if (step < 100) d += step; // ignore GPS jumps
    if (pts[i].ele != null && eleSmooth != null) {
      const next = eleSmooth + (pts[i].ele - eleSmooth) * 0.3; // light smoothing, so GPS noise isn't counted as climb
      if (next > eleSmooth) gain += next - eleSmooth;
      eleSmooth = next;
    }
    samples.push({ t: (pts[i].time - t0) / 1000, d, hr: pts[i].hr, e: eleSmooth ?? null });
  }
  // Merge separate HR samples (from Health records) by time.
  if (hrSamples?.length) {
    const hs = hrSamples.slice().sort((a, b) => a.time - b.time);
    let j = 0;
    for (const s of samples) {
      const at = t0 + s.t * 1000;
      while (j < hs.length - 1 && Math.abs(hs[j + 1].time - at) <= Math.abs(hs[j].time - at)) j++;
      if (Math.abs(hs[j].time - at) < 30000) s.hr = hs[j].hr;
    }
  }
  const duration = meta.duration || samples[samples.length - 1].t;
  const distance = meta.distance || d;
  const hrs = samples.map(s => s.hr).filter(Boolean);
  const run = {
    id: uuid(), source: meta.source || 'gpx', kind: 'run',
    start: new Date(t0).toISOString(), date: ymd(new Date(t0)),
    distance, duration,
    avgHR: meta.avgHR || (hrs.length ? Math.round(mean(hrs)) : null),
    maxHR: meta.maxHR || (hrs.length ? Math.max(...hrs) : null),
    elevGain: meta.elevGain ?? (pts.some(p => p.ele != null) ? Math.round(gain) : null),
    splits: splitsFrom(samples),
    samples: downsample(samples, 400),
    route: downsampleRoute(pts, 150),
    rpe: null, notes: '', sessionId: null,
  };
  return run;
}

// Per-km splits: [{ km, sec, hr, up, down }]. The last split can be partial (km < 1).
// up/down are metres climbed and descended in that km, when the samples carry
// elevation (e); they let "effort on the flat" take the hills out km by km.
export function splitsFrom(samples) {
  const out = [];
  if (!samples?.length || samples[samples.length - 1].d == null) return out;
  const hasE = samples.filter(s => s.e != null).length > samples.length * 0.8;
  let lastT = 0, lastD = 0, k = 1, hrAcc = [], up = 0, down = 0, prevE = null;
  const push = (km, sec) => out.push({ km, sec, hr: hrAcc.length ? Math.round(mean(hrAcc)) : null, ...(hasE ? { up: Math.round(up), down: Math.round(down) } : {}) });
  for (const s of samples) {
    if (s.hr) hrAcc.push(s.hr);
    if (hasE && s.e != null) { if (prevE != null) { const dz = s.e - prevE; if (dz > 0) up += dz; else down -= dz; } prevE = s.e; }
    while (s.d >= k * 1000) {
      push(1, s.t - lastT);
      lastT = s.t; lastD = k * 1000; k++; hrAcc = []; up = 0; down = 0;
    }
  }
  const last = samples[samples.length - 1];
  const rest = last.d - lastD;
  if (rest > 100) push(rest / 1000, last.t - lastT);
  return out;
}

function downsample(samples, max) {
  if (samples.length <= max) return samples.map(s => ({ t: Math.round(s.t), d: s.d == null ? null : Math.round(s.d), hr: s.hr }));
  const step = samples.length / max, out = [];
  for (let i = 0; i < max; i++) {
    const s = samples[Math.floor(i * step)];
    out.push({ t: Math.round(s.t), d: s.d == null ? null : Math.round(s.d), hr: s.hr });
  }
  const last = samples[samples.length - 1];
  out.push({ t: Math.round(last.t), d: last.d == null ? null : Math.round(last.d), hr: last.hr });
  return out;
}

function downsampleRoute(pts, max) {
  const step = Math.max(1, Math.floor(pts.length / max));
  const out = [];
  for (let i = 0; i < pts.length; i += step) out.push([+pts[i].lat.toFixed(5), +pts[i].lon.toFixed(5)]);
  return out;
}

export async function importGpxFile(file) {
  const pts = parseGpxPoints(await file.text());
  return runFromPoints(pts, null, { source: 'gpx' });
}

// ---------- ZIP (just enough to read Apple's export.zip) ----------
// Reads the central directory, then inflates single entries on demand with the
// browser's DecompressionStream, so a 1 GB export never sits in memory whole.

export async function openZip(file) {
  const tailLen = Math.min(file.size, 66000 + 22);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a zip file.');
  let cdCount = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOffset = tail.getUint32(eocd + 16, true);
  // Zip64: the real values are in the zip64 end record.
  if (cdOffset === 0xffffffff || cdCount === 0xffff) {
    const loc = eocd - 20;
    if (loc >= 0 && tail.getUint32(loc, true) === 0x07064b50) {
      const z64off = Number(tail.getBigUint64(loc + 8, true));
      const z = new DataView(await file.slice(z64off, z64off + 56).arrayBuffer());
      cdCount = Number(z.getBigUint64(32, true)); cdSize = Number(z.getBigUint64(40, true)); cdOffset = Number(z.getBigUint64(48, true));
    }
  }
  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const entries = new Map();
  const dec = new TextDecoder();
  let p = 0;
  for (let n = 0; n < cdCount && p < cd.byteLength; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const method = cd.getUint16(p + 10, true);
    let csize = cd.getUint32(p + 20, true), usize = cd.getUint32(p + 24, true);
    const nameLen = cd.getUint16(p + 28, true), extraLen = cd.getUint16(p + 30, true), commentLen = cd.getUint16(p + 32, true);
    let offset = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    // zip64 extra field holds the 64-bit sizes and offset, in this order, for the fields set to 0xffffffff
    let e = p + 46 + nameLen;
    const eEnd = e + extraLen;
    while (e + 4 <= eEnd) {
      const id = cd.getUint16(e, true), sz = cd.getUint16(e + 2, true);
      if (id === 0x0001) {
        let q = e + 4;
        if (usize === 0xffffffff) { usize = Number(cd.getBigUint64(q, true)); q += 8; }
        if (csize === 0xffffffff) { csize = Number(cd.getBigUint64(q, true)); q += 8; }
        if (offset === 0xffffffff) { offset = Number(cd.getBigUint64(q, true)); q += 8; }
      }
      e += 4 + sz;
    }
    entries.set(name, { name, method, csize, usize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  async function stream(name) {
    const en = entries.get(name);
    if (!en) throw new Error('Missing in zip: ' + name);
    const lh = new DataView(await file.slice(en.offset, en.offset + 30).arrayBuffer());
    const start = en.offset + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    const raw = file.slice(start, start + en.csize).stream();
    if (en.method === 0) return raw;
    if (en.method !== 8) throw new Error('Unsupported zip compression.');
    return raw.pipeThrough(new DecompressionStream('deflate-raw'));
  }
  async function text(name) {
    const s = (await stream(name)).pipeThrough(new TextDecoderStream());
    let out = '';
    for await (const chunk of streamIter(s)) out += chunk;
    return out;
  }
  return { entries, stream, text };
}

async function* streamIter(stream) {
  const reader = stream.getReader();
  try { for (;;) { const { done, value } = await reader.read(); if (done) return; yield value; } }
  finally { reader.releaseLock(); }
}

// Yield complete lines from a byte stream.
async function* lines(byteStream, onBytes) {
  const s = byteStream.pipeThrough(new TextDecoderStream());
  let rest = '';
  for await (const chunk of streamIter(s)) {
    onBytes?.(chunk.length);
    const buf = rest + chunk;
    const parts = buf.split('\n');
    rest = parts.pop();
    for (const l of parts) yield l;
  }
  if (rest) yield rest;
}

// ---------- Apple Health export ----------

const attr = (line, name) => {
  const i = line.indexOf(' ' + name + '="');
  if (i < 0) return null;
  const s = i + name.length + 3;
  return line.slice(s, line.indexOf('"', s));
};

// "2026-12-17 16:01:02 +0000" -> ms
export function appleDate(s) {
  if (!s) return null;
  const m = s.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/);
  return m ? Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`) : Date.parse(s);
}

const METRIC_TYPES = {
  HKQuantityTypeIdentifierRestingHeartRate: { kind: 'rhr', agg: 'mean' },
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: { kind: 'hrv', agg: 'mean' },
  HKQuantityTypeIdentifierVO2Max: { kind: 'vo2', agg: 'last' },
  HKQuantityTypeIdentifierBodyMass: { kind: 'weight', agg: 'last' },
};

const toKm = (v, unit) => unit === 'mi' ? v * 1.609344 : unit === 'm' ? v / 1000 : v;

function parseWorkout(block) {
  const first = block[0];
  const type = attr(first, 'workoutActivityType');
  if (type !== 'HKWorkoutActivityTypeRunning') return null;
  const startMs = appleDate(attr(first, 'startDate')), endMs = appleDate(attr(first, 'endDate'));
  let duration = parseFloat(attr(first, 'duration'));
  const du = attr(first, 'durationUnit');
  if (du === 'min') duration *= 60; else if (du === 'hr') duration *= 3600;
  let distanceKm = attr(first, 'totalDistance') ? toKm(parseFloat(attr(first, 'totalDistance')), attr(first, 'totalDistanceUnit')) : null;
  let avgHR = null, maxHR = null, elevGain = null, indoor = false, route = null, kcal = null;
  for (const l of block) {
    if (l.includes('<WorkoutStatistics')) {
      const t = attr(l, 'type');
      if (t === 'HKQuantityTypeIdentifierDistanceWalkingRunning' && attr(l, 'sum')) distanceKm = toKm(parseFloat(attr(l, 'sum')), attr(l, 'unit'));
      if (t === 'HKQuantityTypeIdentifierHeartRate') { avgHR = Math.round(parseFloat(attr(l, 'average'))) || null; maxHR = Math.round(parseFloat(attr(l, 'maximum'))) || null; }
      if (t === 'HKQuantityTypeIdentifierActiveEnergyBurned' && attr(l, 'sum')) kcal = Math.round(parseFloat(attr(l, 'sum')));
    } else if (l.includes('<MetadataEntry')) {
      const k = attr(l, 'key'), v = attr(l, 'value') || '';
      if (k === 'HKElevationAscended') { const m = v.match(/([\d.]+)\s*(cm|m)/); if (m) elevGain = Math.round(parseFloat(m[1]) / (m[2] === 'cm' ? 100 : 1)); }
      if (k === 'HKIndoorWorkout') indoor = v === '1';
    } else if (l.includes('<FileReference')) {
      route = attr(l, 'path');
    }
  }
  if (!startMs || !duration) return null;
  return {
    id: uuid(), source: 'apple', kind: 'run', indoor,
    start: new Date(startMs).toISOString(), end: endMs ? new Date(endMs).toISOString() : null, date: ymd(new Date(startMs)),
    distance: distanceKm ? Math.round(distanceKm * 1000) : null, duration, avgHR, maxHR, elevGain, kcal,
    splits: [], samples: [], route: null, rpe: null, notes: '', sessionId: null,
    _routePath: route, _startMs: startMs, _endMs: endMs || startMs + duration * 1000,
  };
}

// A run read straight from HealthKit by the iPhone app (see ios/). Same shape as
// an imported export.zip run, so everything downstream treats them alike.
// w: { uuid, start, end (ms), duration (s), distance (m), avgHR, maxHR, elevGain, kcal,
//      indoor, route: [[lat, lon, ele, ms]], hr: [[ms, bpm]], form: {...} }
export function runFromHealthKit(w) {
  const run = {
    id: uuid(), source: 'apple', hkId: w.uuid, kind: 'run', indoor: !!w.indoor,
    start: new Date(w.start).toISOString(), end: new Date(w.end).toISOString(), date: ymd(new Date(w.start)),
    distance: w.distance ? Math.round(w.distance) : null, duration: Math.round(w.duration),
    avgHR: w.avgHR ? Math.round(w.avgHR) : null, maxHR: w.maxHR ? Math.round(w.maxHR) : null,
    elevGain: w.elevGain != null ? Math.round(w.elevGain) : null, kcal: w.kcal != null ? Math.round(w.kcal) : null,
    splits: [], samples: [], route: null, rpe: null, notes: '', sessionId: null,
    ...(typeof w.planned === 'string' ? { planned: w.planned } : {}),
  };
  const hr = (w.hr || []).map(([time, bpm]) => ({ time, hr: Math.round(bpm) }));
  if (w.route?.length > 5) {
    const pts = w.route.map(([lat, lon, ele, time]) => ({ lat, lon, ele, time, hr: null }));
    const full = runFromPoints(pts, hr, { source: 'apple', distance: run.distance, duration: run.duration, avgHR: run.avgHR, maxHR: run.maxHR, elevGain: run.elevGain });
    Object.assign(run, { splits: full.splits, samples: full.samples, route: full.route });
  } else if (hr.length) {
    run.samples = hr.map(h => ({ t: Math.round((h.time - w.start) / 1000), d: null, hr: h.hr })).filter(s => s.t >= 0);
  }
  const f = w.form || {};
  if (f.cadence) run.cadence = Math.round(f.cadence);
  if (f.groundContact) run.groundContact = Math.round(f.groundContact);
  if (f.vertOsc) run.vertOsc = Math.round(f.vertOsc * 10) / 10;
  if (f.strideLength) run.strideLength = Math.round(f.strideLength * 100) / 100;
  if (f.power) run.power = Math.round(f.power);
  return run;
}

/** Apple Fitness's heart-rate zones onto the profile and the runs. Inside update.
 *  az: { at: [zone 2..5 start], runs: [{ uuid, at, sec: [z1..z5] }] }, or null before iOS 27.
 *  The first time they arrive the zones switch to Apple's, so the two apps agree; after
 *  that the choice under You → Heart rate stands. */
export function applyAppleZones(x, az) {
  if (!az || !x.profile) return false;
  const ok = a => Array.isArray(a) && a.length === 4 && a.every((v, i) => v > 40 && v < 240 && (!i || v > a[i - 1]));
  const at = (az.at || []).map(Math.round);
  if (ok(at)) x.profile.appleZones = at;
  const by = new Map((az.runs || []).map(r => [r.uuid, r]));
  for (const r of x.runs) { const q = by.get(r.hkId); if (q?.sec?.length === 5) r.apz = { at: (q.at || []).map(Math.round), sec: q.sec.map(Math.round) }; }
  // No limits set for the account yet: use the newest run's.
  if (!ok(at)) { const last = [...(az.runs || [])].reverse().find(r => ok((r.at || []).map(Math.round))); if (last) x.profile.appleZones = last.at.map(Math.round); }
  if (!ok(x.profile.appleZones || [])) return false;
  if (!x.sync?.zonesV1) { x.profile.zonesMode = 'apple'; x.sync = { ...(x.sync || {}), zonesV1: true }; return true; }
  return false;
}

// Import an Apple Health export. `file` is export.zip or export.xml.
// opts: { since: 'YYYY-MM-DD', detail: bool, onProgress(fraction, label) }
// Per-run averages read in the detail pass: [Apple type, field].
const FORM_TYPES = [
  ['HKQuantityTypeIdentifierStepCount', 'steps'],
  ['HKQuantityTypeIdentifierRunningGroundContactTime', 'groundContact'], // ms
  ['HKQuantityTypeIdentifierRunningVerticalOscillation', 'vertOsc'],     // cm
  ['HKQuantityTypeIdentifierRunningStrideLength', 'strideLength'],       // m
  ['HKQuantityTypeIdentifierRunningPower', 'power'],                     // W
];

export async function importAppleHealth(file, opts = {}) {
  const progress = opts.onProgress || (() => {});
  const isZip = /\.zip$/i.test(file.name) || (await file.slice(0, 4).arrayBuffer().then(b => new DataView(b).getUint32(0, true))) === 0x04034b50;
  let zip = null, xmlName = null, xmlSize = file.size;
  let getXml;
  if (isZip) {
    zip = await openZip(file);
    xmlName = [...zip.entries.keys()].find(n => /(^|\/)export\.xml$/.test(n));
    if (!xmlName) throw new Error('No export.xml in this zip. Is it the file from Health → Export All Health Data?');
    xmlSize = zip.entries.get(xmlName).usize || file.size * 10;
    getXml = () => zip.stream(xmlName);
  } else {
    getXml = async () => file.stream();
  }
  const since = opts.since || '1900-01-01';
  let lastTick = 0;
  const tick = () => { const n = performance.now(); if (n - lastTick < 150) return false; lastTick = n; return true; };

  // Pass 1: workouts and daily metrics.
  const workouts = [], daily = new Map(); // kind|date -> [values]
  const sleepPieces = []; // { a, b, src } ms, joined into nights after the read
  let seen = 0, block = null;
  for await (const line of lines(await getXml(), n => { seen += n; })) {
    if (block) {
      block.push(line);
      if (line.includes('</Workout>')) { const w = parseWorkout(block); if (w && w.date >= since) workouts.push(w); block = null; }
      continue;
    }
    if (line.includes('<Workout ')) {
      block = [line];
      if (line.trimEnd().endsWith('/>')) { const w = parseWorkout(block); if (w && w.date >= since) workouts.push(w); block = null; }
      continue;
    }
    if (!line.includes('<Record ')) continue;
    const type = attr(line, 'type');
    const mt = METRIC_TYPES[type];
    if (mt) {
      const ms = appleDate(attr(line, 'startDate'));
      const date = ymd(new Date(ms));
      if (date < since) continue;
      let v = parseFloat(attr(line, 'value'));
      if (mt.kind === 'weight' && attr(line, 'unit') === 'lb') v *= 0.45359237;
      if (!isFinite(v)) continue;
      const k = mt.kind + '|' + date;
      if (!daily.has(k)) daily.set(k, []);
      daily.get(k).push(v);
    } else if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
      const val = attr(line, 'value') || '';
      if (!/Asleep/.test(val)) continue;
      const a = appleDate(attr(line, 'startDate')), b = appleDate(attr(line, 'endDate'));
      if (a == null || b == null || ymd(new Date(b + 864e5)) < since) continue;
      sleepPieces.push({ a, b, src: attr(line, 'sourceName') || '?' });
    }
    if (tick()) progress(Math.min(0.99, seen / xmlSize) * (opts.detail ? 0.5 : 1), 'Reading workouts and health data…');
  }

  const metrics = [];
  for (const [k, vals] of daily) {
    const [kind, date] = k.split('|');
    const agg = Object.values(METRIC_TYPES).find(m => m.kind === kind).agg;
    let v = agg === 'last' ? vals[vals.length - 1] : mean(vals);
    v = kind === 'vo2' || kind === 'weight' ? Math.round(v * 10) / 10 : Math.round(v);
    metrics.push({ date, kind, value: v });
  }
  for (const [date, sec] of sleepByNight(sleepPieces)) if (sec > 3600 && date >= since) metrics.push({ date, kind: 'sleep', value: Math.round(sec / 360) / 10 }); // hours, 1 dp

  // Pass 2 (optional): heart-rate samples during each run.
  if (opts.detail && workouts.length) {
    const wins = workouts.map(w => ({ w, a: w._startMs - 60000, b: w._endMs + 60000, hr: [], form: {}, steps: new Map() })).sort((x, y) => x.a - y.a);
    const days = new Set();
    for (const x of wins) { days.add(ymd(new Date(x.a))); days.add(ymd(new Date(x.b))); }
    seen = 0;
    for await (const line of lines(await getXml(), n => { seen += n; })) {
      if (!line.includes('<Record ')) continue;
      const isHR = line.includes('HKQuantityTypeIdentifierHeartRate"');
      const formKey = isHR ? null : FORM_TYPES.find(f => line.includes(f[0] + '"'));
      if (!isHR && !formKey) continue;
      const sd = attr(line, 'startDate');
      if (!sd || !days.has(sd.slice(0, 10))) continue;
      const ms = appleDate(sd);
      // binary search for a window containing ms
      let lo = 0, hi = wins.length - 1, hit = null;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (wins[m].b < ms) lo = m + 1; else if (wins[m].a > ms) hi = m - 1; else { hit = wins[m]; break; } }
      if (!hit) { for (const x of wins) if (ms >= x.a && ms <= x.b) { hit = x; break; } }
      if (hit && isHR) hit.hr.push({ time: ms, hr: Math.round(parseFloat(attr(line, 'value'))) });
      else if (hit && ms >= hit.w._startMs && ms <= hit.w._endMs) {
        const [, key] = formKey, v = parseFloat(attr(line, 'value'));
        if (!isFinite(v)) continue;
        if (key === 'steps') { const src = attr(line, 'sourceName') || '?'; hit.steps.set(src, (hit.steps.get(src) || 0) + v); }
        else (hit.form[key] ||= []).push(key === 'groundContact' && attr(line, 'unit') === 's' ? v * 1000 : v);
      }
      if (tick()) progress(0.5 + Math.min(0.99, seen / xmlSize) * 0.4, 'Reading heart rate during runs…');
    }
    // Routes: GPX files inside the zip.
    let i = 0;
    for (const x of wins) {
      i++;
      const w = x.w;
      const routeName = w._routePath && zip ? [...zip.entries.keys()].find(n => n.endsWith(w._routePath.replace(/^\//, ''))) : null;
      try {
        if (routeName) {
          const pts = parseGpxPoints(await zip.text(routeName));
          const full = runFromPoints(pts, x.hr, { source: 'apple', distance: w.distance, duration: w.duration, avgHR: w.avgHR, maxHR: w.maxHR, elevGain: w.elevGain });
          Object.assign(w, { splits: full.splits, samples: full.samples, route: full.route });
        } else if (x.hr.length) {
          w.samples = x.hr.map(h => ({ t: Math.round((h.time - w._startMs) / 1000), d: null, hr: h.hr })).filter(s => s.t >= 0);
        }
      } catch (e) { console.warn('Route skipped', w.date, e); }
      // Running form averages. Steps: the source with the most steps (usually the
      // watch), so phone and watch counts aren't added together.
      const steps = Math.max(0, ...x.steps.values());
      if (steps && w.duration) w.cadence = Math.round(steps / (w.duration / 60));
      const avg = k => x.form[k]?.length ? mean(x.form[k]) : null;
      if (avg('groundContact')) w.groundContact = Math.round(avg('groundContact'));
      if (avg('vertOsc')) w.vertOsc = Math.round(avg('vertOsc') * 10) / 10;
      if (avg('strideLength')) w.strideLength = Math.round(avg('strideLength') * 100) / 100;
      if (avg('power')) w.power = Math.round(avg('power'));
      progress(0.9 + 0.1 * i / wins.length, 'Reading routes…');
    }
  }
  for (const w of workouts) { delete w._routePath; delete w._startMs; delete w._endMs; }
  progress(1, 'Done');
  return { runs: workouts, metrics };
}
