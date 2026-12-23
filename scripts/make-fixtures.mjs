// Writes the test fixtures into test/fixtures/. Deterministic: no randomness.
// Run: node scripts/make-fixtures.mjs
import { deflateRawSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures');
mkdirSync(OUT, { recursive: true });

// ---------- zip writer (method 8, deflate) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeZip(files) { // files: [{name, data: string|Buffer}]
  const parts = [], central = [];
  let offset = 0;
  const DOS_TIME = (12 << 11), DOS_DATE = ((2026 - 1980) << 9) | (12 << 5) | 20;
  for (const f of files) {
    const raw = Buffer.from(f.data), comp = deflateRawSync(raw), name = Buffer.from(f.name), crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16); eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, cd, eocd]);
}

// ---------- helpers ----------
const apple = ms => new Date(ms).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' +0000');
const iso = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
const U = s => Date.parse(s.replace(' ', 'T').replace(' +0000', 'Z'));
const M_PER_DEG = 111194.93; // matches the importer's haversine radius (6371 km)
const DEVICE = 'device="&lt;&lt;HKDevice: 0x1&gt;, name:Apple Watch, manufacturer:Apple Inc., model:Watch, hardware:Watch7,1, software:11.0&gt;"';

// A loop of the given length (m) starting at (lat0, lon0); position after s metres.
function loopPoint(s, length, lat0 = 51.5073, lon0 = -0.1657) {
  const R = length / (2 * Math.PI), th = s / R;
  const lat = lat0 + (R * (1 - Math.cos(th))) / M_PER_DEG;
  const lon = lon0 + (R * Math.sin(th)) / (M_PER_DEG * Math.cos((lat0 + R / M_PER_DEG) * Math.PI / 180));
  return { lat, lon };
}

// ---------- the 5K route (24:50-ish, km splits 5:00 5:03 4:50 5:09 4:48) ----------
const T0 = U('2026-12-17 16:01:02 +0000');
const SPLITS = [300, 303, 290, 309, 288], TOTAL_M = 5010, LOOP = 5010;
function distAt(t) { // metres covered after t seconds
  let d = 0, left = t;
  for (const sp of SPLITS) { if (left <= sp) return d + 1000 * left / sp; d += 1000; left -= sp; }
  return Math.min(TOTAL_M, d + (1000 / SPLITS[4]) * left);
}
const ROUTE_SECS = Math.ceil(SPLITS.reduce((a, b) => a + b, 0) + 10 * SPLITS[4] / 1000);
const eleAt = s => 30 + 10 * Math.sin(2 * Math.PI * s / LOOP); // climbs 10, falls 20, climbs 10: ~20 m gain
let gpx = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Apple Health Export" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">\n <metadata>\n  <time>2026-12-17T16:01:02Z</time>\n </metadata>\n <trk>\n  <name>Route 2026-12-17 4:01pm</name>\n  <trkseg>\n';
for (let t = 0; t <= ROUTE_SECS; t++) {
  const s = distAt(t), p = loopPoint(s, LOOP);
  gpx += `   <trkpt lon="${p.lon.toFixed(7)}" lat="${p.lat.toFixed(7)}">\n    <ele>${eleAt(s).toFixed(2)}</ele>\n    <time>${iso(T0 + t * 1000)}</time>\n    <extensions>\n     <speed>${(1000 / SPLITS[Math.min(4, Math.floor(s / 1000))]).toFixed(2)}</speed>\n     <course>${Math.round((90 - 360 * s / LOOP + 720) % 360)}</course>\n     <hAcc>3.2</hAcc>\n     <vAcc>2.1</vAcc>\n    </extensions>\n   </trkpt>\n`;
}
gpx += '  </trkseg>\n </trk>\n</gpx>\n';

// ---------- export.xml ----------
const L = [];
L.push('<?xml version="1.0" encoding="UTF-8"?>');
L.push('<!DOCTYPE HealthData [');
L.push('<!ELEMENT HealthData (ExportDate,Me,(Record|Correlation|Workout|ActivitySummary)*)>');
L.push('<!ATTLIST HealthData locale CDATA #REQUIRED>');
L.push(']>');
L.push('<HealthData locale="en_GB">');
L.push(' <ExportDate value="2026-12-20 10:00:00 +0000"/>');
L.push(' <Me HKCharacteristicTypeIdentifierDateOfBirth="2009-05-01" HKCharacteristicTypeIdentifierBiologicalSex="HKBiologicalSexNotSet" HKCharacteristicTypeIdentifierBloodType="HKBloodTypeNotSet"/>');

