// Router and tab bar. Each view module exports render(root, params).

import { get, update, onChange, onEachChange, refollow } from './store.js';
import { h, icon, enter, closeAllSheets, burst } from './ui.js';
import { applyTheme } from './theme.js';
import { native, call, syncWatch, sendSnapshot, syncEfforts } from './native.js';
import { syncReminders } from './reminders.js';
import { syncHealth, maybePB } from './views/common.js';
import { installErrorLog } from './labcore.js';
import { refreshFitness } from './fitness.js';
import { ymd } from './util.js';
import { followPlan, unease } from './comeback.js';
import { isOn } from './features.js';
import { pageTransition, revealBelowFold, confetti } from './motion.js';
installErrorLog();
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
// Stretchy titles: pulling past the top stretches the big title a little, and it springs
// back as the page settles, like iOS rubber-banding.
let stretchRaf = 0;
addEventListener('scroll', () => {
  if (stretchRaf) return;
  stretchRaf = requestAnimationFrame(() => {
    stretchRaf = 0;
    const pull = Math.max(0, -scrollY);
    for (const t of document.querySelectorAll('.nav h1')) t.style.transform = pull && !matchMedia('(prefers-reduced-motion: reduce)').matches ? `scale(${(1 + Math.min(pull, 140) / 700).toFixed(3)})` : '';
  });
}, { passive: true });
import * as today from './views/today.js';
import * as plan from './views/plan.js';
import * as progress from './views/progress.js';
import * as coach from './views/coach.js';
import * as settings from './views/settings.js';
import * as learn from './views/learn.js';

const TABS = [
  ['today', 'Today', 'today', today],
  ['plan', 'Plan', 'plan', plan],
  ['progress', 'Progress', 'progress', progress],
  ['coach', 'Coach', 'coach', coach],
];
// Pages reached from a screen rather than the tab bar.
const EXTRA = { settings, learn };
// Pages that belong to a tab without being one (the Handbook is part of Coach).
const TAB_OF = { learn: 'coach' };
// Old tab addresses (bookmarks, links in notes) go to their new home.
const MOVED = { log: 'progress/runs' };

const root = document.getElementById('view');
const tabs = document.getElementById('tabs');

function route() {
  let [name, ...rest] = (location.hash.slice(1) || 'today').split('/');
  if (MOVED[name]) { history.replaceState(null, '', '#' + [MOVED[name], ...rest].join('/')); return route(); }
  return { name, params: rest };
}

let lastName = null, lastTab = null, lastNews = null;
export function render({ animate = false } = {}) {
  const { name, params } = route();
  const mod = TABS.find(t => t[0] === name)?.[3] || EXTRA[name] || today;
  const tabName = TAB_OF[name] || name;
  const news = get().profile ? today.journeyNews(get()).any : false;
  tabs.replaceChildren(...TABS.map(([id, label, ic]) => h('a', { class: 'tab' + (id === 'progress' && news ? ' has-dot' : ''), href: '#' + id, 'aria-current': (id === tabName || (id === 'today' && !TABS.some(t => t[0] === tabName) && name !== 'settings')) ? 'page' : null }, icon(ic), label)));
  // The tab that just became current gives a little hop.
  if (tabName !== lastTab) { requestAnimationFrame(() => tabs.querySelector('[aria-current=page]')?.classList.add('just')); lastTab = tabName; }
  const moved = name !== lastName;
  const y = name === lastName ? window.scrollY : 0;
  root.replaceChildren();
  root.dataset.route = name; // lets the styles tell Settings (small iOS group labels) from the tabs
  try {
    mod.render(root, params);
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'warnbox' }, 'Something went wrong drawing this page: ' + e.message));
  }
  youButton(name);
  if (animate) enter(root);
  window.scrollTo(0, y);
  if (native && news !== lastNews) { lastNews = news; call('ui.badge', { tab: 'progress', on: news }).catch(() => {}); }
  if (native && name !== lastName) call('ui.tab', { tab: TABS.some(t => t[0] === tabName) ? tabName : (EXTRA[name] ? null : 'today') }).catch(() => {});
  lastName = name; lastParams = params;
  watchTitle();
  if (moved || animate) revealBelowFold(root);
}

// The same You button at the top right of every tab: settings, data and your things.
function youButton(name) {
  if (name === 'settings') return;
  const nav = root.querySelector('.nav');
  if (!nav || nav.querySelector('.you-btn')) return;
  let acts = nav.querySelector('.nav-actions');
  if (!acts) { acts = h('div', { class: 'nav-actions' }); nav.append(acts); }
  acts.append(h('a', { class: 'icon-btn you-btn', href: '#settings', 'aria-label': 'You: settings and your data' }, icon('user')));
}

