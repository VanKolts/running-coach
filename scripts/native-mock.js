// Development only: a stand-in for the iPhone app's bridge (see native-harness.html).
// Every call is recorded in window.__calls. The Health data is made up.
(function () {
  const calls = (window.__calls = []);
  const day = 864e5;
  const now = Date.now();
  // Three made-up runs over the last week, one with a route.
  const fake = [6, 3, 1].map((ago, i) => {
    const start = now - ago * day - 3 * 3600e3;
    const duration = 1800 + i * 600, distance = 5000 + i * 1500;
    const w = { uuid: 'FAKE-' + i, start, end: start + duration * 1000, duration, distance, avgHR: 148 + i, maxHR: 170 + i, kcal: 300 + i * 80, elevGain: 20, indoor: false,
      hr: Array.from({ length: 60 }, (_, k) => [start + k * duration * 1000 / 60, 130 + (k % 20)]), form: { cadence: 168, strideLength: 1.05 } };
    if (i === 2) w.route = Array.from({ length: 200 }, (_, k) => [51.5 + k * 0.0002, -0.03 + Math.sin(k / 20) * 0.001, 10, start + k * duration * 1000 / 200]);
    return w;
  });
  const replies = {
    'health.authorize': () => true,
    'health.workouts': d => {
      const list = fake.filter(w => d.since == null || w.start >= d.since);
      const page = list.slice(0, d.limit || 25);
      return { workouts: page, total: list.length, more: list.length > page.length, next: page.length ? page[page.length - 1].start + 1 : null };
    },
    'health.metrics': () => ({ metrics: [{ date: new Date(now - day).toISOString().slice(0, 10), kind: 'rhr', value: 52 }, { date: new Date(now).toISOString().slice(0, 10), kind: 'hrv', value: 61 }] }),
    'watch.schedule': d => ({ scheduled: d.workouts.length }),
    'watch.clear': () => true,
    'state.save': d => { window.__saved = d; return true; },
    'snapshot': d => { window.__snapshot = d; return true; },
    'share.file': () => true,
    'haptic': () => true,
  };
  window.webkit = { messageHandlers: { rc: { postMessage(msg) {
    calls.push(msg);
    const f = replies[msg.cmd];
    return new Promise((ok, bad) => setTimeout(() => f ? ok(f(msg.data || {})) : bad(new Error('Unknown command')), 30));
  } } } };
})();