function workout({ type, start, durMin, durUnit = 'min', dist, distUnit, oldDist, hr, elev, indoor = 0, kcal, route }) {
  const s = U(start), e = s + Math.round(durMin * 60000), S = apple(s), E = apple(e);
  const w = [];
  w.push(` <Workout workoutActivityType="${type}" duration="${durMin}" durationUnit="${durUnit}" ${oldDist ? `totalDistance="${oldDist}" totalDistanceUnit="km" ` : ''}sourceName="Watch" sourceVersion="11.0" ${DEVICE} creationDate="${apple(e + 5000)}" startDate="${S}" endDate="${E}">`);
  w.push(`  <MetadataEntry key="HKIndoorWorkout" value="${indoor}"/>`);
  if (elev != null) w.push(`  <MetadataEntry key="HKElevationAscended" value="${elev} cm"/>`);
  w.push(`  <WorkoutEvent type="HKWorkoutEventTypeSegment" date="${S}" duration="${(durMin / 2).toFixed(4)}" durationUnit="min"/>`);
  if (kcal) w.push(`  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" startDate="${S}" endDate="${E}" sum="${kcal}" unit="kcal"/>`);
  if (dist != null) w.push(`  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="${S}" endDate="${E}" sum="${dist}" unit="${distUnit}"/>`);
  if (hr) w.push(`  <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" startDate="${S}" endDate="${E}" average="${hr[0]}" minimum="${hr[1]}" maximum="${hr[2]}" unit="count/min"/>`);
  if (route) {
    w.push(`  <WorkoutRoute sourceName="Watch" sourceVersion="11.0" creationDate="${apple(e + 5000)}" startDate="${S}" endDate="${E}">`);
    w.push('   <MetadataEntry key="HKMetadataKeySyncVersion" value="2"/>');
    w.push(`   <FileReference path="${route}"/>`);
    w.push('  </WorkoutRoute>');
  }
  w.push(' </Workout>');
  return w;
}
const RUN = 'HKWorkoutActivityTypeRunning';
// Old-format run (attributes on the Workout element, no distance statistics).
L.push(...workout({ type: RUN, start: '2026-12-10 07:30:00 +0000', durMin: 38.5, oldDist: 6.4, hr: [152, 110, 171], elev: 1500, kcal: 410 }));
// Miles run, with duration in minutes.
L.push(...workout({ type: RUN, start: '2026-12-13 09:00:00 +0000', durMin: 62.25, dist: 6.2, distUnit: 'mi', hr: [148, 105, 168], elev: 4000, kcal: 650 }));
// Cycling: must be ignored.
L.push(...workout({ type: 'HKWorkoutActivityTypeCycling', start: '2026-12-14 12:00:00 +0000', durMin: 45, dist: 15.2, distUnit: 'km', hr: [130, 100, 160], kcal: 400 }));
// The 5K with a route (modern format). Generic test values, not anyone's real run.
L.push(...workout({ type: RUN, start: '2026-12-17 16:01:02 +0000', durMin: 24.8333, dist: 5.01, distUnit: 'km', hr: [196, 150, 204], elev: 1800, kcal: 350, route: '/workout-routes/route_2026-12-17_4.01pm.gpx' }));

const rec = (type, unit, day, value, extra = {}) => {
  const start = extra.start || `${day} 00:00:00 +0000`, end = extra.end || `${day} 23:59:00 +0000`;
  return ` <Record type="${type}" sourceName="Watch" ${unit ? `unit="${unit}" ` : ''}creationDate="${day} 08:00:00 +0000" startDate="${start}" endDate="${end}" value="${value}"/>`;
};
const days = [];
for (let i = 0; i < 20; i++) days.push(new Date(Date.UTC(2026, 10, 28 + i)).toISOString().slice(0, 10)); // 11-28 .. 12-17
days.forEach((d, i) => {
  L.push(rec('HKQuantityTypeIdentifierRestingHeartRate', 'count/min', d, 61 + (i * 5) % 6));
  for (let k = 0; k < 3; k++) L.push(rec('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', 'ms', d, (50 + (i % 5) * 2 + k * 4).toFixed(1), { start: `${d} ${String(2 + k * 4).padStart(2, '0')}:00:00 +0000`, end: `${d} ${String(2 + k * 4).padStart(2, '0')}:01:00 +0000` }));
});
[['2026-12-05', '38.4'], ['2026-12-12', '38.9'], ['2026-12-16', '39.2']].forEach(([d, v]) => L.push(rec('HKQuantityTypeIdentifierVO2Max', 'mL/min·kg', d, v)));
[['2026-12-01', '72.4'], ['2026-12-09', '72.1'], ['2026-12-16', '71.8']].forEach(([d, v]) => L.push(rec('HKQuantityTypeIdentifierBodyMass', 'kg', d, v)));
// Sleep, waking on 12-15 (6.0 h), 12-16 (6.5 h) and 12-17 (7.5 h). InBed is longer and must be ignored.
const sl = (val, a, b) => ` <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" creationDate="${b}" startDate="${a}" endDate="${b}" value="${val}"/>`;
const CORE = 'HKCategoryValueSleepAnalysisAsleepCore', DEEP = 'HKCategoryValueSleepAnalysisAsleepDeep', INBED = 'HKCategoryValueSleepAnalysisInBed';
L.push(sl(INBED, '2026-12-14 22:45:00 +0000', '2026-12-15 07:00:00 +0000'), sl(CORE, '2026-12-14 23:00:00 +0000', '2026-12-15 03:30:00 +0000'), sl(DEEP, '2026-12-15 03:30:00 +0000', '2026-12-15 05:00:00 +0000'));
L.push(sl(INBED, '2026-12-15 22:45:00 +0000', '2026-12-16 07:30:00 +0000'), sl(CORE, '2026-12-15 23:00:00 +0000', '2026-12-16 03:30:00 +0000'), sl(DEEP, '2026-12-16 03:30:00 +0000', '2026-12-16 05:00:00 +0000'), sl(CORE, '2026-12-16 05:00:00 +0000', '2026-12-16 05:30:00 +0000'), sl(INBED, '2026-12-16 05:30:00 +0000', '2026-12-16 07:30:00 +0000'));
L.push(sl(INBED, '2026-12-16 22:45:00 +0000', '2026-12-17 07:00:00 +0000'), sl(CORE, '2026-12-16 23:00:00 +0000', '2026-12-17 03:30:00 +0000'), sl(DEEP, '2026-12-17 03:30:00 +0000', '2026-12-17 05:00:00 +0000'), sl(CORE, '2026-12-17 05:00:00 +0000', '2026-12-17 06:30:00 +0000'));

