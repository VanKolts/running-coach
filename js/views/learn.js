import { h, row, section, list, md, enter } from '../ui.js';
import { LEARN as ALL } from '../learn.js';
import { isOn } from '../features.js';

const shown = () => ALL.filter(x => !x.feature || isOn(x.feature));

export function render(root, params) {
  const LEARN = shown();
  const id = params[0];
  const a = id && LEARN.find(x => x.id === id);
  if (a) {
    root.append(h('div', { class: 'nav' }, h('div', {}, h('a', { class: 'btn plain', href: '#coach/learn', style: { padding: '0', minHeight: 'auto' } }, '‹ Learn'), h('h1', { class: 'h1-sm' }, a.title))),
      h('article', { class: 'card article' }, md(a.body),
        a.appHint ? h('p', { class: 'infobox' }, a.appHint) : null,
        a.sources?.length ? h('div', { class: 'sources' }, h('h3', {}, 'Sources'), h('ul', {}, ...a.sources.map(s => h('li', {}, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title || s.url) : (s.title || s))))) : null));
    const more = LEARN.filter(x => x.group === a.group && x.id !== a.id);
    if (more.length) root.append(section('More in ' + a.group, list(...more.map(x => row({ title: x.title, meta: x.summary, onclick: () => { location.hash = '#learn/' + x.id; } })))));
    return;
  }
  // The Handbook's list lives in Coach → Learn.
  // Only the hash changes (location.replace would resolve against <base> and leave the app).
  history.replaceState(null, '', location.pathname + location.search + '#coach/learn');
  queueMicrotask(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
}

/** The Handbook, by group (Coach → Learn). */
export function handbookList(root) {
  const LEARN = shown();
  const groups = [...new Set(LEARN.map(x => x.group))];
  for (const g of groups) root.append(section(g, list(...LEARN.filter(x => x.group === g).map(x => row({ title: x.title, meta: x.summary, onclick: () => { location.hash = '#learn/' + x.id; } })))));
}
