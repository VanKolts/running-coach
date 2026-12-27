// Development only: a stand-in for the iPhone app's bridge (see native-harness.html).
// Every call is recorded in window.__calls. The Health data is made up.
(function () {
  const calls = (window.__calls = []);
  const day = 864e5;
  const now = Date.now();
  // ?fresh: start as a new install (ignore the browser's saved data).
  if (/fresh/.test(location.search)) { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'runcoach.v1' ? null : g.call(this, k); }; }
  // Made-up runs over the last weeks, one with a route, one a hard 5K.
  const fake = [20, 16, 13, 9, 6, 3, 1].map((ago, i) => {
    const start = now - ago * day - 3 * 3600e3;
    const duration = 1800 + i * 600, distance = 5000 + i * 1500;
    const w = { uuid: 'FAKE-' + i, start, end: start + duration * 1000, duration, distance, avgHR: 148 + i, maxHR: 170 + i, kcal: 300 + i * 80, elevGain: 20, indoor: false,
      hr: Array.from({ length: 60 }, (_, k) => [start + k * duration * 1000 / 60, 130 + (k % 20)]), form: { cadence: 168, strideLength: 1.05 } };
    if (i === 4) Object.assign(w, { distance: 5000, duration: 1490, end: start + 1490e3, avgHR: 183, maxHR: 195 });
    if (i === 6) w.route = Array.from({ length: 200 }, (_, k) => [51.5 + k * 0.0002, -0.03 + Math.sin(k / 20) * 0.001, 10, start + k * duration * 1000 / 200]);
    return w;
  });
  const replies = {
    'health.authorize': () => true,
    'health.workouts': d => {
      const list = fake.filter(w => d.since == null || w.start >= d.since);
      const page = list.slice(0, d.limit || 25);
      return { workouts: page, total: list.length, more: list.length > page.length, next: page.length ? page[page.length - 1].start + 1 : null };
    },
    'health.metrics': () => ({ metrics: [
      ...[0, 1, 2, 3, 4, 5, 6].map(d => ({ date: new Date(now - d * day).toISOString().slice(0, 10), kind: 'rhr', value: 50 + (d % 3) })),
      { date: new Date(now).toISOString().slice(0, 10), kind: 'hrv', value: 61 },
      { date: new Date(now).toISOString().slice(0, 10), kind: 'sleep', value: 5.6 },
      { date: new Date(now - 2 * day).toISOString().slice(0, 10), kind: 'weight', value: 68.4 }] }),
    'health.profile': () => ({ birthDate: '2008-03-01', sex: 'male', heightCm: 178 }),
    'health.zones': () => ({ at: [137, 151, 166, 180], runs: fake.map(w => ({ uuid: w.uuid, at: [137, 151, 166, 180], sec: [300, w.duration - 600, 200, 80, 20] })) }),
    'notify.runs': () => true,
    'watch.schedule': d => ({ scheduled: d.workouts.length }),
    'watch.clear': () => true,
    'state.save': d => { window.__saved = d; return true; },
    'snapshot': d => { window.__snapshot = d; return true; },
    'share.file': () => true,
    'haptic': () => true,
    'notify.authorize': () => true,
    'notify.status': () => 'ask',
    'print': () => { window.print(); return true; },
    'activity.update': () => true, 'activity.end': () => true, 'notify.at': () => true, 'notify.cancel': () => true, 'screen.awake': () => true,
  };
  window.webkit = { messageHandlers: { rc: { postMessage(msg) {
    calls.push(msg);
    const f = replies[msg.cmd];
    return new Promise((ok, bad) => setTimeout(() => f ? ok(f(msg.data || {})) : bad(new Error('Unknown command')), 30));
  } } } };
})();
