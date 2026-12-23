// Router and tab bar. Each view module exports render(root, params).

import { get, onChange } from './store.js';
import { h, icon, enter, closeAllSheets } from './ui.js';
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
if (!get().profile && !location.hash) today.maybeOnboard?.();
