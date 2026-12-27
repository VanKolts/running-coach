// Offline support. Network first (revalidating past the browser's HTTP cache),
// so a new version shows up as soon as you're online; the cache is only the
// fallback when there's no signal. Same-origin GET requests only: the Gemini
// coach and anything else cross-origin are never cached.
const CACHE = 'run-coach-v54';
const SHELL = ['./', './index.html', './css/app.css', './manifest.webmanifest', './icons/icon.svg', './icons/icon-180.png',
  './js/app.js', './js/ai.js', './js/analysis.js', './js/importers.js', './js/learn.js', './js/plan.js', './js/judge.js', './js/rulebook.js',
  './js/science.js', './js/store.js', './js/ui.js', './js/pain.js', './js/comeback.js', './js/views/comeback.js', './js/views/pain.js', './js/ideas.js', './js/views/ideas.js',
  './js/motion.js', './js/util.js', './js/theme.js', './js/native.js', './js/reminders.js', './js/views/reminders.js', './js/fromhealth.js',
  './js/customplan.js', './js/timetrials.js', './js/effort.js', './js/export.js', './js/weather.js', './js/routes.js', './js/fitness.js', './js/exercises.js', './js/views/effort.js', './js/views/workout.js', './js/boot.js', './js/features.js', './js/guards.js', './js/views/safety.js', './js/views/review.js', './js/views/charts.js', './js/insights.js', './js/deck.js', './js/views/runextras.js', './js/views/race.js', './js/views/lab.js', './js/views/extras.js', './js/labcore.js', './js/views/lighter.js', './js/views/postrun.js',
  './js/views/coach.js', './js/views/common.js', './js/views/learn.js', './js/views/log.js', './js/views/onboarding.js',
  './js/views/plan.js', './js/views/progress.js', './js/views/settings.js', './js/views/today.js', './js/views/widgets.js', './js/views/tools.js', './js/views/warmup.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.includes('/private/')) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
      return res;
    } catch {
      return (await caches.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error());
    }
  })());
});
