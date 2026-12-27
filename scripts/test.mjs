// Tests for the pure logic: util, science, plan, importers. No dependencies.
// Run: node scripts/make-fixtures.mjs && node scripts/test.mjs   (or npm test)
process.env.TZ = 'Europe/London'; // before any Date is made, so DST tests are meaningful

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIX = join(ROOT, 'test', 'fixtures');
const U = await import('../js/util.js');
const S = await import('../js/science.js');
const P = await import('../js/plan.js');
const I = await import('../js/importers.js');

// ---------- tiny harness ----------
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
function assert(cond, msg = 'assertion failed') { if (!cond) throw new Error(msg); }
function approx(a, b, tol = 1e-6, label = '') {
  if (a == null || !(Math.abs(a - b) <= tol)) throw new Error(`${label ? label + ': ' : ''}expected ${b} ± ${tol}, got ${a}`);
}
function eq(a, b, label = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${label ? label + ': ' : ''}expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

// ---------- util ----------
test('util.ymd uses local date (00:30 summer time)', () => {
  eq(U.ymd(new Date(2026, 6, 5, 0, 30)), '2026-07-05'); // UTC would be 07-04
  eq(U.ymd(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
});
test('util.parseYmd/addDays across the UK DST change (2027-03-28)', () => {
  eq(U.addDays('2027-03-27', 1), '2027-03-28');
  eq(U.addDays('2027-03-28', 1), '2027-03-29');
  eq(U.addDays('2027-03-27', 2), '2027-03-29');
  eq(U.addDays('2027-03-29', -2), '2027-03-27');
  eq(U.addDays('2027-10-30', 2), '2027-11-01'); // autumn change is 2027-10-31
  eq(U.daysBetween('2027-03-27', '2027-03-29'), 2);
  eq(U.daysBetween('2027-03-01', '2027-04-01'), 31);
  eq(U.ymd(U.parseYmd('2027-03-28')), '2027-03-28');
  eq(U.parseYmd('2027-03-28').getHours(), 12);
});
test('util.mondayOf', () => {
  eq(U.mondayOf('2026-12-21'), '2026-12-21'); // a Monday
  eq(U.mondayOf('2026-12-27'), '2026-12-21'); // Sunday
  eq(U.mondayOf('2027-03-28'), '2027-03-22'); // DST Sunday
  eq(U.mondayOf('2027-03-29'), '2027-03-29');
  eq(U.nextMonday('2026-12-23'), '2026-12-28');
  eq(U.nextMonday('2026-12-21'), '2026-12-21');
});
test('util.parseTime', () => {
  eq(U.parseTime('24:50'), 1490);
  eq(U.parseTime('1:50:46'), 6646);
  eq(U.parseTime('24.5'), 1470);
  eq(U.parseTime('abc'), null);
  eq(U.parseTime(''), null);
  eq(U.parseTime(null), null);
  eq(U.parseTime('1:2:3:4'), null);
  eq(U.parseTime(' 5:00 '), 300);
});
test('util.fmtTime / fmtPace', () => {
  eq(U.fmtTime(1490), '24:50');
  eq(U.fmtTime(6646), '1:50:46');
  eq(U.fmtTime(65), '1:05');
  eq(U.fmtTime(3600), '1:00:00');
  eq(U.fmtTime(null), '–');
  eq(U.fmtPace(301), '5:01/km');
  eq(U.fmtPace(301, false), '5:01');
  eq(U.fmtPace(0), '–');
  eq(U.fmtDate('2026-12-17', { day: true }), 'Thu 17 Dec');
  eq(U.fmtMins(125), '2 h 5 min');
});

// ---------- science ----------
test('science.vdotFromRace / paces', () => {
  const v = S.vdotFromRace(5000, 1490);
  approx(v, 38.6, 0.2, 'vdot');
  const p = S.paces(38.6);
  approx(p.T, 314, 3, 'T'); approx(p.I, 289, 3, 'I'); approx(p.R, 273, 3, 'R');
  approx(p.E[0], 415, 3, 'E slow'); approx(p.E[1], 377, 3, 'E fast');
  assert(p.E[0] > p.E[1] && p.E[1] > p.T && p.T > p.I && p.I > p.R, 'pace ordering');
  assert(p.M > p.HM && p.HM > p.T - 5, 'M slower than HM');
  eq(S.vdotFromRace(0, 100), null);
  eq(S.paces(null), null);
});
test('science.predictTime round trip / riegel', () => {
  approx(S.predictTime(S.vdotFromRace(5000, 1200), 5000), 1200, 1);
  approx(S.predictTime(S.vdotFromRace(10000, 3000), 10000), 3000, 1);
  approx(S.riegel(5000, 1490, 21097.5), 6854, 5);
  const v = S.vdotFromRace(5000, 1490);
  assert(S.predictTime(v, 10000) > 2 * 1490 && S.predictTime(v, 10000) < 2.2 * 1490, '10K prediction plausible');
});
test('science.hrZones / zoneOf', () => {
  const z = S.hrZones({ restHR: 60, maxHR: 200 });
  eq(z.map(x => x.lo), [130, 144, 158, 172, 186]); // Z1 lo is 50% reserve
  eq(z[4].hi, 200);
  eq(z[0].hi, 143); eq(z[1].hi, 157);
  eq(S.zoneOf(157, z), 2); eq(S.zoneOf(158, z), 3);
  eq(S.zoneOf(100, z), 1); eq(S.zoneOf(200, z), 5);
  eq(S.zoneOf(0, z), null); eq(S.zoneOf(150, null), null);
  eq(S.hrZones({ restHR: 0, maxHR: 200 }), null);
  eq(S.estimateMaxHR(17), 196);
});
test('science.hrZones manual mode', () => {
  const z = S.hrZones({ zonesMode: 'manual', manualZones: [130, 150, 165, 180], maxHR: 200, restHR: 60 });
  eq(z.map(x => [x.lo, x.hi]), [[0, 129], [130, 149], [150, 164], [165, 179], [180, 200]]);
  eq(S.zoneOf(149, z), 2); eq(S.zoneOf(180, z), 5);
});
test('science.spikeFor / spikeLabel thresholds', () => {
  eq(S.spikeLabel(0.10), null);
  eq(S.spikeLabel(0), null);
  eq(S.spikeLabel(null), null);
  eq(S.spikeLabel(0.11).level, 'small');
  eq(S.spikeLabel(0.30).level, 'small');
  eq(S.spikeLabel(0.31).level, 'moderate');
  eq(S.spikeLabel(1.00).level, 'moderate');
  eq(S.spikeLabel(1.01).level, 'large');
  const prev = { id: 'a', date: '2026-12-01', distance: 10000 };
  const mk = d => ({ id: 'b', date: '2026-12-10', distance: d });
  approx(S.spikeFor(mk(11100), [prev]).ratio, 0.11, 1e-9);
  eq(S.spikeLabel(S.spikeFor(mk(13100), [prev]).ratio).level, 'moderate');
  eq(S.spikeLabel(S.spikeFor(mk(20100), [prev]).ratio).level, 'large');
  eq(S.spikeFor(mk(5000), [{ id: 'c', date: '2026-10-01', distance: 10000 }]), null); // older than 30 days
  eq(S.spikeFor(mk(5000), []), null);
});
test('science.spikeFor: a run exactly 10% longer is NOT a spike (float edge)', () => {
  const prev = { id: 'a', date: '2026-12-01', distance: 10000 };
  const r = S.spikeFor({ id: 'b', date: '2026-12-10', distance: 11000 }, [prev]);
  eq(S.spikeLabel(r.ratio), null, `11000 m after 10000 m gave ratio ${r.ratio}`);
});
test('science.intensitySplit with zoneSec', () => {
  const s = S.intensitySplit([{ zoneSec: [600, 600, 300, 200, 100], duration: 1800 }], null);
  approx(s.easy, 1200 / 1800, 1e-9); approx(s.moderate, 300 / 1800, 1e-9); approx(s.hard, 300 / 1800, 1e-9);
  const z = S.hrZones({ restHR: 60, maxHR: 200 });
  const s2 = S.intensitySplit([{ avgHR: 150, duration: 600 }, { avgHR: 190, duration: 600 }], z);
  approx(s2.easy, 0.5, 1e-9); approx(s2.hard, 0.5, 1e-9);
  eq(S.intensitySplit([], z), null);
});
test('science.readiness', () => {
  const today = '2026-12-20';
  eq(S.readiness({ metrics: [], checkins: [], niggles: [] }, today).level, 'green');
  const red = S.readiness({ metrics: [], checkins: [], niggles: [{ pain: 5, resolved: false }] }, today);
  eq(red.level, 'red'); assert(red.reasons.length >= 1);
  eq(S.readiness({ metrics: [], checkins: [], niggles: [{ pain: 5, resolved: true }] }, today).level, 'green');
  eq(S.readiness({ metrics: [], checkins: [], niggles: [{ pain: 2, resolved: false }] }, today).level, 'amber');
  eq(S.readiness({ metrics: [], checkins: [{ date: today, legs: 4, sleep: 3, stress: 2 }], niggles: [] }, today).level, 'amber');
  eq(S.readiness({ metrics: [], checkins: [{ date: '2026-12-10', legs: 5, sleep: 1, stress: 5 }], niggles: [] }, today).level, 'green'); // stale
  // resting HR drift: baseline 62, last days (today back to 3 days ago) 68 -> red
  const metrics = [];
  for (let i = 0; i < 30; i++) metrics.push({ kind: 'rhr', date: U.addDays(today, -i), value: i <= 3 ? 68 : 62 });
  eq(S.readiness({ metrics, checkins: [], niggles: [] }, today).level, 'red');
});

// ---------- plan ----------
const dowOffset = d => (d + 6) % 7;
function checkPlan(name, plan, { raceDate, level, runDays, longDay, strengthDays = [], currentLongest = 20, fitness = false }) {
  const W = plan.weeks;
  assert(W.length >= 1, 'no weeks');
  const ids = new Set();
  for (const w of W) for (const s of w.sessions) {
    assert(!ids.has(s.id), `duplicate id ${s.id}`); ids.add(s.id);
    assert(s.date >= w.monday && s.date <= U.addDays(w.monday, 6), `${name}: session ${s.title} on ${s.date} outside week ${w.monday}`);
  }
  if (!fitness) {
    const race = W.flatMap(w => w.sessions).find(s => s.type === 'race');
    assert(race, `${name}: no race session`);
    eq(race.date, raceDate, `${name}: race date`);
    const last = W[W.length - 1];
    assert(last.sessions.some(s => s.type === 'race') && last.phase === 'taper', `${name}: last week is not a race week (phase ${last.phase})`);
    eq(last.monday, U.mondayOf(raceDate), `${name}: last week monday`);
  } else {
    assert(!W.some(w => w.sessions.some(s => s.type === 'race')), 'fitness plan has a race');
  }
  // 10% long-run rule
  const longMins = w => {
    const s = w.sessions.find(x => dowOffset(U.dow(x.date)) === dowOffset(longDay) && ['long', 'long_rp', 'runwalk'].includes(x.type));
    return s ? s.mins : null;
  };
  W.forEach((w, i) => {
    const s = w.sessions.find(x => x.type === 'long' || x.type === 'long_rp');
    if (!s) return;
    const prev = W.slice(Math.max(0, i - 4), i).map(longMins).filter(x => x != null);
    const base = prev.length ? Math.max(...prev) : currentLongest;
    assert(s.mins <= base * 1.1 + 1, `${name}: week ${w.n} long run ${s.mins} min > 110% of ${base} (+1)`);
  });
  // hard sessions
  for (const w of W) {
    const hard = w.sessions.filter(s => P.HARD_TYPES.has(s.type));
    assert(hard.length <= 2, `${name}: week ${w.n} has ${hard.length} hard sessions: ${hard.map(s => s.type)}`);
  }
  if (level === 'new') {
    const all = W.flatMap(w => w.sessions).filter(s => P.HARD_TYPES.has(s.type)).map(s => s.date).sort();
    for (let i = 1; i < all.length; i++) assert(U.daysBetween(all[i - 1], all[i]) > 1, `${name}: hard sessions on consecutive days ${all[i - 1]}, ${all[i]}`);
  }
  // recovery weeks lower than the week before
  W.forEach((w, i) => { if (w.recovery && i > 0) assert(w.mins < W[i - 1].mins, `${name}: recovery week ${w.n} (${w.mins}) not lower than week ${W[i - 1].n} (${W[i - 1].mins})`); });
  // taper lower than peak
  const nonTaper = W.filter(w => w.phase !== 'taper');
  if (nonTaper.length) {
    const peakW = Math.max(...nonTaper.map(w => w.mins));
    for (const w of W.filter(x => x.phase === 'taper')) assert(w.mins < peakW, `${name}: taper week ${w.n} (${w.mins}) not lower than peak ${peakW}`);
  }
  // strength never on run days
  for (const w of W) for (const s of w.sessions) {
    if (s.type === 'strength') assert(!runDays.includes(U.dow(s.date)), `${name}: strength on run day ${s.date}`);
    if (s.type === 'strength' && strengthDays.length) assert(strengthDays.includes(U.dow(s.date)), `${name}: strength on ${s.date} not a chosen day`);
  }
  // easy runs never longer than the long run
  for (const w of W) {
    const l = w.sessions.find(s => s.type === 'long' || s.type === 'long_rp');
    if (!l) continue;
    for (const s of w.sessions.filter(x => x.type === 'easy' || x.type === 'easy_strides')) assert(s.parts[0].mins <= l.mins, `${name}: week ${w.n} easy run ${s.parts[0].mins} > long ${l.mins}`);
  }
  // easy runs: 5-minute steps, never more than +5 between full weeks, a step only
  // when the week stays within 20% of the last full week; every week and run explained
  let lastLoaded = null;
  for (const w of W) {
    const m = w.meta;
    assert(Array.isArray(w.notes), `${name}: week ${w.n} has no notes`);
    if (m.easy != null) assert(m.easy % 5 === 0, `${name}: week ${w.n} easy ${m.easy} not a multiple of 5`);
    const loaded = !m.rw && !w.recovery && w.phase !== 'taper';
    if (loaded && m.easy != null && lastLoaded?.meta.easy != null) {
      assert(m.easy - lastLoaded.meta.easy <= 5 && m.easy >= lastLoaded.meta.easy, `${name}: week ${w.n} easy ${lastLoaded.meta.easy} -> ${m.easy}`);
      if (m.easyStep === 'up') assert(w.mins <= lastLoaded.mins * 1.2 + 0.5, `${name}: week ${w.n} easy step made the week ${w.mins} > 120% of ${lastLoaded.mins}`);
    }
    if (loaded) lastLoaded = w;
    for (const s of w.sessions) if (['long', 'long_rp', 'easy', 'easy_strides'].includes(s.type)) assert(s.why, `${name}: week ${w.n} ${s.title} has no reason`);
  }
  assert(plan.build && plan.build.phases.length, `${name}: no build summary`);
  const peak = Math.max(...W.map(w => longMins(w) || 0));
  console.log(`    ${name}: ${W.length} weeks, peak long run ${plan.peakLong} min (max long-day session ${peak}), easy share ${(plan.easyShare * 100).toFixed(0)}%${plan.warnings.length ? ', warnings: ' + plan.warnings.length : ''}`);
}

const PLANS = {
  half: { input: { goal: { type: 'half', date: '2027-05-16' }, start: '2026-12-21', level: 'returning', runDays: [2, 4, 6, 0], longDay: 0, qualityDay: 2, strengthDays: [1, 5], currentLongest: 25, typicalRun: 25 }, raceDate: '2027-05-16' },
  newbie5k: { input: { goal: { type: '5k', date: '2027-03-13' }, start: '2026-12-21', level: 'new', runDays: [1, 3, 6], longDay: 6, strengthDays: [], currentLongest: 5, typicalRun: 10 }, raceDate: '2027-03-13' },
  marathon: { input: { goal: { type: 'marathon', date: '2027-06-20' }, start: '2026-12-21', level: 'regular', runDays: [1, 2, 4, 6, 0], longDay: 0, qualityDay: 2, strengthDays: [3], currentLongest: 60, typicalRun: 40 }, raceDate: '2027-06-20' },
  fitness: { input: { goal: { type: 'fitness' }, start: '2026-12-21', level: 'returning', runDays: [2, 4, 6], longDay: 6, strengthDays: [1], currentLongest: 25, typicalRun: 25 }, fitness: true },
  tenk4: { input: { goal: { type: '10k', date: '2027-01-17' }, start: '2026-12-21', level: 'regular', runDays: [2, 4, 6, 0], longDay: 0, qualityDay: 2, strengthDays: [], currentLongest: 50, typicalRun: 35 }, raceDate: '2027-01-17', short: true },
};
for (const [key, c] of Object.entries(PLANS)) {
  test(`plan: ${key}`, () => {
    const plan = P.generatePlan(c.input);
    checkPlan(key, plan, { raceDate: c.raceDate, level: c.input.level, runDays: c.input.runDays, longDay: c.input.longDay, strengthDays: c.input.strengthDays, currentLongest: c.input.currentLongest, fitness: c.fitness });
    if (c.short) assert(plan.warnings.some(w => /short plan/.test(w)), 'expected a short-plan warning');
  });
}
test('plan: fewer runs now than plan days starts easy runs shorter', () => {
  const a = P.generatePlan({ ...PLANS.half.input, runsNow: 2 }), b = P.generatePlan(PLANS.half.input);
  assert(a.weeks[0].meta.easy < b.weeks[0].meta.easy, `runsNow 2 gave ${a.weeks[0].meta.easy}, unset gave ${b.weeks[0].meta.easy}`);
  assert(a.weeks[0].notes.some(n => /2 times a week/.test(n)), 'expected the first-week note to say why');
});
test('plan: structure follows the goal (funnel, time trials, second hard day, taper)', () => {
  const half = P.generatePlan(PLANS.half.input);
  const kinds = ph => half.weeks.filter(w => w.phase === ph).flatMap(w => w.sessions).map(s => s.type).filter(t => ['interval', 'threshold'].includes(t));
  assert(kinds('build')[0] === 'interval', 'half build should start with intervals, got ' + kinds('build')[0]);
  const spec = kinds('specific');
  assert(spec.filter(t => t === 'threshold').length > spec.length / 2, 'half race phase should be mostly threshold');
  for (const w of half.weeks) if (w.sessions.some(s => s.type === 'tt')) assert(w.recovery, `time trial in week ${w.n}, not a lighter week`);
  const ttWeeks = half.weeks.filter(w => w.sessions.some(s => s.type === 'tt')).map(w => w.n);
  assert(ttWeeks.length >= 3, 'expected about monthly time trials, got weeks ' + ttWeeks);
  // taper: Bosquet 2007, about 40-60% less over the taper
  const peakMins = Math.max(...half.weeks.filter(w => w.phase !== 'taper').map(w => w.mins));
  const taper = half.weeks.filter(w => w.phase === 'taper');
  const avgCut = 1 - taper.reduce((t, w) => t + w.mins, 0) / taper.length / peakMins;
  assert(avgCut >= 0.35 && avgCut <= 0.7, `taper cut ${Math.round(avgCut * 100)}%`);
  // regular runner, 5 days: two hard days at least 2 days apart in a normal build week
  const mar = P.generatePlan(PLANS.marathon.input);
  const two = mar.weeks.find(w => w.sessions.filter(s => ['interval', 'threshold'].includes(s.type)).length === 2);
  assert(two, 'marathon on 5 days should have weeks with two hard sessions');
  const [d1, d2] = two.sessions.filter(s => ['interval', 'threshold'].includes(s.type)).map(s => s.date);
  assert(U.daysBetween(d1, d2) >= 2, `hard days ${d1} and ${d2} too close`);
  // couch to 5K: no tempo or intervals
  const c = P.generatePlan({ goal: { type: 'c25k', date: '2027-03-20' }, start: '2026-12-21', level: 'new', runDays: [2, 4, 6], longDay: 6, currentLongest: 0, typicalRun: 0 });
  assert(!c.weeks.some(w => w.sessions.some(s => ['interval', 'threshold', 'reps'].includes(s.type))), 'couch to 5K has tempo or intervals');
});
test('plan: a long run already past the goal peak is kept, and normal runs are not cut', () => {
  const p = P.generatePlan({ goal: { type: '10k', date: '2027-03-28' }, start: '2026-12-21', level: 'regular', runDays: [2, 4, 6, 0], longDay: 0, currentLongest: 100, typicalRun: 50 });
  assert(p.peakLong >= 100, 'peak long ' + p.peakLong);
  assert(p.weeks[0].meta.easy >= 50, 'easy start ' + p.weeks[0].meta.easy);
});
test('plan: deterministic apart from ids, and rejects bad input', () => {
  const strip = p => JSON.stringify(p.weeks.map(w => w.sessions.map(({ id, ...s }) => s)));
  eq(strip(P.generatePlan(PLANS.half.input)), strip(P.generatePlan(PLANS.half.input)));
  let threw = false;
  try { P.generatePlan({ ...PLANS.half.input, runDays: [2] }); } catch { threw = true; }
  assert(threw, 'one run day should throw');
  threw = false;
  try { P.generatePlan({ ...PLANS.half.input, goal: { type: 'half', date: '2026-11-01' } }); } catch { threw = true; }
  assert(threw, 'race before start should throw');
});

// ---------- importers ----------
const fileOf = (name, ...bytes) => new File(bytes, name);
const zipBuf = existsSync(join(FIX, 'export.zip')) ? readFileSync(join(FIX, 'export.zip')) : null;
const byDate = (runs, d) => runs.find(r => r.date === d);

test('importers.appleDate', () => {
  eq(I.appleDate('2026-12-17 16:01:02 +0000'), Date.parse('2026-12-17T16:01:02Z'));
  eq(I.appleDate('2026-07-01 10:00:00 +0100'), Date.parse('2026-07-01T09:00:00Z'));
  eq(I.appleDate(null), null);
});
test('importers.openZip lists entries and reads text', async () => {
  assert(zipBuf, 'run scripts/make-fixtures.mjs first');
  const z = await I.openZip(fileOf('export.zip', zipBuf));
  eq([...z.entries.keys()].sort(), ['apple_health_export/export.xml', 'apple_health_export/workout-routes/route_2026-12-17_4.01pm.gpx']);
  const gpx = await z.text('apple_health_export/workout-routes/route_2026-12-17_4.01pm.gpx');
  assert(gpx.startsWith('<?xml') && gpx.includes('</gpx>'), 'gpx text');
  const xml = await z.text('apple_health_export/export.xml');
  assert(xml.includes('<HealthData') && xml.trim().endsWith('</HealthData>'), 'xml text');
});
function checkImport(res) {
  eq(res.runs.length, 3, 'run count (cycling must be ignored)');
  const five = byDate(res.runs, '2026-12-17'), six = byDate(res.runs, '2026-12-10'), mi = byDate(res.runs, '2026-12-13');
  assert(five && six && mi, 'runs on expected dates');
  eq(five.distance, 5010); approx(five.duration, 1490, 1); eq(five.avgHR, 196); eq(five.maxHR, 204); eq(five.elevGain, 18); eq(five.kcal, 350);
  eq(five.indoor, false); eq(five.source, 'apple');
  eq(six.distance, 6400, 'old-format distance'); approx(six.duration, 38.5 * 60, 1);
  eq(mi.distance, Math.round(6.2 * 1.609344 * 1000), 'miles converted'); approx(mi.duration, 62.25 * 60, 1);
  assert(res.runs.every(r => !('_routePath' in r) && !('_startMs' in r)), 'private fields removed');
  const m = (kind, date) => res.metrics.find(x => x.kind === kind && x.date === date)?.value;
  const rhr = res.metrics.filter(x => x.kind === 'rhr');
  eq(rhr.length, 20, 'rhr days');
  for (let i = 0; i < 20; i++) {
    const d = new Date(Date.UTC(2026, 10, 28 + i)).toISOString().slice(0, 10);
    eq(m('rhr', d), 61 + (i * 5) % 6, 'rhr ' + d);
  }
  eq(m('hrv', '2026-12-17'), 62, 'hrv mean'); // 58, 62, 66
  eq(m('vo2', '2026-12-16'), 39.2); eq(m('weight', '2026-12-16'), 71.8);
  eq(m('sleep', '2026-12-15'), 6); eq(m('sleep', '2026-12-16'), 6.5); eq(m('sleep', '2026-12-17'), 7.5); // InBed excluded
  eq(res.metrics.filter(x => x.kind === 'sleep').length, 3);
}
test('importers.importAppleHealth (zip, detail:false)', async () => {
  assert(zipBuf, 'run scripts/make-fixtures.mjs first');
  checkImport(await I.importAppleHealth(fileOf('export.zip', zipBuf), { detail: false }));
});
test('importers.importAppleHealth (raw export.xml gives the same result)', async () => {
  const a = await I.importAppleHealth(fileOf('export.zip', zipBuf), { detail: false });
  const b = await I.importAppleHealth(fileOf('export.xml', readFileSync(join(FIX, 'export.xml'))), { detail: false });
  checkImport(b);
  const norm = r => JSON.stringify(r.runs.map(({ id, ...x }) => x));
  eq(norm(b), norm(a));
  eq(JSON.stringify(b.metrics), JSON.stringify(a.metrics));
});
test('importers.importAppleHealth `since` filter', async () => {
  const res = await I.importAppleHealth(fileOf('export.zip', zipBuf), { detail: false, since: '2026-12-15' });
  eq(res.runs.map(r => r.date), ['2026-12-17']);
  assert(res.metrics.every(m => m.date >= '2026-12-15'), 'old metrics leaked');
  eq(res.metrics.filter(m => m.kind === 'rhr').length, 3);
  eq(res.metrics.filter(m => m.kind === 'weight').length, 1);
});
test('importers.importAppleHealth detail:true', async () => {
  if (!globalThis.DOMParser) { console.log('    skipped (browser only): needs DOMParser for the route GPX'); return; }
  const res = await I.importAppleHealth(fileOf('export.zip', zipBuf), { detail: true });
  const five = byDate(res.runs, '2026-12-17');
  assert(five.samples.length > 50 && five.route.length > 20 && five.splits.length >= 5, 'detail missing');
  eq(five.distance, 5010);
});
test('importers.parseGpxPoints rejects a route without times', async () => {
  if (!globalThis.DOMParser) { console.log('    skipped (browser only): needs DOMParser'); return; }
  let msg = null;
  try { I.parseGpxPoints(readFileSync(join(FIX, 'route-no-times.gpx'), 'utf8')); } catch (e) { msg = e.message; }
  assert(msg && /no times|route/i.test(msg), 'should reject, got ' + msg);
});

// GPX processing without DOMParser: read the fixtures with a regex, feed runFromPoints.
function ptsFromGpx(text) {
  const out = [];
  for (const m of text.matchAll(/<trkpt (?:lat="([^"]+)" lon="([^"]+)"|lon="([^"]+)" lat="([^"]+)")>([\s\S]*?)<\/trkpt>/g)) {
    const lat = parseFloat(m[1] ?? m[4]), lon = parseFloat(m[2] ?? m[3]), body = m[5];
    const t = body.match(/<time>([^<]+)<\/time>/), e = body.match(/<ele>([^<]+)<\/ele>/), h = body.match(/<gpxtpx:hr>([^<]+)</);
    out.push({ lat, lon, time: t ? Date.parse(t[1]) : null, ele: e ? parseFloat(e[1]) : null, hr: h ? parseFloat(h[1]) : null });
  }
  return out;
}
test('importers.runFromPoints on the Apple route fixture (splits 5:01 5:01 4:52 5:11 4:46)', async () => {
  const z = await I.openZip(fileOf('export.zip', zipBuf));
  const pts = ptsFromGpx(await z.text('apple_health_export/workout-routes/route_2026-12-17_4.01pm.gpx'));
  assert(pts.length > 1400, 'points parsed: ' + pts.length);
  const r = I.runFromPoints(pts, null, { source: 'apple' });
  approx(r.distance, 5010, 15, 'distance');
  eq(r.date, '2026-12-17');
  const want = [300, 303, 290, 309, 288];
  want.forEach((s, i) => approx(r.splits[i].sec, s, 2.5, 'split ' + (i + 1)));
  assert(r.splits.length === 5 || (r.splits.length === 6 && r.splits[5].km < 0.1), 'splits: ' + r.splits.length);
  assert(r.elevGain >= 12 && r.elevGain <= 26, 'elevGain ' + r.elevGain);
  assert(r.samples.length <= 402 && r.route.length <= 200, 'downsampled');
});
test('importers.runFromPoints on the Garmin-style fixture with HR', () => {
  const pts = ptsFromGpx(readFileSync(join(FIX, 'run-with-hr.gpx'), 'utf8'));
  eq(pts.length, 721);
  const r = I.runFromPoints(pts, null, {});
  approx(r.distance, 10000, 60, 'distance'); approx(r.duration, 3600, 0.5);
  assert(r.avgHR >= 145 && r.avgHR <= 158 && r.maxHR >= 160 && r.maxHR <= 170, `hr ${r.avgHR}/${r.maxHR}`);
  assert(r.splits.length >= 10, 'splits ' + r.splits.length);
  r.splits.slice(0, 10).forEach(s => approx(s.sec, 360, 40, 'split time'));
});
test('importers.runFromPoints merges separate HR samples', () => {
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  const pts = Array.from({ length: 61 }, (_, i) => ({ time: t0 + i * 1000, lat: 51.5, lon: -0.1 + i * 3 / 111194.93 / Math.cos(51.5 * Math.PI / 180), ele: null, hr: null }));
  const hrs = [0, 20, 40, 60].map(s => ({ time: t0 + s * 1000, hr: 120 + s }));
  const r = I.runFromPoints(pts, hrs, {});
  eq(r.samples[0].hr, 120); eq(r.samples[60].hr, 180);
  eq(r.elevGain, null);
});
test('importers.splitsFrom on synthetic samples', () => {
  // 4 m/s for 1 km (250 s), then 5 m/s for 1 km (200 s), then 500 m at 2.5 m/s (200 s)
  const samples = [];
  for (let t = 0; t <= 650; t += 10) {
    let d;
    if (t <= 250) d = t * 4; else if (t <= 450) d = 1000 + (t - 250) * 5; else d = 2000 + (t - 450) * 2.5;
    samples.push({ t, d, hr: t <= 250 ? 140 : 160 });
  }
  const sp = I.splitsFrom(samples);
  eq(sp.length, 3);
  approx(sp[0].sec, 250, 0.01); approx(sp[1].sec, 200, 0.01); approx(sp[2].sec, 200, 0.01);
  eq(sp[0].km, 1); approx(sp[2].km, 0.5, 0.01);
  eq(sp[0].hr, 140);
  eq(I.splitsFrom([]), []);
  eq(I.splitsFrom([{ t: 0, d: null, hr: 100 }]), []);
});

test('service worker caches every app file', async () => {
  const fs = await import('node:fs');
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const files = ['js', 'js/views'].flatMap(d => fs.readdirSync(new URL('../' + d, import.meta.url)).filter(f => f.endsWith('.js')).map(f => `./${d}/${f}`));
  const missing = files.filter(f => !sw.includes(`'${f}'`));
  if (missing.length) throw new Error('missing from sw.js SHELL: ' + missing.join(', '));
});

// ---------- reading Health instead of asking ----------
const H = await import('../js/fromhealth.js');
const hrun = (date, km, min, avgHR, maxHR, kind = 'run') => ({ date, kind, distance: km * 1000, duration: min * 60, avgHR, maxHR });
test('fromhealth: age from birth date, before and after the birthday', () => {
  eq(H.ageFrom('2008-06-10', '2026-06-09'), 17);
  eq(H.ageFrom('2008-06-10', '2026-06-10'), 18);
  eq(H.ageFrom(null), null);
});
test('fromhealth: resting HR is the 7-day median', () => {
  const m = [50, 51, 60, 52, 49].map((v, i) => ({ kind: 'rhr', date: U.addDays('2026-12-24', -i), value: v }));
  eq(H.restingHR(m, '2026-12-24'), 51);
});
test('fromhealth: max HR ignores glitches and short runs', () => {
  const runs = [hrun('2026-12-01', 5, 25, 170, 196), hrun('2026-12-02', 1, 4, 150, 205), hrun('2026-12-03', 8, 45, 140, 231)];
  eq(H.maxHRSeen(runs, '2026-12-24').bpm, 196);
});
test('fromhealth: running now and level from the log', () => {
  const runs = Array.from({ length: 16 }, (_, i) => hrun(U.addDays('2026-12-24', -i * 3), 6, i % 4 === 0 ? 55 : 35, 145, 170));
  const now = H.runningNow(runs, '2026-12-24');
  eq([now.longest, now.typical], [55, 35]);
  assert(now.runsNow >= 2 && now.runsNow <= 3, 'runsNow ' + now.runsNow);
  eq(H.levelGuess([], '2026-12-24'), null);
  eq(H.levelGuess(runs, '2026-12-24'), 'returning');
});
test('fromhealth: best effort needs a hard heart rate, prefers the best', () => {
  const easy = hrun('2026-12-10', 8, 48, 140, 165);       // easy: ignored
  const hard = hrun('2026-12-12', 5, 24.8, 182, 196);     // 5K at 92% of max
  const mid = hrun('2026-12-14', 5, 26, 172, 190);        // 88% of 196 is 172.5: just under
  const e = H.bestEffort([easy, hard, mid], 196, '2026-12-24');
  eq(e.run, hard); eq(e.how, 'hard run');
  approx(e.vdot, S.vdotFromRace(5000, 24.8 * 60), 1e-9);
  eq(H.bestEffort([easy], 196, '2026-12-24'), null);
  eq(H.bestEffort([hard], null, '2026-12-24'), null); // no max HR: can't judge effort
});
test('fromhealth: profile follows Health but not values set by hand', () => {
  const x = { profile: { maxHR: 190, maxEstimated: true, manual: { weight: true }, weight: 70 }, runs: [hrun('2026-12-12', 5, 25, 180, 198)],
    metrics: [{ kind: 'rhr', date: '2026-12-24', value: 50 }, { kind: 'weight', date: '2026-12-20', value: 72 }] };
  const ch = H.refreshProfile(x, { birthDate: '2008-06-10' }, '2026-12-24');
  eq([x.profile.age, x.profile.restHR, x.profile.maxHR, x.profile.weight, x.profile.maxEstimated], [18, 50, 198, 70, false]);
  assert(!ch.includes('weight'), 'weight was manual');
});

test('fromhealth: usual run hour per weekday', () => {
  const at = (date, hh) => ({ date, source: 'apple', start: new Date(`${date}T${hh}:10:00`).toISOString() });
  const runs = [at('2026-12-15', '18'), at('2026-12-08', '18'), at('2026-12-19', '09'), at('2026-12-12', '08'), at('2026-12-05', '09')]; // Tuesdays 18h, Saturdays ~9h
  eq(H.usualHour(runs, 2, '2026-12-24'), 18);
  eq(H.usualHour(runs, 6, '2026-12-24'), 9);
  eq(H.usualHour(runs, 3, '2026-12-24'), 9); // no Wednesdays: median of all
  eq(H.usualHour([], 3, '2026-12-24'), 7);
});

// ---------- your own plan (customplan.js) ----------
const C = await import('../js/customplan.js');
const fakePlan = () => ({
  kind: 'run-coach-plan', version: 1, name: 'Test plan', start: '2026-11-02',
  goal: { type: '10k', date: '2026-11-15', targetSec: 3000 },
  easyHR: { lo: 140, hi: 150, max: 155 },
  phases: { a: 'Phase A' },
  weeks: [
    { phase: 'a', note: 'First week.', days: [[{ type: 'strength', title: 'Strength', parts: [] }], [{ type: 'easy', title: 'Easy 30', parts: [{ label: 'Easy', mins: 30, pace: 'E' }], done: true }], [], [{ type: 'threshold', title: 'Tempo', parts: [{ label: 'Warm-up', mins: 10, pace: 'E' }, { label: 'Tempo', reps: 3, work: '5 min', rec: '90 s jog', pace: 'T' }, { label: 'Cool-down', mins: 5, pace: 'E' }] }], [], [{ type: 'tt', title: '5K test', parts: [{ label: 'Time trial', dist: 5000 }], mins: 40 }], [{ type: 'long', title: 'Long', parts: [{ label: 'Easy', mins: 60, pace: 'E' }] }]] },
    { phase: 'a', recovery: true, days: [[], [{ type: 'easy_strides', title: 'Easy + strides', parts: [{ label: 'Easy', mins: 25, pace: 'E' }, { label: 'Strides', reps: 4, work: '20 s', rec: 'walk back' }] }], [], [], [], [], [{ type: 'race', title: 'Race', parts: [{ label: 'Race', dist: 10000, pace: 'G' }], mins: 50, race: true }]] },
  ],
});
test('custom plan: minutes from parts, strides not counted', () => {
  eq(C.partsMinutes([{ mins: 10 }, { reps: 3, work: '5 min', rec: '90 s jog', pace: 'T' }, { mins: 5 }]), { mins: 33, hardMins: 15 });
  eq(C.partsMinutes([{ mins: 25 }, { label: 'Strides', reps: 4, work: '20 s', rec: 'walk back' }]).mins, 25);
  eq(C.partsMinutes([{ reps: 6, work: '1 min', rec: '1 min easy', hard: true }]).hardMins, 6);
});
test('custom plan: file becomes a plan with dates, weeks and days', () => {
  const { plan, goal } = C.planFromFile(fakePlan(), new Date('2026-11-04T08:00:00Z'));
  eq(plan.weeks.length, 2); eq(plan.end, '2026-11-15'); eq(goal.type, '10k');
  const w = plan.weeks[0];
  eq(w.sessions.map(s => s.date), ['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-07', '2026-11-08']);
  eq(w.mins, 30 + 33 + 40 + 60); eq(w.phaseLabel, 'Phase A'); eq(w.notes, ['First week.']); eq(w.meta.long, 60);
  assert(w.sessions[0].noRun, 'strength is not a run');
  eq(plan.weeks[1].recovery, true); eq(plan.peakLong, 60); eq(plan.easyHR.max, 155);
  eq(plan.input.runDays.includes(2), true);
  eq(P.phaseName(w), 'Phase A');
  let threw = false; try { C.planFromFile({ ...fakePlan(), start: '2026-11-03' }); } catch { threw = true; }
  assert(threw, 'start must be a Monday');
  threw = false; try { C.planFromFile({ ...fakePlan(), weeks: [{ days: [[{ type: 'nonsense', title: 'x' }], [], [], [], [], [], []] }] }); } catch { threw = true; }
  assert(threw, 'unknown session type');
});
test('custom plan: runs since the start tick it off, old links dropped', () => {
  const { plan } = C.planFromFile(fakePlan());
  const runs = [
    { id: 'a', date: '2026-11-03', start: '2026-11-03T07:00:00Z', sessionId: 'old-plan' },
    { id: 'b', date: '2026-11-05', start: '2026-11-05T07:00:00Z' },
    { id: 'c', date: '2026-11-06', start: '2026-11-06T07:00:00Z' }, // no run planned that day
    { id: 'd', date: '2026-10-30', sessionId: 'older' }, // before the plan: untouched
  ];
  eq(C.relinkRuns(plan, runs, '2026-11-06'), 2);
  const tue = plan.weeks[0].sessions[1];
  eq(tue.runId, 'a'); eq(runs[0].sessionId, tue.id); eq(runs[2].sessionId, undefined); eq(runs[3].sessionId, 'older');
  eq(plan.weeks[0].sessions[2].done, true);
});
test('a Watch run on a test day counts as the test', () => {
  const { plan } = C.planFromFile(fakePlan());
  const r = { id: 'x', date: '2026-11-07', kind: 'run' };
  P.autoLink(plan, r);
  eq(r.kind, 'time trial');
  const e = { id: 'y', date: '2026-11-08', kind: 'run' };
  P.autoLink(plan, e);
  eq(e.kind, 'run');
});

test('a run on another day of the week ticks the session it fits', () => {
  const { plan } = C.planFromFile(fakePlan());
  const [, , tempo, tt, long] = plan.weeks[0].sessions;
  // long run done on Friday instead of Sunday: closest fit is the long run, not the tempo
  const r1 = { id: 'r1', date: '2026-11-06', duration: 62 * 60, kind: 'run' };
  eq(P.autoLink(plan, r1)?.id, long.id); eq(long.runId, 'r1');
  // a 5K test done a day early goes to the test, not a nearby easy-ish slot
  const r2 = { id: 'r2', date: '2026-11-06', duration: 24 * 60, kind: 'time trial' };
  eq(P.autoLink(plan, r2)?.id, tt.id);
  // far too short for anything left: nothing ticked
  const r3 = { id: 'r3', date: '2026-11-04', duration: 8 * 60, kind: 'run' };
  eq(P.autoLink(plan, r3), null); eq(!!tempo.done, false);
  // a skipped session is never taken
  const { plan: p2 } = C.planFromFile(fakePlan());
  eq(P.matchSession(p2, { date: '2026-11-06', duration: 32 * 60 })?.type, 'threshold');
  p2.weeks[0].sessions[2].skipped = true;
  eq(P.matchSession(p2, { date: '2026-11-06', duration: 32 * 60 }), null);
});
test('loading a plan: same-day runs claim their day before moved runs', () => {
  const { plan } = C.planFromFile(fakePlan());
  const runs = [
    { id: 'early', date: '2026-11-04', start: '2026-11-04T07:00:00Z', duration: 30 * 60 },
    { id: 'tempo', date: '2026-11-05', start: '2026-11-05T07:00:00Z', duration: 31 * 60 },
  ];
  C.relinkRuns(plan, runs, '2026-11-06');
  eq(runs[1].sessionId, plan.weeks[0].sessions[2].id);
  eq(runs[0].sessionId, undefined); // Tuesday is already done and the tempo has its run
});

test('sleep: whole nights from stage pieces; lie-ins kept, naps skipped, overlaps once', async () => {
  const U = await import('../js/util.js');
  const t = s => new Date(s).getTime();
  const P = (a, b, src = 'watch') => ({ a: t(a), b: t(b), src });
  const hrs = (m, d) => Math.round((m.get(d) || 0) / 360) / 10;
  // Stage pieces across midnight, with a 20-min wake, then a lie-in to 12:30.
  const m = U.sleepByNight([P('2026-12-25T23:40', '2026-12-26T03:00'), P('2026-12-26T03:20', '2026-12-26T10:50'),
    P('2026-12-26T10:50', '2026-12-26T11:30'), P('2026-12-26T11:30', '2026-12-26T12:30'),
    P('2026-12-26T15:00', '2026-12-26T15:40'),                              // an afternoon nap
    P('2026-12-26T23:30', '2026-12-27T07:00'), P('2026-12-27T01:00', '2026-12-27T02:00')]); // a duplicate piece
  eq(hrs(m, '2026-12-26'), 12.5); eq(hrs(m, '2026-12-27'), 7.5); eq(m.size, 2);
  // Phone and Watch both recorded: the one with more wins, not the sum.
  const two = U.sleepByNight([P('2026-12-21T23:00', '2026-12-22T06:00', 'phone'), P('2026-12-21T23:30', '2026-12-22T07:00', 'watch')]);
  eq(hrs(two, '2026-12-22'), 7.5);
  // Up for two hours in the night: still one night.
  eq(hrs(U.sleepByNight([P('2026-12-21T22:00', '2026-12-22T01:00'), P('2026-12-22T03:00', '2026-12-22T07:00')]), '2026-12-22'), 7);
});
test('pain log: every spot and part has a likely injury, and bone signs put stress fractures first', async () => {
  const P = await import('../js/pain.js');
  const ok = (v, what) => eq(v ? 'yes' : `no: ${what}`, 'yes');
  for (const [k] of [...P.FRONT, ...P.BACK, ...P.ELSEWHERE.filter(e => e[0] !== 'other')]) {
    if (k !== 'back' && k !== 'side') ok(P.SPOT_HELP[k], `${k} has a description`);
    for (const part of P.PARTS[k] || [null]) ok(P.likelyInjuries({ spot: k, part }).length > 0, `${k} ${part}`);
  }
  for (const i of P.INJURIES) for (const a of i.at) { const [sp, part] = a.split(':'); ok(!part || P.PARTS[sp]?.includes(part), `${i.id} ${a}`); }
  eq(P.likelyInjuries({ spot: 'achilles', part: 'Middle', whens: ['morning'] })[0].id, 'achilles-mid');
  eq(P.likelyInjuries({ spot: 'heel', part: 'Under the heel', whens: ['morning'] })[0].id, 'plantar');
  eq(P.likelyInjuries({ spot: 'shin', part: 'Inside edge', whens: ['start'] })[0].id, 'mtss');
  eq(P.likelyInjuries({ spot: 'shin', part: 'Inside edge', signs: ['bone'] })[0].id, 'tibia-stress');
  eq(P.likelyInjuries({ spot: 'foot', part: 'Top', signs: ['bone'] })[0].check, true);
  // Advice never names a serious injury for a mild niggle, and an "easy run is OK" never sits next to one.
  const mild = { spot: 'achilles', part: 'Middle', pain: 2, kinds: ['tight'], whens: ['morning'] };
  eq(P.likelyInjuries(mild, 3, { strict: true }).map(i => i.id).join(), 'achilles-mid');
  eq(P.likelyInjuries({ ...mild, kinds: ['sharp'] }, 3, { strict: true }).some(i => i.id === 'achilles-tear'), true);
  for (const [k] of [...P.FRONT, ...P.BACK]) for (const part of P.PARTS[k]) for (const w of P.WHENS) for (const kind of P.KINDS) {
    const rep = { spot: k, part, pain: 1, kinds: [kind[0]], whens: [w[0]] };
    if (P.painAdvice(rep).level === 'green') ok(!P.likelyInjuries(rep, 2, { strict: true }).some(i => i.check && /Don.t run|Stop/.test(i.help)), `${k} ${part} ${w[0]}`);
  }
  eq(P.painAdvice({ spot: 'shin', part: 'Front, on the bone', pain: 1, kinds: ['ache'] }).level, 'amber');
  eq(P.painAdvice({ spot: 'shin', part: 'Inside edge', pain: 1, kinds: ['ache'] }).level, 'green');
  eq(P.likelyInjuries({ spot: 'other' }).length, 0); eq(P.likelyInjuries({}).length, 0);
});

test('pain log: advice levels, one niggle per pain with a daily log, typed places', async () => {
  const P = await import('../js/pain.js');
  eq(P.painAdvice({ pain: 2, kinds: ['tight'] }).level, 'green');
  eq(P.painAdvice({ pain: 3 }).level, 'amber'); eq(P.painAdvice({ pain: 1, kinds: ['sharp'] }).level, 'amber');
  eq(P.painAdvice({ pain: 5 }).level, 'red'); eq(P.painAdvice({ pain: 1, whens: ['worse'] }).level, 'red');
  eq(P.painAdvice({ pain: 1, type: 'bone' }).title, 'Stop running, get it checked'); // an old niggle marked bone
  eq(P.painAdvice({ pain: 4 }).days, 2); eq(P.painAdvice({ pain: 6 }).days, 3);
  eq(P.placeName('left', 'achilles'), 'left Achilles'); eq(P.placeName('right', 'shin'), 'right shin'); eq(P.placeName(null, 'back'), 'lower back');
  eq(P.placeFromText('left calf is tight').spot, 'calf'); eq(P.placeFromText('my right achilles hurts').side, 'right');
  eq(P.placeFromText('back of the knee').spot, 'bknee'); eq(P.placeFromText('felt great'), null);
  const ns = []; let i = 0; const id = () => 'n' + (++i);
  const a = P.recordPain(ns, { side: 'left', spot: 'achilles', part: 'Low, at the heel', pain: 4, kinds: ['tight'], whens: ['morning'], signs: [], source: 'skip' }, '2026-12-26', id);
  eq(a.where, 'left Achilles'); eq(a.type, 'muscle'); eq(a.log.length, 1);
  P.recordPain(ns, { id: a.id, side: 'left', spot: 'achilles', pain: 3, kinds: ['tight'], whens: [], signs: [], source: 'checkin' }, '2026-12-27', id);
  P.recordPain(ns, { id: a.id, side: 'left', spot: 'achilles', pain: 2, kinds: [], whens: [], signs: ['bone'], source: 'checkin' }, '2026-12-27', id);
  eq(ns.length, 1); eq(a.pain, 2); eq(a.type, 'bone'); eq(a.log.map(e => e.pain).join(','), '4,2'); // one line a day, newest wins
  const old = { id: 'o', date: '2026-12-01', where: 'left shin', pain: 5, resolved: false }; ns.push(old);
  P.recordPain(ns, { id: 'o', pain: 3, where: 'left shin' }, '2026-12-27', id);
  eq(old.log.map(e => `${e.date}:${e.pain}`).join(','), '2026-12-01:5,2026-12-27:3'); eq(old.where, 'left shin'); // an old niggle keeps its history
  // Rest days change the plan itself (not copies), skip done runs and leave an illness pause alone.
  const plan = { weeks: [{ sessions: [{ id: 's1', date: '2026-12-27' }, { id: 's2', date: '2026-12-28', skipped: true }, { id: 's3', date: '2026-12-29', skipped: 'ill' }, { id: 's4', date: '2026-12-29', done: true }, { id: 's5', date: '2026-12-30' }] }] };
  eq(P.restSessions(plan, '2026-12-27', 3, 'n1').join(','), 's1,s2');
  const ss = plan.weeks[0].sessions;
  eq(ss[0].skipped, 'injured'); eq(ss[0].niggleId, 'n1'); eq(ss[1].skipped, 'injured'); eq(ss[2].skipped, 'ill'); eq(ss[3].skipped, undefined); eq(ss[4].skipped, undefined);
});
test('trends compare only weeks since you started running', async () => {
  const W = await import('../js/analysis.js');
  const runs = [];
  // 7 weeks of running, 3 runs a week of 30 min, every week the same
  for (let d = 0; d < 49; d++) if (d % 7 < 3) runs.push({ date: U.addDays('2026-12-24', -d), duration: 1800, distance: 5000 });
  const tr = W.trends(runs, '2026-12-24');
  eq(tr.weeksB, 2); // first run 44 days ago: 2 whole weeks before the last 4
  const rw = tr.find(x => x.k === 'Runs a week');
  eq(Math.round(rw.a * 10) / 10, 3); eq(Math.round(rw.b * 10) / 10, 3);
  eq(W.trends(runs.filter(r => r.date > '2026-11-20'), '2026-12-24'), null); // under 6 weeks: no trend
});

test('readiness: last night\'s sleep in hours and minutes', async () => {
  const S = await import('../js/science.js');
  const st = { metrics: [{ date: '2026-12-24', kind: 'sleep', value: 5.995 }], checkins: [], niggles: [] };
  const r = S.readiness(st, '2026-12-24');
  eq(r.level, 'amber'); eq(r.reasons[0], 'Short sleep last night (6 h 00)');
});

test('weekly streak: plan weeks at 80%, frozen weeks, this week once earned', async () => {
  const A = await import('../js/analysis.js');
  const mk = (monday, n, done) => ({ monday, sessions: Array.from({ length: n }, (_, i) => ({ id: monday + i, date: U.addDays(monday, i), done: i < done })) });
  const st = { runs: [{ date: '2026-11-02' }], niggles: [], plan: { weeks: [
    mk('2026-11-02', 4, 4), mk('2026-11-09', 4, 1), mk('2026-11-16', 4, 4), mk('2026-11-23', 5, 4), mk('2026-11-30', 4, 0), mk('2026-12-07', 4, 4), mk('2026-12-14', 4, 2),
  ] } };
  st.niggles.push({ date: '2026-12-01', resolved: '2026-12-05' }); // week of 30 Nov: frozen
  let r = A.weekStreak(st, '2026-12-16');
  eq(r.weeks, 3); eq(r.thisWeek, false); // 16 Nov, 23 Nov (4 of 5), [30 Nov frozen], 7 Dec
  st.plan.weeks[6].sessions.forEach(s => { s.done = true; });
  r = A.weekStreak(st, '2026-12-16');
  eq(r.weeks, 4); eq(r.thisWeek, true);  // The same week paused for illness instead of a niggle: still frozen, not broken.
  st.niggles = [];
  eq(A.weekStreak(st, '2026-12-16').weeks, 2);           // unfrozen, the 0-of-4 week breaks it
  st.plan.weeks[4].sessions.forEach(s => { s.skipped = 'ill'; });
  eq(A.weekStreak(st, '2026-12-16').weeks, 4);
});

test('time trials: placed every n weeks on a sensible day, undone on change', async () => {
  const T = await import('../js/timetrials.js');
  const { plan } = C.planFromFile({ ...fakePlan(), weeks: Array.from({ length: 10 }, (_, i) => ({ phase: 'a', recovery: i === 3, days: [[], [{ type: 'easy', title: 'Easy', parts: [{ mins: 30, pace: 'E' }] }], [], [{ type: 'threshold', title: 'Tempo', parts: [{ mins: 40, pace: 'T' }] }], [], [{ type: 'easy', title: 'Easy', parts: [{ mins: 30, pace: 'E' }] }], [{ type: 'long', title: 'Long', parts: [{ mins: 60, pace: 'E' }] }]] })).concat([{ phase: 'a', days: [[], [], [], [], [], [], [{ type: 'race', title: 'Race', parts: [{ dist: 10000, pace: 'G' }], mins: 50, race: true }]] }]) });
  const n = T.scheduleTimeTrials(plan, 4, '2026-11-02');
  const tts = plan.weeks.map((w, i) => w.sessions.some(s => s.type === 'tt') ? i : null).filter(x => x != null);
  eq(tts, [1, 5]); eq(n, 2);          // week 0 is this week, 3 is recovery, 9–10 too close to the race
  const w1 = plan.weeks[1];
  eq(w1.sessions.find(s => s.type === 'tt').date, U.addDays(w1.monday, 3)); // took the tempo's day
  eq(w1.mins, 30 + 50 + 30 + 60);
  T.scheduleTimeTrials(plan, 0, '2026-11-02');
  eq(plan.weeks.flatMap(w => w.sessions).filter(s => s.type === 'tt').length, 0);
  eq(w1.sessions[1].type, 'threshold'); eq(w1.mins, 30 + 40 + 30 + 60);
});

// ---- easing back in (comeback.js) ----
const B = await import('../js/comeback.js');
const T0 = '2027-02-01'; // a Monday, in the build phase
const backState = (o = {}) => ({ profile: {}, prefs: {}, runs: [], metrics: [], checkins: [], niggles: [], goal: { type: 'half', date: '2027-05-16' },
  plan: P.generatePlan({ goal: { type: 'half', date: '2027-05-16', targetSec: 6646 }, start: '2026-12-21', level: 'returning', runDays: [2, 4, 6, 0], longDay: 0, qualityDay: 2, strengthDays: [1, 5], currentLongest: 28, typicalRun: 25, runsNow: 3 }), ...o });
const live = st => P.planSessions(st.plan);
const rest = (st, from, days, id) => { for (const s of live(st)) if (s.date >= from && s.date < U.addDays(from, days)) { s.skipped = id ? 'injured' : 'ill'; if (id) s.niggleId = id; } };
const sore = (o = {}) => ({ id: 'n1', date: T0, where: 'left Achilles', spot: 'achilles', side: 'left', pain: 3, kinds: [], whens: ['morning'], signs: [], type: 'muscle', resolved: false, log: [{ date: T0, pain: 3 }], ...o });
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
const shape = st => JSON.stringify(sorted(st.plan.weeks));
const fast = s => P.HARD_TYPES.has(s.type) || s.type === 'easy_strides';

test('comeback: easy days grow with the time off', () => {
  eq([2, 5, 10, 20, 40].map(d => B.easyDays('injured', d)), [7, 10, 14, 21, 28]);
  eq(B.easyDays('injured', 2, { speedSpot: true }), 14); eq(B.easyDays('injured', 2, { bone: true }), 28);
  eq([2, 5, 10, 20, 40].map(d => B.easyDays('ill', d)), [3, 7, 14, 21, 28]); eq(B.easyDays('ill', 2, { chest: true }), 7);
  eq([5, 9, 12, 20, 40].map(d => B.easyDays('away', d)), [0, 3, 7, 14, 28]);
});

test('comeback: no hard run, sprint or time trial after an injury, and all of it comes back', () => {
  const st = backState({ niggles: [sore()] }), written = shape(st);
  eq(live(st).find(s => s.type === 'tt').date, '2027-02-13');
  rest(st, T0, 2, 'n1'); const rested = shape(st);
  const res = B.adaptPlan(st, T0), c = B.comeback(st, T0);
  eq(c.easyUntil, '2027-02-16'); eq(c.testFrom, '2027-02-24');            // 14 days for an Achilles, a week more for a test
  eq(live(st).filter(s => s.date >= T0 && s.date <= c.easyUntil && !s.skipped && fast(s)).length, 0);
  eq(live(st).filter(s => s.type === 'tt')[0].date, '2027-03-13');         // the next one is close enough: this one is dropped
  eq(res.moved.map(m => [m.from, m.to]), [['2027-02-13', null]]); eq(live(st).find(s => s.date === '2027-02-13').eased.next, '2027-03-13');
  const knee = backState({ niggles: [sore({ spot: 'knee' })] }); rest(knee, T0, 2, 'n1');
  const mv = B.adaptPlan(knee, T0).moved[0]; assert(mv.from === '2027-02-13' && mv.to >= B.comeback(knee, T0).testFrom && mv.to < '2027-02-22', 'moved about a week');
  eq(B.noHops(st, '2027-02-05'), true); eq(B.noHops(st, '2027-02-18'), false);
  const once = shape(st);
  const again = B.adaptPlan(st, T0); eq(shape(st), once); eq(B.changeLine(again), null);  // running it twice changes nothing
  for (const w of st.plan.weeks) assert(w.mins >= 0, 'week minutes');
  B.unease(st.plan, T0); eq(JSON.parse(shape(st)), JSON.parse(rested));
  for (const s of live(st)) if (s.niggleId) { s.skipped = false; delete s.niggleId; }
  st.niggles = []; B.adaptPlan(st, T0); eq(JSON.parse(shape(st)), JSON.parse(written));    // "Undo rest": the plan as it was
});

test('comeback: an open injury keeps moving the dates, a stale one does not', () => {
  const st = backState({ niggles: [sore({ log: [{ date: '2027-02-05', pain: 2 }] })] });
  eq(B.comeback(st, '2027-02-06').easyUntil, '2027-02-20');
  eq(B.comeback(st, '2027-02-17').easyUntil, '2027-02-19');               // 12 days with nothing logged: counted from the last entry
  st.niggles[0].resolved = '2027-02-06';
  eq(B.comeback(st, '2027-02-08').easyUntil, '2027-02-20');
  eq(B.comeback(st, '2027-04-01'), null);
});

test('comeback: illness, a cold, a gap and tired days', () => {
  let st = backState(); rest(st, T0, 2);
  eq(B.comeback(st, T0).easyUntil, '2027-02-05');
  st.illness = { date: T0, level: 'rest', days: 3 }; eq(B.comeback(st, T0).easyUntil, '2027-02-09');
  st = backState({ mild: { date: T0, days: 3 } }); eq(B.comeback(st, T0).easyUntil, '2027-02-03');
  B.adaptPlan(st, T0); eq(live(st).find(s => s.date === '2027-02-02').type, 'easy');       // the fartlek
  eq(live(st).find(s => s.date === '2027-02-16').type, 'interval');
  st = backState({ runs: [{ id: 'a', date: '2027-01-20', duration: 1800, distance: 5000 }] });
  eq(B.comeback(st, T0).kind, 'away'); eq(B.comeback(st, T0).easyUntil, '2027-02-08');
  st = backState(); for (const d of ['2027-01-28', '2027-01-30']) Object.assign(live(st).find(s => s.date === d), { skipped: true, skipReason: 'tired' });
  eq(B.comeback(st, T0).kind, 'tired');
});

test('comeback: your own changes to a moved time trial stick', () => {
  const make = () => { const st = backState({ niggles: [sore({ spot: 'knee' })] }); rest(st, T0, 2, 'n1'); B.adaptPlan(st, T0); return st; };
  const tests = st => live(st).filter(s => s.type === 'tt').length, moved = st => live(st).find(s => s.eased?.kind === 'test');
  const n = tests(make());
  let st = make(), t = moved(st); t.skipped = true; B.adaptPlan(st, T0); eq(tests(st), n); eq(t.type, 'tt'); eq(t.skipped, true);
  st = make(); t = moved(st); t.date = U.addDays(t.date, 1); const d = t.date; B.adaptPlan(st, T0); eq(t.type, 'tt'); eq(t.date, d); eq(tests(st), n);
  st = make(); t = moved(st); B.swapForEasy(t); B.adaptPlan(st, T0); eq(t.type, 'easy'); eq(tests(st), n - 1); eq(t.orig.type, 'tt');
  st = make(); t = moved(st); B.adaptPlan(st, '2027-02-15'); eq(tests(st), n);              // its old day has gone: it stays, once
  B.adaptPlan(st, '2027-02-16'); eq(tests(st), n);
  st = make(); t = moved(st);
  const from = B.testWeeks(st.plan, '2027-02-24', { except: t.id, gap: 0 }).filter(o => o.date > t.date).at(-1);
  const to = B.moveTest(st.plan, t.id, from.week.monday, T0); eq(to, from.date); B.adaptPlan(st, T0); eq(tests(st), n); eq(live(st).find(s => s.date === to && !s.noRun).type, 'tt');
});

test('comeback: runs already done and the race are never touched; "keep" is yours except when injured', () => {
  const st = backState({ mild: { date: T0, days: 14 } });
  const done = live(st).find(s => s.date === '2027-02-02'); done.done = true;
  const later = live(st).find(s => s.date === '2027-02-13'); later.keep = true;
  B.adaptPlan(st, T0); eq(done.type, 'fartlek'); eq(later.type, 'tt');
  st.niggles = [sore()]; B.adaptPlan(st, T0); eq(later.type, 'easy');
  const end = backState({ niggles: [sore({ date: '2027-05-10', log: [{ date: '2027-05-10', pain: 4 }] })] });
  B.adaptPlan(end, '2027-05-10'); assert(live(end).some(s => s.type === 'race'), 'race stays');
});

test('comeback: a run done on an eased day stays the easy run it was', () => {
  const st = backState({ mild: { date: T0, days: 3 } }); B.adaptPlan(st, T0);
  const s = live(st).find(q => q.date === '2027-02-02'); eq(s.type, 'easy'); s.done = true; delete st.mild;
  B.adaptPlan(st, '2027-02-03'); eq(s.type, 'easy');
});

test('comeback: the next long run stays within 10% of the longest in 30 days', () => {
  const st = backState({ runs: ['2027-01-24', '2027-01-26', '2027-01-28', '2027-01-30'].map((date, i) => ({ id: 'r' + i, date, duration: 30 * 60, distance: 5000 })) });
  B.adaptPlan(st, T0); eq(live(st).find(s => s.date === '2027-02-07').mins, 33);
  eq(live(st).find(s => s.date === '2027-02-21').mins, live(backState()).find(s => s.date === '2027-02-21').mins);
});

test('comeback: any mix of events leaves the plan reversible and free of early hard runs', () => {
  let seed = 7; const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  for (let k = 0; k < 150; k++) {
    const st = backState(), today = U.addDays('2026-12-28', rnd(110)), from = U.addDays(today, -rnd(12)), days = 1 + rnd(9);
    if (rnd(2)) { st.niggles = [sore({ spot: ['achilles', 'knee', 'shin'][rnd(3)], date: from, pain: rnd(9), log: [{ date: from, pain: rnd(9) }], resolved: rnd(2) ? U.addDays(from, rnd(8)) : false })]; rest(st, from, days, 'n1'); } else rest(st, from, days);
    if (rnd(3) === 0) st.mild = { date: today, days: 3 };
    const tt = live(st).filter(s => s.type === 'tt').length, was = JSON.parse(shape(st));
    B.adaptPlan(st, today); const one = shape(st); B.adaptPlan(st, today); eq(shape(st), one);
    const c = B.comeback(st, today);
    if (c) for (const s of live(st)) if (s.date >= today && !s.skipped && !s.done && s.type !== 'race') {
      const w = st.plan.weeks.find(q => q.sessions.includes(s)); if (w.sessions.some(q => q.type === 'race')) continue;
      assert(!(s.date <= c.easyUntil && P.HARD_TYPES.has(s.type)), `hard on ${s.date}, easy until ${c.easyUntil}`);
      assert(!(s.type === 'tt' && s.date < c.testFrom), `test on ${s.date}, not before ${c.testFrom}`);
    }
    assert(live(st).filter(s => s.type === 'tt').length <= tt, 'no extra time trials');
    for (const t of live(st).filter(s => s.eased?.kind === 'test')) assert(!live(st).some(s => /^long/.test(s.type) && !s.skipped && Math.abs(U.daysBetween(s.date, t.date)) === 1), 'a moved test is not next to a long run');
    B.unease(st.plan, today); eq(JSON.parse(shape(st)), was);
  }
});

test('effort points: heart rate, rating, pace, and the weekly verdict', async () => {
  const E = await import('../js/effort.js');
  const profile = { restHR: 50, maxHR: 195, vdot: 40 };
  const z = (await import('../js/science.js')).hrZones(profile);
  const easy = { date: '2026-12-20', duration: 1800, distance: 5000, avgHR: Math.round((z[1].lo + z[1].hi) / 2) };
  eq(E.runEffort(easy, profile).pts, 45);                       // 30 min in zone 2 × 1.5
  eq(E.runEffort({ ...easy, rpe: 3 }, profile).pts, Math.round((45 + 30 * E.rpeWeight(3)) / 2));
  const noHR = { date: '2026-12-20', duration: 1800, distance: 6000 };  // 5:00/km: faster than easy at VDOT 40
  assert(E.runEffort(noHR, profile).pts > 45, 'a fast run without heart rate scores above easy');
  assert(Math.abs(E.rpeWeight(3) - 1.5) < 0.05 && Math.abs(E.rpeWeight(7) - 3.75) < 0.1, 'ratings line up with zones 2 and 4');
  // four steady weeks of 3 easy runs, then a week of 6: too much
  const runs = [];
  for (let w = 1; w <= 4; w++) for (let i = 0; i < 3; i++) runs.push({ ...easy, date: U.addDays('2026-12-21', -7 * w + i * 2) });
  for (let i = 0; i < 6; i++) runs.push({ ...easy, date: U.addDays('2026-12-21', i) });
  const v = E.effortVerdict({ runs, profile, plan: null }, '2026-12-27');
  eq(v.base, 135); eq(v.last7, 270); eq(v.level, 'too much');
});

test('a run only ticks a session when it did most of it', () => {
  const { plan } = C.planFromFile(fakePlan());
  const long = plan.weeks[0].sessions[4]; // 60 min on Sunday
  const short = { id: 's', date: '2026-11-08', duration: 40 * 60, kind: 'run' };
  P.autoLink(plan, short);
  eq(long.runId, 's'); eq(long.done, false); eq(long.partial, true);
  eq(P.completes({ duration: 20 * 60 }, { mins: 25 }), true);
  eq(P.completes({ duration: 13 * 60 }, { mins: 25 }), false);
  eq(P.completes({ duration: 25 * 60, distance: 5010 }, plan.weeks[0].sessions[3]), true); // the 5K test, effort only
});

test('what to wear follows the feels-like temperature, rain and wind', async () => {
  const W = await import('../js/weather.js');
  const hr = (feels, rain = 0, wind = 5, temp = feels) => [{ t: '2026-12-24T08:00', temp, feels, rain, wind }];
  eq(/T-shirt/.test(W.advice(hr(10)).wear), true);         // +10 → 20: T-shirt and shorts
  eq(/gloves and a hat/.test(W.advice(hr(-9)).wear), true);
  eq(/rain jacket/.test(W.advice(hr(2, 80)).wear), true);
  eq(/ice/.test(W.advice(hr(-1)).note), true);
  eq(W.advice(hr(4)).wear.startsWith('Long-sleeve top,'), true);    // 4 + 10 = 14: long sleeves
  eq(W.advice(hr(4), 'intervals').wear.startsWith('T-shirt'), true); // 4 + 12 = 16: hard work warms you more

});

test('saved routes: a run on the same loop matches, a different one does not', async () => {
  const RT = await import('../js/routes.js');
  // A 1 km square loop near London, and the same loop with GPS wobble, run the other way round.
  const sq = [[51.5, -0.1], [51.5045, -0.1], [51.5045, -0.0928], [51.5, -0.0928], [51.5, -0.1]];
  const dense = RT.resample(sq, 60);
  const wobble = dense.map(([a, b], i) => [a + Math.sin(i) * 0.00008, b + Math.cos(i) * 0.00008]).reverse();
  const rt = RT.newRoute({ route: dense, date: '2026-12-01' }, 'Square');
  eq(Math.round(rt.m / 100), 20); // about 2 km round
  eq(RT.matchRoute({ route: wobble }, [rt])?.name, 'Square');
  const half = dense.slice(0, 30);
  eq(RT.matchRoute({ route: half }, [rt]), null);                // only half of it
  const detour = dense.map(([a, b], i) => i >= 45 ? [a + 0.0025, b] : [a, b]); // last quarter 280 m off the route
  eq(RT.matchRoute({ route: detour }, [rt]), null);
  const elsewhere = dense.map(([a, b]) => [a + 0.01, b]);
  eq(RT.matchRoute({ route: elsewhere }, [rt]), null);           // 1 km north
  const n = RT.routeNote({ id: 'x', date: '2026-12-10', duration: 600, distance: 2000 }, rt,
    [{ id: 'a', date: '2026-12-02', duration: 720, distance: 2000, avgHR: 140 }, { id: 'b', date: '2026-12-05', duration: 700, distance: 2000, avgHR: 144 }, { id: 'x', date: '2026-12-10' }], false);
  eq(n.nth, 3); eq(Math.round(n.pace[0]), 350);
});

test('month recap adds up one month only', async () => {
  const A = await import('../js/analysis.js');
  const st = { runs: [
    { id: 'a', date: '2026-11-03', duration: 1800, distance: 5000 },
    { id: 'b', date: '2026-11-10', duration: 3600, distance: 10000 },
    { id: 'c', date: '2026-11-17', duration: 1500, distance: 5000 },
    { id: 'd', date: '2026-12-01', duration: 1800, distance: 5000 },
  ], metrics: [], plan: null };
  const r = A.monthRecap(st, '2026-11');
  eq(r.runs, 3); eq(Math.round(r.km), 20); eq(r.longest.id, 'b'); eq(r.quick.id, 'c'); eq(r.favDay, 2); // three Tuesdays
  eq(A.monthRecap(st, '2026-10'), null);
});


// ---------- guards, insights, check-in words ----------
const G = await import('../js/guards.js');
const N = await import('../js/insights.js');
const X = await import('../js/labcore.js');
const D = await import('../js/deck.js');
test('guards: neck check sends chest and fever to rest, nose-only to easy', () => {
  eq(G.neckCheck({ chest: true }).days, 7);
  eq(G.neckCheck({ fever: true }).days, 3);
  assert(G.neckCheck({ neckOnly: true }).level !== 'rest', 'nose only should not be rest');
});
test('guards: bone pain flags after 3 days, or at once if worse while running', () => {
  const st = { niggles: [
    { date: '2026-12-20', type: 'bone', resolved: false },
    { date: '2026-12-23', type: 'bone', resolved: false, worse: true },
    { date: '2026-12-23', type: 'bone', resolved: false },
    { date: '2026-12-10', type: 'muscle', resolved: false },
  ] };
  eq(G.boneFlags(st, '2026-12-24').length, 2);
});
test('guards: return ladder by days away, first-week cap 75%', () => {
  const runs = d => [{ date: d, distance: 20000 }, { date: U.addDays(d, -7), distance: 20000 }];
  eq(G.returnLadder({ runs: runs('2026-12-20') }, '2026-12-24'), null);
  eq(G.returnLadder({ runs: runs('2026-12-10') }, '2026-12-24').id, 'repeat');
  eq(G.returnLadder({ runs: runs('2026-11-30') }, '2026-12-24').id, 'back');
  const r = G.returnLadder({ runs: runs('2026-11-01') }, '2026-12-24');
  eq(r.id, 'rebuild'); approx(r.cap, r.weekKm * 0.75, 1e-9);
});
test('guards: a week back to normal after a light week is not a jump', () => {
  const runs = [];
  for (let w = 1; w <= 4; w++) for (const k of [0, 2, 4]) runs.push({ id: `r${w}${k}`, date: U.addDays('2026-12-24', -7 * w - k), duration: 2700, avgHR: 140 });
  runs.splice(0, 3); // a light week last week
  for (const k of [0, 2, 4]) runs.push({ id: `n${k}`, date: U.addDays('2026-12-24', -k), duration: 2700, avgHR: 140 });
  const g = G.loadGuard({ runs, cross: [], plan: null, profile: { restHR: 50, maxHR: 200 } }, '2026-12-24');
  assert(!g.lines.some(l => l.id === 'week'), 'flagged a return to the usual week: ' + JSON.stringify(g.lines));
});
test('insights: best effort ignores samples that cover only part of the run', () => {
  const samples = Array.from({ length: 45 }, (_, i) => ({ t: i * 20, d: i * 100 })); // 4.4 km of a 14 km run
  const run = { distance: 14000, duration: 5400, samples };
  eq(N.bestEffort(run, 1000), null, 'no 1 km best from a partial track');
  const full = { distance: 5000, duration: 1500, samples: Array.from({ length: 51 }, (_, i) => ({ t: i * 30, d: i * 100 })) };
  approx(N.bestEffort(full, 1000), 300, 1, '1 km inside an even 5 km');
  approx(N.bestEffort({ distance: 5020, duration: 1490 }, 5000), 1490 * 5000 / 5020, 1e-6, 'whole-run match, scaled to 5 km');
});
test('check-in words fill in the fields', () => {
  const p = X.parseFeel('Legs heavy, left calf tight and I slept badly. Exams.');
  eq(p.legs, 4); eq(p.sleep, 2); eq(p.stress, 4); eq(p.spot, true); eq(p.where, 'left calf');
  const b = X.parseFeel('right shin hurts to press, gets worse while I run');
  eq(b.type, 'bone'); eq(b.worse, true); eq(b.where, 'right shin');
  eq(Object.keys(X.parseFeel('fine')).length, 0);
});
test('fuel plan: nothing under an hour, gels past 75 minutes', () => {
  assert(X.fuelPlan(40).length === 1);
  assert(X.fuelPlan(105).some(l => /45 min, 80 min/.test(l)), X.fuelPlan(105).join(' | '));
});
test('Anki deck: tab-separated, three columns, no calorie talk', () => {
  const lines = D.ankiText().trim().split('\n').filter(l => !l.startsWith('#'));
  eq(lines.length, D.DECK.length);
  assert(lines.every(l => l.split('\t').length === 3));
  assert(!/calorie/i.test(D.ankiText()));
});


test('doubtful workouts: the bad ones from Apple Health are set aside, real runs are not', async () => {
  const ST = await import('../js/store.js');
  const t = (h, m, s2) => h * 3600 + m * 60 + s2;
  const bad = [[6.1, t(2, 52, 17)], [3.0, t(1, 39, 25)], [4.1, t(1, 41, 11)], [3.7, t(22, 19, 52)], [2.3, t(1, 26, 19)], [1.0, t(1, 33, 0)], [3.5, t(17, 21, 35)], [5.7, t(2, 43, 23)]];
  for (const [km, sec] of bad) assert(ST.runDoubt({ distance: km * 1000, duration: sec }), `${km} km in ${sec} s should be doubtful`);
  const good = [[1.7, t(0, 17, 0)], [5, t(0, 24, 50)], [14, t(1, 30, 0)], [21.1, t(1, 50, 46)], [3, t(0, 30, 0)], [8, t(1, 40, 0)], [0, t(0, 30, 0)]];
  for (const [km, sec] of good) eq(ST.runDoubt({ distance: km * 1000, duration: sec }), null, `${km} km in ${sec} s`);
  eq(ST.runDoubt({ distance: 3700, duration: t(22, 19, 52), trusted: true }), null, 'trusted');
});

test('store: saved data always has a prefs object (picking a coach tone crashed without one)', async () => {
  const ST = await import('../js/store.js');
  assert(ST.get().prefs && typeof ST.get().prefs === 'object', 'prefs missing');
});

// ---------- routes: runs on part of a route ----------
test('routes: a shorter run on part of a loop, and a longer run containing it, are linked, not new', async () => {
  const RT = await import('../js/routes.js');
  // A 1 km × 1 km square loop in east London (about 4 km), points every ~50 m.
  const la0 = 51.53, lo0 = -0.03, dLa = 1000 / 111320, dLo = 1000 / (111320 * Math.cos(la0 * Math.PI / 180));
  const edge = (a, b, n = 20) => Array.from({ length: n }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
  const A = [la0, lo0], B = [la0, lo0 + dLo], C = [la0 + dLa, lo0 + dLo], D = [la0 + dLa, lo0];
  const loop = [...edge(A, B), ...edge(B, C), ...edge(C, D), ...edge(D, A), A];
  const route = RT.newRoute({ id: 'r0', route: loop, date: '2026-12-01' }, 'Square');
  const run = (id, pts) => ({ id, route: pts, date: '2026-12-20' });
  // Full loop: a full match, no overlap.
  assert(RT.matchRoute(run('full', loop), [route]), 'full loop should match');
  eq(RT.routeOverlap(run('full', loop), [route]), null, 'full match is not a partial');
  // Half the loop (A→B→C, 2 km): part of it.
  const half = RT.routeOverlap(run('half', [...edge(A, B), ...edge(B, C), C]), [route]);
  eq(half?.kind, 'part', 'half'); approx(half.sharedM, 2000, 250, 'shared');
  // The loop plus 1 km out and back from A to the south: contains it.
  const S = [la0 - 500 / 111320, lo0];
  const longer = RT.routeOverlap(run('long', [...edge(S, A, 10), ...loop, ...edge(A, S, 10), S]), [route]);
  eq(longer?.kind, 'contains', 'longer'); approx(longer.extraM, 1000, 200, 'extra');
  assert(/The whole Square, plus 1\.0 km more/.test(RT.overlapText(longer)), RT.overlapText(longer));
  // Somewhere else entirely: nothing.
  const far = loop.map(([la, lo]) => [la + 0.05, lo]);
  eq(RT.routeOverlap(run('far', far), [route]), null, 'far');
  // Under a kilometre in common: nothing.
  eq(RT.routeOverlap(run('tiny', [...edge(A, B, 10).slice(0, 8)]), [route]), null, 'tiny');
});

// ---------- fitness from the whole log ----------
test('fitness: blends every effort (newest most) instead of taking one run', async () => {
  const F = await import('../js/fitness.js');
  const today = '2026-12-25';
  const tt = (date, sec, kind = 'time trial') => ({ id: date + sec, date, kind, distance: 5000, duration: sec });
  const one = S.vdotFromRace(5000, 22 * 60), two = S.vdotFromRace(5000, 24 * 60);
  // One time trial: exactly its VDOT.
  approx(F.fitnessEstimate({ profile: {}, runs: [tt('2026-12-20', 22 * 60)] }, today).vdot, S.vdotFromRace(5000, 22 * 60), 1e-9, 'single');
  // A fast one 3 months ago and a slower one last week: between them, nearer the recent one.
  const e = F.fitnessEstimate({ profile: {}, runs: [tt('2026-09-25', 22 * 60), tt('2026-12-18', 24 * 60)] }, today);
  assert(e.vdot > two && e.vdot < (one + two) / 2, `blend ${e.vdot} not between ${two} and midpoint`);
  // Older than 6 months: ignored.
  eq(F.fitnessEstimate({ profile: {}, runs: [tt('2026-05-01', 22 * 60)] }, today), null, 'too old');
});

test('fitness: steady runs with heart rate count, calibrated to a recent time trial', async () => {
  const F = await import('../js/fitness.js');
  const today = '2026-12-25';
  const profile = { maxHR: 200, restHR: 50 };
  // Ten even 30-min runs at 6:00/km and 145 bpm (63% of reserve).
  const easy = Array.from({ length: 10 }, (_, i) => ({ id: 'e' + i, kind: 'run', date: U.addDays(today, -3 - 3 * i), distance: 5000, duration: 1800, avgHR: 145,
    splits: Array.from({ length: 5 }, () => ({ km: 1, sec: 360 })) }));
  const hrOnly = F.fitnessEstimate({ profile, runs: easy }, today);
  assert(hrOnly && hrOnly.hr.n === 10 && !hrOnly.calibrated && hrOnly.rough, 'heart-rate only estimate');
  // Add a 5K time trial: the heart-rate part is shifted to agree with it.
  const withTT = F.fitnessEstimate({ profile, runs: [...easy, { id: 't', kind: 'time trial', date: U.addDays(today, -10), distance: 5000, duration: 23 * 60 }] }, today);
  assert(withTT.calibrated, 'calibrated');
  approx(withTT.hr.v, S.vdotFromRace(5000, 23 * 60), 0.01, 'calibrated heart-rate estimate matches the trial');
  // Interval-like pacing is left out.
  const choppy = { ...easy[0], id: 'c', splits: [{ km: 1, sec: 300 }, { km: 1, sec: 420 }, { km: 1, sec: 300 }, { km: 1, sec: 420 }] };
  eq(F.steadyEstimate(choppy, 200, 50), null, 'uneven pacing ignored');
});

test('fitness: a time typed in before keeps counting, once, and new entries join', async () => {
  const F = await import('../js/fitness.js');
  const x = { profile: { vdot: 44, vdotDate: '2026-12-20', vdotFrom: '22:30 entered on 20 Dec 2026' }, runs: [] };
  F.refreshFitness(x, '2026-12-25');
  approx(x.profile.vdot, 44, 1e-9, 'kept'); eq(x.profile.efforts.length, 1, 'carried over once');
  F.refreshFitness(x, '2026-12-25'); eq(x.profile.efforts.length, 1, 'not twice');
  F.addEffort(x, { date: '2026-12-25', distance: 5000, sec: 21 * 60 });
  assert(x.profile.vdot > 44 && x.profile.vdot < S.vdotFromRace(5000, 21 * 60), 'blended with the new time');
});

// ---------- run-extras from the Strava ideas (ideas.js) ----------
const ID = await import('../js/ideas.js');
const _P = await import('../js/pain.js');
const E = await import('../js/effort.js');
test('ideas: effort on the flat takes hills out, and only when there is a climb', () => {
  const flat = { distance: 10000, duration: 3600 };
  eq(ID.flatPace(flat), null, 'no climb, nothing to adjust');
  const hilly = { distance: 10000, duration: 3600, elevGain: 100 };
  const fp = ID.flatPace(hilly);
  approx(fp.real, 360, 1e-9, 'real pace'); approx(fp.flat, 3600 / 10.5, 1e-9, '100 m on a loop ≈ 500 m of flat');
  // Per-km climb, when the splits carry it: uphill km slower in reality, closer on the flat.
  const sp = { distance: 2000, duration: 760, splits: [{ km: 1, sec: 400, up: 20, down: 0 }, { km: 1, sec: 360, up: 0, down: 20 }] };
  const p2 = ID.flatPace(sp);
  approx(p2.per[0].flat, 400 / 1.16, 1e-9, 'up 20 m = +160 m');
  approx(p2.per[1].flat, 360 / 0.94, 1e-9, 'down 20 m = −60 m');
  // A run without heart rate but with hills scores as harder than its raw pace says.
  const prof = { vdot: 45 };
  const raw = E.runEffort({ distance: 8000, duration: 8 * 400 }, prof).pts, adj = E.runEffort({ distance: 8000, duration: 8 * 400, elevGain: 160 }, prof).pts;
  assert(adj >= raw, `hills count: ${adj} ≥ ${raw}`);
});
test('ideas: engine and tank come from effort points, and the plan forecasts them', () => {
  const runs = [];
  for (let i = 0; i < 60; i += 2) runs.push({ id: 'r' + i, date: U.addDays('2026-12-27', -i), distance: 6000, duration: 2400, rpe: 4 });
  const st = { profile: { vdot: 40 }, runs, plan: { weeks: [{ monday: '2026-12-28', sessions: [{ date: '2027-01-02', type: 'easy', mins: 40, hardMins: 0 }, { date: '2027-01-10', type: 'race', mins: 0, hardMins: 0 }] }] } };
  const et = ID.engineTank(st, '2026-12-27');
  assert(et.engine > 0, 'an engine'); assert(et.tank >= 0 && et.tank <= 100, 'tank in range');
  eq(et.ahead.length, 14, 'forecast to race day'); eq(et.race, '2027-01-10');
  // Rest raises the tank.
  const rested = ID.engineTank({ ...st, runs: runs.filter(r => r.date < '2026-12-20') }, '2026-12-27');
  assert(rested.tank > et.tank, `a rested week fills the tank: ${rested.tank} > ${et.tank}`);
  eq(ID.tankWords(80), 'Fresh'); eq(ID.tankWords(null), 'Not enough runs yet');
});
test('ideas: past you races months on a route by easy pace', () => {
  const r = (date, pace, hr) => ({ date, distance: 5000, duration: pace * 5, avgHR: hr, hard: false });
  const py = ID.pastYou([r('2026-09-05', 400, 150), r('2026-09-20', 404, 150), r('2026-12-03', 380, 149), r('2026-12-20', 376, 151)], 5000);
  eq(py.now.ym, '2026-12'); eq(py.then[0].ym, '2026-09');
  eq(py.then[0].lead, Math.round((402 - 378) * 5), 'seconds ahead over 5 km');
  eq(py.then[0].effort, 'at the same heart rate');
  eq(ID.pastYou([r('2026-12-03', 380)], 5000), null, 'one month is not enough');
});
test('ideas: coach note is three lines, with or without the Watch', () => {
  const st = { profile: { vdot: 40 }, runs: [], plan: null };
  const run = { id: 'x', date: '2026-12-27', distance: 6000, duration: 2400 };
  const n = ID.coachNote(run, st, { tone: 'calm' });
  eq(n.length, 3);
  assert(/Rate how it felt/.test(n[2]) && /without the Watch/.test(n[2]), 'asks for a rating when there is no heart rate');
  const d = ID.coachNote({ ...run, rpe: 3, duration: 3700 }, st, { tone: 'direct' });
  assert(/drink/.test(d[2]), 'long run tip');
});
test('ideas: month promises come from the plan and never add runs', () => {
  const ses = [{ date: '2027-01-04', type: 'easy', done: true }, { date: '2027-01-06', type: 'easy', skipped: 'ill' }, { date: '2027-01-08', type: 'strength', noRun: true }];
  const st = { plan: { weeks: [{ sessions: ses }] }, runs: [], profile: {} };
  const o = ID.promiseOptions(st, '2027-01');
  eq(o.find(x => x.kind === 'runs').target, 2); assert(o.find(x => x.kind === 'more').blocked, 'more runs is blocked');
  const pr = ID.promiseProgress(st, { ym: '2027-01', kind: 'runs' }, '2027-01-10');
  eq([pr.done, pr.of, pr.alive], [2, 2, true], 'an illness skip keeps the promise');
});
test('ideas: strength exercises map onto the pain log leg', () => {
  const s = ID.setsPerSpot([{ name: 'Calf raise', sets: '2 × 12' }, { name: 'Single-leg calf raise', sets: 3 }, { name: 'Squat', sets: '2 × 10' }]);
  eq([s.calf, s.achilles, s.quad, s.glute], [5, 5, 2, 2]);
  for (const sp of Object.keys(ID.PROTECTS)) assert([..._P.FRONT, ..._P.BACK].some(x => x[0] === sp), sp + ' is a pain-log spot');
});
test('ideas: checkpoints, home bubble, patch and replay', () => {
  const run = { distance: 2000, duration: 600, samples: [{ t: 0, d: 0 }, { t: 300, d: 1000 }, { t: 600, d: 2000 }] };
  eq(ID.timeAt(run, 500), 150); eq(ID.timeAt(run, 2500), null);
  eq(ID.distAt(run, 450), 1500); eq(ID.distAt({ distance: 1000, duration: 100 }, 50), 500, 'no samples: even pace');
  const pts = [[51.5, -0.03], [51.5, -0.02], [51.5, -0.01]];
  assert(Math.abs(ID.along(pts, [51.5, -0.02]) - 694) < 5, 'metres along the route');
  const home = { lat: 51.5, lon: -0.03, r: 400 };
  eq(ID.trimRoute(pts, home).length, 2, 'the start is cut'); eq(ID.trimRoute(pts, null), pts);
  const P = ID.patch({ runs: [{ date: '2026-12-01', route: pts }] }, { today: '2026-12-27' });
  assert(P.cells.size >= 2 && P.isNew === P.cells.size, 'squares, all new this month');
  const P2 = ID.patch({ runs: [{ date: '2026-12-01', route: pts }] }, { bubble: home, today: '2026-12-27' });
  assert(P2.cells.size < P.cells.size, 'the bubble is left blank');
});
test('ideas: checkpoint legs for the Watch', () => {
  const rt = { id: 'a', m: 5000, cps: [{ name: 'The bridge', m: 1600 }, { name: 'Park gate', m: 3500 }] };
  const easy = { mins: 35, parts: [{ label: 'Easy', mins: 35, pace: 'E' }] };
  const ref = { date: '2026-12-20', distance: 5000, duration: 1800, samples: [{ t: 0, d: 0 }, { t: 900, d: 2500 }, { t: 1800, d: 5000 }] };
  const L = ID.checkpointLegs(easy, rt, [ref]);
  eq(L.legs.map(l => l.m), [1600, 1900, 1500]);
  eq(L.legs[0].name, 'The bridge · usually 9:36'); eq(L.legs[2].name, 'Finish · usually 9:00');
  eq(L.laps, 1); eq(L.extra, 300, '35 min session, 30 min route: 5 min at the end');
  eq(ID.checkpointLegs({ mins: 70, parts: easy.parts }, rt, [ref]).laps, 2, 'two laps for a 70 min run');
  eq(ID.checkpointLegs({ mins: 15, parts: easy.parts }, rt, [ref]), null, 'shorter than the route');
  eq(ID.checkpointLegs({ mins: 40, parts: [{ reps: 5, work: '2 min', pace: 'I' }] }, rt, [ref]), null, 'never intervals');
  const hand = { date: '2026-12-21', distance: 5000, duration: 1500, samples: [] };
  eq(ID.checkpointLegs(easy, rt, [hand]).legs[0].name, 'The bridge · usually 10:24', 'hand-logged runs have no times along the way: easy pace');
});
test('ideas: checkpoints for the Watch recorder', () => {
  const rt = { id: 'a', name: 'Canal', m: 1390, pts: [[51.5, -0.03], [51.5, -0.02], [51.5, -0.01]], cps: [{ name: 'Gate', m: 1043 }, { name: 'Lock', m: 347 }] };
  const p = ID.pointAt(rt.pts, 695, rt.m);
  assert(Math.abs(p[1] + 0.02) < 0.0002, 'halfway is the middle point');
  const run = (dur, id) => ({ id, distance: 1390, duration: dur, samples: [{ t: 0, d: 0 }, { t: dur / 2, d: 695 }, { t: dur, d: 1390 }] });
  const W = ID.watchRoute(rt, [run(600, 'a'), run(500, 'b'), run(700, 'c')], { hard: true });
  eq(W.cps.map(c => c.name), ['Lock', 'Gate'], 'in order along the route');
  eq(W.cps[0].t, 125, 'your best hard run reached the lock at 2:05'); eq(W.ghost, 'your best'); eq(W.lapT, 500);
  eq(ID.watchRoute(rt, [run(600, 'a'), run(500, 'b'), run(700, 'c')]).cps[0].t, 150, 'easy: the typical run');
  const near = ID.watchRoute(rt, [], { bubble: { lat: 51.5, lon: -0.03, r: 400 } });
  eq(near.cps.map(c => c.name), ['Gate'], 'the lock is inside the home bubble'); eq(near.ghost, null);
});
test('plan: a run recorded for a session links to it, even on another day', async () => {
  const P = await import('../js/plan.js');
  const plan = { weeks: [{ monday: '2026-12-28', sessions: [{ id: 'a', date: '2026-12-29', type: 'easy', title: 'Easy', mins: 30 }, { id: 'b', date: '2026-12-31', type: 'threshold', title: 'Tempo', mins: 40 }] }] };
  const run = { id: 'r', date: '2026-12-29', duration: 2400, distance: 8000, kind: 'run', planned: 'b' };
  eq(P.autoLink(plan, run).id, 'b'); eq(run.sessionId, 'b');
});
test('ideas: tune-up races avoid the taper and replace a hard session', () => {
  const wk = (monday, phase, extra = {}) => ({ monday, phase, ...extra, sessions: [{ id: monday + 'i', date: U.addDays(monday, 2), type: 'interval', title: 'Intervals', mins: 40 }, { id: monday + 'l', date: U.addDays(monday, 6), type: 'long', title: 'Long run 60 min', mins: 60 }] });
  const weeks = [wk('2027-01-04', 'base'), wk('2027-01-11', 'build'), wk('2027-01-18', 'build', { recovery: true }), wk('2027-01-25', 'build'), wk('2027-02-01', 'taper')];
  weeks[4].sessions.push({ id: 'race', date: '2027-02-07', type: 'race', title: 'Race' });
  const o = ID.tuneUps({ plan: { weeks }, profile: { vdot: 42 } }, 5000, '2026-12-27');
  eq(o.map(x => x.week), [1, 2], 'not the recovery week, the taper or the last 3 weeks');
  eq(o[0].replaces.title, 'Intervals'); assert(/Long run 60 min becomes an easy 30 min/.test(o[0].after), 'Sunday long run eased');
  eq(ID.tuneUps({ plan: { weeks }, profile: {} }, 16093, '2026-12-27').length, 0, '10 miles needs 5 weeks and not the base phase');
});
test('ideas: route for a session and dark runs', () => {
  const st = { profile: { vdot: 40 }, routes: [{ id: 'a', name: 'Short', m: 3000 }, { id: 'b', name: 'Canal', m: 7000 }] };
  const best = ID.routesFor(st, 45, () => [], {})[0];
  eq(best.route.id, 'b', '7 km fits 45 min easy');
  assert(ID.isDark('2026-12-27T17:30:00'), 'half five in December is dark');
  assert(!ID.isDark('2026-06-27T19:30:00'), 'half seven in June is light');
});
test('routes: a run logged by hand can name its route', async () => {
  const RT = await import('../js/routes.js');
  const rt = { id: 'a', name: 'Canal', m: 5000, pts: [[51.5, -0.03], [51.5, -0.02]] };
  eq(RT.matchRoute({ routeId: 'a' }, [rt])?.name, 'Canal');
  eq(RT.runsOn({ runs: [{ id: 'm', date: '2026-12-01', routeId: 'a' }, { id: 'n', date: '2026-12-02' }] }, rt).map(r => r.id), ['m']);
});
test('fixes: rest for an injury is not a missed run, and pauses the streak', async () => {
  const A = await import('../js/analysis.js');
  const ses = (date, o = {}) => ({ id: date, date, type: 'easy', mins: 30, parts: [], ...o });
  const wk = (n, monday, sessions) => ({ n, monday, mins: 90, sessions });
  assert(!P.counts(ses('2026-12-08', { skipped: 'injured' })) && !P.counts(ses('2026-12-08', { skipped: 'ill' })), 'injured and ill rest is not owed');
  assert(P.counts(ses('2026-12-08')) && P.counts(ses('2026-12-08', { skipped: 'busy' })), 'other runs are');
  assert(P.counts(ses('2026-12-08', { skipped: 'injured', done: true })), 'a run done always counts');
  const st = { niggles: [], runs: ['2026-12-01', '2026-12-03', '2026-12-08'].map(date => ({ date, duration: 1800 })), plan: { start: '2026-11-30', weeks: [
    wk(1, '2026-11-30', [ses('2026-12-01', { done: true }), ses('2026-12-03', { done: true })]),
    wk(2, '2026-12-07', [ses('2026-12-08', { done: true }), ses('2026-12-10', { skipped: 'injured' }), ses('2026-12-12', { skipped: 'injured' })])] } };
  eq(A.weekStreak(st, '2026-12-16').weeks, 1, 'the injured week pauses it');
  st.plan.weeks[1].sessions.forEach(s => { if (s.skipped) s.skipped = 'busy'; });
  eq(A.weekStreak(st, '2026-12-16').weeks, 0, 'two missed runs still break it');
});
test('fixes: zones and time in zone read from Apple Health', () => {
  const x = { profile: { maxHR: 200, restHR: 55 }, sync: {}, runs: [{ hkId: 'A', samples: [] }, { hkId: 'B', zoneSec: [1, 2, 3, 4, 5] }] };
  assert(I.applyAppleZones(x, { at: [137, 151, 166, 180], runs: [{ uuid: 'A', at: [137, 151, 166, 180], sec: [200, 1000, 118, 0, 0] }] }), 'switches to Apple zones the first time');
  eq(x.profile.zonesMode, 'apple');
  const z = S.hrZones(x.profile);
  eq(z.map(q => q.lo), [0, 137, 151, 166, 180]);
  eq(S.runZones(x.runs[0], z)[2], 118, 'zone 3 is Apple\'s own time');
  eq(S.runZones(x.runs[1], z), [1, 2, 3, 4, 5], 'a run Apple has no times for keeps ours');
  x.profile.zonesMode = 'hrr';
  assert(!I.applyAppleZones(x, { at: [137, 151, 166, 180], runs: [] }) && x.profile.zonesMode === 'hrr', 'your own choice is kept after that');
  const y = { profile: { maxHR: 200, restHR: 55 }, runs: [] };
  I.applyAppleZones(y, { at: [0, 0, 0, 0], runs: [] });
  assert(!y.profile.appleZones && !y.profile.zonesMode, 'nonsense limits are ignored');
});
test('fixes: strength leaves out what loads a sore spot, but keeps the rehab', async () => {
  const D = await import('../js/ideas.js');
  const n = { id: 'n', date: '2026-12-27', spot: 'achilles', pain: 4, kinds: ['tight'], whens: ['morning'], signs: [], log: [{ date: '2026-12-27', pain: 4 }] };
  const s = D.soreFor({ niggles: [n] }, '2026-12-28')[0];
  assert(s && !s.out.includes('Calf raise') && s.keep.includes('Calf raise'), 'calf raises stay');
  assert(s.out.length > 0, 'something is left out');
  eq(D.soreFor({ niggles: [{ ...n, resolved: '2026-12-28' }] }, '2026-12-28').length, 0, 'healed');
  eq(D.soreFor({ niggles: [n] }, '2027-01-20').length, 0, 'not heard of for weeks');
});
test('fixes: the check-up belongs to the 1st of the month', async () => {
  const R = await import('../js/guards.js');
  const st = { plan: { start: '2026-12-01', weeks: [] }, prefs: {} };
  const r = R.checkupReminder(st, new Date(2026, 11, 27, 9, 0));
  eq(r[0].id, 'checkup-2027-01'); eq(new Date(r[0].at).getDate(), 1);
  eq(R.checkupReminder(st, new Date(2026, 11, 5, 9, 0)).length, 0, 'not weeks ahead');
  eq(R.checkupReminder({ ...st, plan: { ...st.plan, start: '2026-12-21' } }, new Date(2026, 11, 27)).length, 1, 'a plan 11 days old on the 1st still gets it');
  eq(R.checkupReminder({ ...st, plan: { ...st.plan, start: '2026-12-28' } }, new Date(2026, 11, 29)).length, 0, 'a plan of a few days does not');
  eq(R.checkupReminder({ ...st, prefs: { off: { energy: true } } }, new Date(2026, 11, 27)).length, 0, 'switched off');
});
test('judge: the last run like a planned one, and what to say about it', async () => {
  const J = await import('../js/judge.js');
  const prof = { maxHR: 200, restHR: 55, zonesMode: 'apple', appleZones: [137, 151, 166, 180] };
  const run = (id, date, sec, o = {}) => ({ id, date, start: date + 'T16:00', distance: 4400, duration: 1548, avgHR: 146, apz: { sec }, splits: [350, 352, 356].map(x => ({ km: 1, sec: x })), ...o });
  const ses = (id, date, type, mins, o = {}) => ({ id, date, type, mins, title: id, parts: [], ...o });
  const st = { profile: prof, niggles: [], metrics: [], runs: [run('a', '2026-12-08', [100, 1300, 100, 0, 0]), run('b', '2026-12-10', [100, 500, 900, 48, 0]), run('c', '2026-12-13', [0, 1500, 0, 0, 0])],
    plan: { start: '2026-12-07', weeks: [{ n: 1, monday: '2026-12-07', sessions: [ses('s1', '2026-12-08', 'easy', 25, { done: true, runId: 'a' }), ses('s2', '2026-12-10', 'easy_strides', 27, { done: true, runId: 'b' }), ses('s3', '2026-12-13', 'long', 26, { done: true, runId: 'c' })] },
      { n: 2, monday: '2026-12-14', sessions: [ses('s4', '2026-12-15', 'easy', 25), ses('s5', '2026-12-17', 'easy', 60)] }] } };
  eq(J.runsLike(st, st.plan.weeks[1].sessions[0]).map(x => x.run.id), ['b', 'a'], 'same kind and length, newest first, long runs apart');
  eq(J.runsLike(st, st.plan.weeks[1].sessions[1]).length, 0, 'an hour is not like 25 minutes');
  eq(J.sayRun(st.runs[0], 'easy', st).good.id, 'easy');
  eq(J.sayRun(st.runs[1], 'easy', st).better.id, 'fast');
  const j = J.judgements(st, '2026-12-11');
  eq(j.last.id, 'fast'); eq(j.main, 'last'); eq(j.week.id, 'on');
  st.niggles = [{ id: 'n', date: '2026-12-11', spot: 'achilles', pain: 4, kinds: [], whens: ['morning'], signs: [], log: [{ date: '2026-12-11', pain: 4 }] }];
  const k = J.judgements(st, '2026-12-11');
  eq([k.tip.id, k.main], ['pain', 'tip'], 'pain comes first'); assert(k.tip.text, 'and says what to do');
  J.judgements({ profile: {}, niggles: [], metrics: [], runs: [], plan: null }, '2026-12-11');
});
test('judge: time off is one list and each entry can be taken back and put back', async () => {
  const J = await import('../js/judge.js');
  const ses = (id, date, skipped) => ({ id, date, type: 'easy', mins: 25, parts: [], skipped });
  const st = { runs: [], niggles: [], illness: { date: '2026-12-08', level: 'rest' }, mild: { date: '2026-12-20', days: 3 }, plan: { start: '2026-12-07', weeks: [
    { n: 1, monday: '2026-12-07', sessions: [ses('a', '2026-12-08', 'ill'), ses('b', '2026-12-10', 'ill'), ses('c', '2026-12-13', false)] }, { n: 2, monday: '2026-12-14', busy: true, sessions: [ses('d', '2026-12-19', 'injured')] }] } };
  const before = JSON.stringify(st), list = J.interruptions(st);
  eq(list.map(i => i.kind), ['mild', 'injured', 'busy', 'ill']);
  const ill = list[3]; eq([ill.start, ill.end, ill.ids.length], ['2026-12-08', '2026-12-10', 2]);
  const back = J.removeInterruption(st, ill);
  assert(!J.interruptions(st).some(i => i.kind === 'ill') && !st.illness, 'gone');
  back(st); eq(J.interruptions(st).length, 4); eq(st.illness.level, 'rest');
  const b2 = J.removeInterruption(st, list[0]); assert(!st.mild); b2(st); eq(st.mild.days, 3);
  eq(JSON.parse(before).plan, st.plan, 'the plan is exactly as it was');
});
test('importers: splits carry their climb when the GPS has elevation', () => {
  const pts = [];
  for (let i = 0; i <= 25; i++) pts.push({ lat: 51.5 + i * 0.0008, lon: -0.03, ele: i <= 12 ? i * 2 : 24 - (i - 12) * 2, time: Date.UTC(2026, 11, 1, 8) + i * 25000 });
  const r = I.runFromPoints(pts);
  assert(r.splits.length >= 2 && r.splits[0].up != null, 'up and down per km');
  assert(r.splits[0].up > r.splits[0].down, 'first km climbs');
  assert(!('e' in r.samples[0]), 'stored samples stay small');
});

// ---------- run ----------
let pass = 0, fail = 0;
const failures = [];
for (const t of tests) {
  try { await t.fn(); pass++; console.log('✓ ' + t.name); }
  catch (e) { fail++; failures.push({ name: t.name, e }); console.log('✗ ' + t.name + '\n    ' + (e.message || e)); }
}
console.log(`\n${pass} passed, ${fail} failed, ${tests.length} total`);
process.exit(fail ? 1 : 0);