// iOS-style collapsing title: a small bar fades in once the large title scrolls off.
const topbar = h('div', { class: 'topbar', 'aria-hidden': 'true' }, h('span'));
document.body.append(topbar);
let titleObs = null;
function watchTitle() {
  titleObs?.disconnect();
  topbar.classList.remove('show');
  const h1 = root.querySelector('.nav h1');
  if (!h1) return;
  topbar.firstChild.textContent = h1.textContent;
  titleObs = new IntersectionObserver(([e]) => topbar.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-8px 0px 0px 0px' });
  titleObs.observe(h1);
}

// How a move between pages should look: tabs slide in tab order, You grows out of its
// button, a page inside a tab pushes in from the right and pops back out.
let lastParams = [];
const tabIndex = n => TABS.findIndex(t => t[0] === (TAB_OF[n] || n));
function moveKind(from, fromParams, to, toParams) {
  if (from === to) return toParams.length > fromParams.length && to === 'learn' ? 'push' : toParams.length < fromParams.length && to === 'learn' ? 'pop' : null;
  if (to === 'settings') return 'you-open';
  if (from === 'settings') return 'you-close';
  if (to === 'learn' && TAB_OF[to] === from) return 'push';
  if (from === 'learn' && TAB_OF[from] === to) return 'pop';
  const a = tabIndex(from), b = tabIndex(to);
  if (a < 0 || b < 0 || a === b) return 'fade';
  return b > a ? 'tab-fwd' : 'tab-back';
}
// Where the You button sits, so the page can grow out of it.
document.addEventListener('click', e => {
  const you = e.target.closest?.('.you-btn');
  if (!you) return;
  const r = you.getBoundingClientRect();
  document.documentElement.style.setProperty('--vx', Math.round(r.left + r.width / 2) + 'px');
  document.documentElement.style.setProperty('--vy', Math.round(r.top + r.height / 2) + 'px');
}, true);
window.addEventListener('hashchange', () => {
  const from = lastName, fromParams = lastParams, { name, params } = route();
  const sheetOpen = document.querySelector('.overlay');
  closeAllSheets();
  const kind = sheetOpen ? null : moveKind(from, fromParams, name, params);
  if (!kind) { render({ animate: from !== name }); return; }
  if (!pageTransition(kind, () => render())) render({ animate: true });
});
// Re-render the current view when data changes (sheets stay open: they refresh themselves).
let pending = false;
onChange(() => {
  if (pending) return;
  pending = true;
  queueMicrotask(() => { pending = false; render(); });
});

// Fitness follows the whole log; once a day it is worked out again (older runs fade).
if (get().profile && (!get().profile.vdotAuto || get().profile.vdotDate !== ymd())) update(x => { refreshFitness(x); });

// The plan follows injuries, illness, gaps and tired weeks: after every change, when the
// app opens, and when it comes back on a new day.
onEachChange(st => (isOn('comeback', st) ? followPlan(st, ymd()) : unease(st.plan, ymd())));
refollow();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refollow(); });

render({ animate: true });

// iPhone app: read new runs when the app opens or comes back to the front, keep the
// coming week on the Watch, and give the widget and Watch app a fresh summary.
if (native) {
  const effortSent = (id, n) => update(x => { const r = x.runs.find(q => q.id === id); if (r) r.rpeSent = n; });
  onChange(st => { syncWatch(st); sendSnapshot(st); syncEfforts(get, effortSent); syncReminders(st); });
  syncWatch(get()); sendSnapshot(get()); syncReminders(get());
  const stale = () => { const t = get().sync?.health; return !t || Date.now() - Date.parse(t) > 60 * 1000; };
  if (get().sync?.health && stale()) syncHealth({ quiet: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (get().sync?.health && stale()) syncHealth({ quiet: true }); sendSnapshot(get()); } });
  // Pull to refresh (the iPhone app calls this).
  window.rcSync = () => syncHealth({ quiet: false });
  // The app calls this when the Watch saves a run while Run Coach is closed.
  window.rcBgSync = () => syncHealth({ quiet: true, background: true });
  // Tapping a "how did it go?" notification opens that run's review.
  window.rcReview = id => { if (typeof id !== 'string' || !get().runs.some(r => r.id === id)) return false; import('./views/postrun.js').then(m => m.reviewSheet(id)); return true; };
  // A PB that came in while the app was closed gets its moment now.
  const pb = get().ui?.pendingPB;
  if (pb) { update(x => { delete x.ui.pendingPB; }); setTimeout(() => maybePB(pb.m, pb.date), 600); }
}

// A finished week gets one small moment on the ring, nothing more.
document.addEventListener('week-complete', () => setTimeout(() => {
  const c = document.querySelector('.week-card'); if (!c) return;
  c.classList.remove('celebrate'); void c.offsetWidth; c.classList.add('celebrate');
  burst(c.querySelector('.wk2-bar') || c.querySelector('.ring-wrap') || c, { n: 18, spread: 80, size: 7 });
  confetti({ n: 50, ms: 2000 });
}, 60));

// Offline: cache the app so it opens without signal (network first, so updates still arrive).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
