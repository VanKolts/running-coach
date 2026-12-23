// Router and tab bar. Each view module exports render(root, params).

import { get, onChange } from './store.js';
import { h, icon, enter, closeAllSheets } from './ui.js';
import { applyTheme } from './theme.js';
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
import * as today from './views/today.js';
import * as plan from './views/plan.js';
import * as log from './views/log.js';
import * as progress from './views/progress.js';
import * as coach from './views/coach.js';
import * as settings from './views/settings.js';
import * as learn from './views/learn.js';

const TABS = [
  ['today', 'Today', 'today', today],
  ['plan', 'Plan', 'plan', plan],
  ['log', 'Log', 'log', log],
  ['progress', 'Progress', 'progress', progress],
  ['coach', 'Coach', 'coach', coach],
];
const EXTRA = { settings, learn };

const root = document.getElementById('view');
const tabs = document.getElementById('tabs');

function route() {
  const [name, ...rest] = (location.hash.slice(1) || 'today').split('/');
  return { name, params: rest };
}

let lastName = null;
export function render({ animate = false } = {}) {
  const { name, params } = route();
  const mod = TABS.find(t => t[0] === name)?.[3] || EXTRA[name] || today;
  tabs.replaceChildren(...TABS.map(([id, label, ic]) => h('a', { class: 'tab', href: '#' + id, 'aria-current': (id === name || (id === 'today' && !TABS.some(t => t[0] === name) && !EXTRA[name])) ? 'page' : null }, icon(ic), label)));
  const y = name === lastName ? window.scrollY : 0;
  root.replaceChildren();
  try {
    mod.render(root, params);
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'warnbox' }, 'Something went wrong drawing this page: ' + e.message));
  }
  if (animate) enter(root);
  window.scrollTo(0, y);
  lastName = name;
  watchTitle();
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

window.addEventListener('hashchange', () => { closeAllSheets(); render({ animate: true }); });
// Re-render the current view when data changes (sheets stay open: they refresh themselves).
let pending = false;
onChange(() => {
  if (pending) return;
  pending = true;
  queueMicrotask(() => { pending = false; render(); });
});

render({ animate: true });

// A finished week gets one small moment on the ring, nothing more.
document.addEventListener('week-complete', () => setTimeout(() => {
  const c = document.querySelector('.week-card'); if (!c) return;
  c.classList.remove('celebrate'); void c.offsetWidth; c.classList.add('celebrate');
}, 60));

// Offline: cache the app so it opens without signal (network first, so updates still arrive).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
