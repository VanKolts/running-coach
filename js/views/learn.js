import { h, row, section, list, md, icon, tile, sheet } from '../ui.js';
import { LEARN as ALL } from '../learn.js';
import { isOn } from '../features.js';
import { get } from '../store.js';
import { WHY } from './extras.js';
import { ankiText } from '../deck.js';
import { native, shareFile } from '../native.js';
import { allSessions, weekOf } from '../plan.js';
import { paceSheet } from './tools.js';
import { warmupSheet } from './warmup.js';
import { ymd, daysBetween, parseYmd } from '../util.js';

// Articles opened, kept on this phone only (a reading mark, not training data).
const READ_KEY = 'run-coach-read';
export function readIds() { try { return new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]')); } catch { return new Set(); } }
function markRead(id) { const r = readIds(); if (r.has(id)) return; r.add(id); try { localStorage.setItem(READ_KEY, JSON.stringify([...r])); } catch { /* full or private mode */ } }

const shown = () => ALL.filter(x => !x.feature || isOn(x.feature));

export function render(root, params) {
  const LEARN = shown();
  const id = params[0];
  const a = id && LEARN.find(x => x.id === id);
  if (a) {
    markRead(a.id);
    root.append(h('div', { class: 'nav' }, h('div', {}, h('a', { class: 'btn plain back-link', href: '#coach/learn' }, '‹ Learn'), h('h1', { class: 'h1-sm' }, a.title))),
      h('article', { class: 'card article' }, md(a.body),
        a.appHint ? h('p', { class: 'infobox' }, a.appHint) : null,
        a.sources?.length ? h('div', { class: 'sources' }, h('h3', {}, 'Sources'), h('ul', {}, ...a.sources.map(s => h('li', {}, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title || s.url) : (s.title || s))))) : null));
    const more = LEARN.filter(x => x.group === a.group && x.id !== a.id);
    if (more.length) root.append(section('More in ' + a.group, list(...more.map(x => row({ title: x.title, meta: x.summary, chevron: true, onclick: () => { location.hash = '#learn/' + x.id; } })))));
    return;
  }
  // The Handbook's list lives in Coach → Learn.
  // Only the hash changes (location.replace would resolve against <base> and leave the app).
  history.replaceState(null, '', location.pathname + location.search + '#coach/learn');
  queueMicrotask(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
}

const GROUP_ICON = { 'Start here': ['star', 'orange'], Training: ['run', 'blue'], 'Heart rate and data': ['heart', 'red'], Racing: ['trophy', 'orange'],
  'Body and recovery': ['moon', 'indigo'], 'Strength and form': ['dumbbell', 'green'], 'Kit and conditions': ['shoe', 'teal'], 'Myths and physics': ['bolt', 'gray'] };
let openGroup = null; // the topic shown in full, or null for the overview
let query = '';

/** Three articles that fit this week: the plan's phase, a long run coming, the season, a niggle. */
export function forYou(st = get(), today = ymd(), LEARN = shown()) {
  const has = id => LEARN.some(x => x.id === id);
  const out = [];
  const add = (id, why) => { if (has(id) && !out.some(x => x.id === id) && out.length < 3) out.push({ ...LEARN.find(x => x.id === id), why }); };
  if (st.niggles?.some(n => !n.resolved)) add('soreness-vs-pain', 'You have a niggle open');
  const sessions = allSessions(st.plan);
  const long = sessions.find(x => /^long/.test(x.type || '') && !x.done && x.date >= today && daysBetween(today, x.date) <= 4);
  if (long) add('long-run-10-rule', `${long.title}, ${daysBetween(today, long.date) === 0 ? 'today' : daysBetween(today, long.date) === 1 ? 'tomorrow' : 'on ' + ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parseYmd(long.date).getDay()]}`);
  const wk = st.plan && weekOf(st.plan, today);
  const PHASE = { base: ['easy-hard-split', 'Base weeks: mostly easy'], build: ['session-types-hard', 'Build weeks: the harder sessions'], specific: ['half-marathon-race', 'Race-specific weeks'], taper: ['taper', 'Taper weeks before the race'] };
  if (wk && PHASE[wk.phase]) add(...PHASE[wk.phase]);
  else if (!st.plan) add('how-plan-works', 'Before you make a plan');
  const mo = +today.slice(5, 7);
  if (mo >= 11 || mo <= 2) { add('breathing-cold-air', 'Cold mornings this time of year'); add('dark-evenings', 'Dark by 4 pm'); }
  else if (mo >= 6 && mo <= 8) add('weather', 'Warm days: heat and pace');
  const sleep = st.metrics.filter(m => m.kind === 'sleep' && daysBetween(m.date, today) < 7);
  if (sleep.length >= 3 && sleep.reduce((a, m) => a + m.value, 0) / sleep.length < 7.5) add('sleep', 'Your sleep is under 7.5 h this week');
  for (const id of ['hr-zones', 'easy-hard-split', 'fuelling', 'strength-for-runners']) add(id, 'A good one to know');
  return out;
}

/** Coach → Learn: search, three articles for now, topics with read progress, and the extras. */
export function learnPart(root) {
  const LEARN = shown();
  const read = readIds();
  const open = id => { location.hash = '#learn/' + id; };
  const results = h('div', { class: 'learn-results' });
  const body = h('div', {});
  const search = h('input', { type: 'search', class: 'learn-search', placeholder: `Search ${LEARN.length} articles`, 'aria-label': 'Search the Handbook', value: query, autocomplete: 'off', enterkeyhint: 'search',
    oninput: () => { query = search.value; draw(); } });
  const draw = () => {
    const q = query.trim().toLowerCase();
    results.replaceChildren();
    body.hidden = !!q;
    if (!q) return;
    const words = q.split(/\s+/);
    const hits = LEARN.map(x => {
      const t = x.title.toLowerCase(), sm = (x.summary || '').toLowerCase(), b = (x.body || '').toLowerCase();
      if (!words.every(w => t.includes(w) || sm.includes(w) || b.includes(w))) return null;
      return { x, score: words.reduce((a, w) => a + (t.includes(w) ? 3 : sm.includes(w) ? 2 : 1), 0) };
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    results.append(hits.length ? list(...hits.map(({ x }) => row({ title: x.title, meta: x.group + ' · ' + x.summary, onclick: () => open(x.id) })))
      : h('p', { class: 'empty-note' }, `Nothing about “${query.trim()}”. Try a shorter word, or ask the coach.`));
  };
  root.append(h('div', { class: 'search-wrap' }, icon('search'), search), results, body);

  if (openGroup && LEARN.some(x => x.group === openGroup)) {
    const xs = LEARN.filter(x => x.group === openGroup);
    body.append(h('button', { class: 'link-btn back-topics', type: 'button', onclick: () => { openGroup = null; rerender(root); } }, '‹ All topics'),
      section(openGroup, list(...xs.map(x => row({ title: x.title, meta: x.summary, right: read.has(x.id) ? h('span', { class: 'read-tick', 'aria-label': 'Read' }, icon('check')) : null, onclick: () => open(x.id) })))));
    draw();
    return;
  }

  const picks = forYou(get(), ymd(), LEARN);
  body.append(h('div', { class: 'section' }, h('h2', {}, 'For you now'),
    h('div', { class: 'shelf', role: 'list' }, ...picks.map(x => h('button', { class: 'shelf-card', type: 'button', role: 'listitem', onclick: () => open(x.id) },
      h('span', { class: 'sc-why' }, x.why), h('b', {}, x.title), h('span', { class: 'sc-sum' }, x.summary), read.has(x.id) ? h('span', { class: 'sc-read' }, icon('check'), 'Read') : null)))));

  const groups = [...new Set(LEARN.map(x => x.group))];
  body.append(h('div', { class: 'section' }, h('h2', {}, 'Topics'),
    h('div', { class: 'topic-grid' }, ...groups.map(g => {
      const xs = LEARN.filter(x => x.group === g), n = xs.filter(x => read.has(x.id)).length;
      const [ic, tone] = GROUP_ICON[g] || ['book', 'blue'];
      return h('button', { class: 'topic', type: 'button', onclick: () => { openGroup = g; rerender(root); } },
        tile(ic, tone), h('b', {}, g), h('span', { class: 'tp-n' }, n ? `${n} of ${xs.length} read` : `${xs.length} article${xs.length === 1 ? '' : 's'}`),
        h('span', { class: 'tp-bar', 'aria-hidden': 'true' }, h('i', { style: { width: Math.round(n / xs.length * 100) + '%' } })));
    }))));

  const extras = [
    isOn('warmup') ? row({ left: tile('play', 'orange'), title: 'Warm-up drills', meta: 'Spoken, timed drills and strides for before a hard session', onclick: warmupSheet }) : null,
    isOn('calc') ? row({ left: tile('timer', 'blue'), title: 'Pace calculator', meta: 'Time ↔ pace, even splits, your race times now', onclick: paceSheet }) : null,
    isOn('askwhy') ? row({ left: tile('info', 'indigo'), title: 'Where the numbers come from', meta: 'Effort points, readiness, VDOT, efficiency, drift, race model, guardrails', onclick: () => sheet('Where the numbers come from', () => list(...Object.values(WHY).map(([t, d]) => h('div', { class: 'row stack' }, h('div', { class: 'title' }, t), h('div', { class: 'meta' }, d))))) }) : null,
    isOn('anki') ? row({ left: tile('book', 'teal'), title: 'Running Anki deck', meta: '40 cards on training science, as a file Anki imports', onclick: () => { const t = ankiText(), name = 'run-coach-deck.txt'; if (native) { shareFile(name, 'text/plain', t).catch(() => {}); return; } const a = h('a', { href: URL.createObjectURL(new Blob([t], { type: 'text/plain' })), download: name }); document.body.append(a); a.click(); a.remove(); } }) : null,
  ].filter(Boolean);
  if (extras.length) body.append(section('More', list(...extras)));
  draw();
}

// Redraws only the Learn part (opening a topic doesn't change the stored state).
function rerender(root) {
  const keep = [...root.children].slice(0, 2); // the nav and the Ask/Learn switch
  root.replaceChildren(...keep);
  learnPart(root);
  window.scrollTo({ top: 0 });
}

/** The Handbook, by group (kept for anything that lists it in full). */
export function handbookList(root) {
  const LEARN = shown();
  const groups = [...new Set(LEARN.map(x => x.group))];
  for (const g of groups) root.append(section(g, list(...LEARN.filter(x => x.group === g).map(x => row({ title: x.title, meta: x.summary, chevron: true, onclick: () => { location.hash = '#learn/' + x.id; } })))));
}