// Heart rate outside any workout.
for (const t of ['2026-12-17 09:00:00 +0000', '2026-12-17 09:05:00 +0000', '2026-12-17 20:30:00 +0000', '2026-12-13 20:00:00 +0000']) {
  L.push(` <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" creationDate="${t}" startDate="${t}" endDate="${t}" value="${70 + (U(t) / 60000 % 11 | 0)}"/>`);
}
// Heart rate every 5 s during the 5K.
const WORK_S = T0, WORK_E = T0 + Math.round(24.8333 * 60000);
let n = 0;
for (let ms = WORK_S; ms <= WORK_E; ms += 5000, n++) {
  const t = (ms - WORK_S) / 1000, hr = Math.round(140 + 38 * (t / 1490) + 3 * Math.sin(t / 37));
  const head = ` <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" sourceVersion="11.0" ${DEVICE} unit="count/min" creationDate="${apple(ms + 2000)}" startDate="${apple(ms)}" endDate="${apple(ms)}" value="${hr}"`;
  if (n % 4 === 0) { L.push(head + '>', '  <MetadataEntry key="HKMetadataKeyHeartRateMotionContext" value="2"/>', ' </Record>'); }
  else L.push(head + '/>');
}
L.push('</HealthData>');

const xml = L.join('\n') + '\n';
const zip = makeZip([
  { name: 'apple_health_export/export.xml', data: xml },
  { name: 'apple_health_export/workout-routes/route_2026-12-17_4.01pm.gpx', data: gpx },
]);
writeFileSync(join(OUT, 'export.zip'), zip);
writeFileSync(join(OUT, 'export.xml'), xml);

// ---------- Strava/Garmin-style GPX with heart rate: 10 km in 60 min ----------
{
  const LEN = 10000, T = Date.parse('2026-12-12T09:00:00Z');
  let g = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx creator="Garmin Connect" version="1.1" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n <metadata><time>2026-12-12T09:00:00Z</time></metadata>\n <trk>\n  <name>Saturday run</name>\n  <type>running</type>\n  <trkseg>\n';
  for (let t = 0; t <= 3600; t += 5) {
    const s = LEN * t / 3600 + 20 * Math.sin(2 * Math.PI * t / 600), p = loopPoint(s, LEN, 51.5313, -0.1570);
    const hr = Math.round(140 + 25 * t / 3600 + 2 * Math.sin(t / 50));
    g += `   <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">\n    <ele>${(25 + 5 * Math.sin(2 * Math.PI * s / LEN)).toFixed(1)}</ele>\n    <time>${iso(T + t * 1000)}</time>\n    <extensions>\n     <gpxtpx:TrackPointExtension>\n      <gpxtpx:hr>${hr}</gpxtpx:hr>\n     </gpxtpx:TrackPointExtension>\n    </extensions>\n   </trkpt>\n`;
  }
  g += '  </trkseg>\n </trk>\n</gpx>\n';
  writeFileSync(join(OUT, 'run-with-hr.gpx'), g);
}

// ---------- A planned route: no times, must be rejected ----------
{
  let g = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Route planner" xmlns="http://www.topografix.com/GPX/1/1">\n <trk><name>Planned 5K</name><trkseg>\n';
  for (let s = 0; s <= 5000; s += 50) { const p = loopPoint(s, 5000); g += `  <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>30</ele></trkpt>\n`; }
  g += ' </trkseg></trk>\n</gpx>\n';
  writeFileSync(join(OUT, 'route-no-times.gpx'), g);
}
console.log(`Fixtures written to ${OUT}: export.zip (${zip.length} bytes), export.xml, run-with-hr.gpx, route-no-times.gpx`);
