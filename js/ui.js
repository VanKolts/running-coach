// DOM helpers, sheets, toasts, icons and small SVG charts. All text goes in
// through textContent (h() children) or esc(), never raw HTML from data.

import { esc } from './util.js';
import { haptic, native, call } from './native.js';

export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// h('div', {class: 'x', onclick}, child, 'text', [more]) -> Element
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v; // only ever called with trusted, app-written markup
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

// Inline SVG icons (simple strokes). Trusted markup.
const P = {
  share: '<path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M7 11H5.5v9h13v-9H17"/>',
  today: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
  plan: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4M7.5 13h2M11 13h2M14.5 13h2M7.5 16.5h2M11 16.5h2"/>',
  log: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1.1"/><circle cx="4" cy="12" r="1.1"/><circle cx="4" cy="18" r="1.1"/>',
  progress: '<path d="M3.5 20.5h17"/><path d="M5 16l4.5-5 3.5 3 6-7.5"/><path d="M15 6.5h4v4"/>',
  coach: '<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 17.5h-9l-4.5 3.5v-3.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M7 10h10M7 13.5h6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chev: '<path d="M2 2l6 6-6 6"/>',
  import: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 16v3.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V16"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/>',
  send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10z"/>',
  dot: '<circle cx="12" cy="12" r="4" fill="currentColor"/>',
  ring: '<circle cx="12" cy="12" r="5"/>',
  minus: '<path d="M7 12h10"/>',
  sync: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9"/><path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
  flame: '<path d="M12 21.5a6.5 6.5 0 0 0 6.5-6.5c0-4-3-6-4-9.5-2 1.5-3 3.5-3 5.5-1-.5-2-1.5-2-3C7 10 5.5 12 5.5 15a6.5 6.5 0 0 0 6.5 6.5z"/>',
  run: '<circle cx="14.5" cy="4.5" r="1.8"/><path d="M6 21l3.5-5.5 3 2.5V22M9.5 15.5l1.5-6 3 2.5 3.5 1M11 9.5l-3.5 1-1.5 3.5"/>',
  expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"/>',
  close: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8.5 20.5h7M10 17h4"/>',
  more: '<circle cx="5.5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  map: '<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 18z"/>',
  rain: '<path d="M7 15h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.5A3.3 3.3 0 0 0 7 15z"/><path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M10 2.5h4"/>',
  dumbbell: '<path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11"/>',
  gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  pin: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  shoe: '<path d="M3 17h18v-2.5c0-1-1-1.8-2-2L13 11l-2-4H8l-.5 2H5L3 13z"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
};
// In the iPhone app the same names map to Apple's SF Symbols, which the app draws
// (runcoach://app/sf/…): Apple's licence allows them in apps on its devices only,
// so the website keeps the drawn icons above.
const SF = {
  share: 'square.and.arrow.up', today: 'sun.max.fill', plan: 'calendar', log: 'list.bullet', progress: 'chart.line.uptrend.xyaxis',
  coach: 'text.bubble.fill', gear: 'gearshape.fill', plus: 'plus', check: 'checkmark', x: 'xmark', chev: 'chevron.right',
  import: 'square.and.arrow.down', book: 'book.fill', send: 'paperplane.fill', copy: 'printer.fill', heart: 'heart.fill',
  dot: 'circle.fill', ring: 'circle', minus: 'minus', sync: 'arrow.triangle.2.circlepath', expand: 'arrow.up.left.and.arrow.down.right',
  run: 'figure.run', flame: 'flame.fill', trophy: 'trophy.fill', moon: 'moon.zzz.fill', bolt: 'bolt.heart.fill', close: 'xmark.circle.fill',
  more: 'ellipsis', user: 'person.crop.circle.fill', map: 'map.fill', cloud: 'cloud.sun.fill', rain: 'cloud.rain.fill', snow: 'snowflake', timer: 'timer', dumbbell: 'dumbbell.fill',
  gauge: 'gauge.with.dots.needle.67percent', doc: 'doc.text.fill', info: 'info.circle', play: 'play.fill', pause: 'pause.fill',
  bell: 'bell.fill', pin: 'mappin.and.ellipse', shoe: 'shoeprints.fill', star: 'star.fill',
};
export function icon(name, cls = '') {
  if (native && SF[name] && location.protocol === 'runcoach:') {
    const e = document.createElement('span');
    e.className = 'sf' + (cls ? ' ' + cls : '') + ' sf-' + name;
    e.setAttribute('aria-hidden', 'true');
    // A full address: a relative url() in a custom property resolves against the stylesheet.
    e.style.setProperty('--sf', `url("${new URL('sf/' + SF[name] + '.png', document.baseURI).href}")`);
    return e;
  }
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', name === 'chev' ? '0 0 10 16' : '0 0 24 24');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', name === 'chev' ? '2' : '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  if (cls) s.setAttribute('class', cls);
  s.innerHTML = P[name] || '';
  return s;
}

// A filled, coloured icon square at the start of a row (as in Settings and Fitness).
export const tile = (name, tone = 'blue') => h('span', { class: 'tile t-' + tone, 'aria-hidden': 'true' }, icon(name));

// ---- list rows ----
// An arrow only where the row goes to another page (chevron: true) or folds something
// open; a row that opens a pop-up from the bottom has none.
export function row({ title, meta, val, onclick, chevron = false, left, right, cls = '' }) {
  // A number stays on the same line as its unit ("174 bpm", "Wed 23").
  if (typeof meta === 'string') meta = meta.replace(/(\d)\s(?=(bpm|km|min|h|m|s|kg|ms|steps|runs?|days?|weeks?|nights?|hours?|effort|points)\b)/g, '$1\u00a0').replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s(?=\d)/g, '$1\u00a0').replace(/ · /g, '\u00a0· ');
  const kids = [left, h('div', { class: 'main' }, h('div', { class: 'title' }, title), meta ? h('div', { class: 'meta' }, meta) : null),
    val != null ? h('div', { class: 'val' }, val) : null, right, chevron ? icon('chev', 'chev') : null];
  return onclick ? h('button', { class: 'row ' + cls, type: 'button', onclick }, kids) : h('div', { class: 'row ' + cls }, kids);
}
export const section = (title, ...kids) => h('div', { class: 'section' }, title ? h('h2', {}, title) : null, ...kids);
export const list = (...rows) => h('div', { class: 'list' }, ...rows);

// ---- swipe actions on a row (as in Mail): right and left reveal an action; past
// the threshold a haptic says it will happen, and letting go does it.
export function swipeable(rowEl, { right, left } = {}) {
  const wrap = h('div', { class: 'swipe' },
    right ? h('div', { class: 'sw-act sw-right', style: { background: right.color } }, icon(right.icon || 'check'), h('span', {}, right.label)) : null,
    left ? h('div', { class: 'sw-act sw-left', style: { background: left.color } }, h('span', {}, left.label), icon(left.icon || 'minus')) : null,
    rowEl);
  const TH = 84;
  let sx = 0, sy = 0, dx = 0, mode = null, armed = false;
  rowEl.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; dx = 0; mode = null; armed = false; rowEl.style.transition = 'none'; }, { passive: true });
  rowEl.addEventListener('touchmove', e => {
    const t = e.touches[0], mx = t.clientX - sx, my = t.clientY - sy;
    if (!mode) { if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.3) mode = 'x'; else if (Math.abs(my) > 10) mode = 'y'; }
    if (mode !== 'x') return;
    e.preventDefault();
    dx = mx;
    if ((dx > 0 && !right) || (dx < 0 && !left)) dx = dx / 6; // resist where there is no action
    const over = Math.abs(dx) > TH && ((dx > 0 && right) || (dx < 0 && left));
    if (over !== armed) { armed = over; haptic(over ? 'medium' : 'light'); }
    wrap.classList.toggle('armed', armed);
    wrap.dataset.dir = dx > 0 ? 'r' : 'l';
    rowEl.style.transform = `translateX(${dx}px)`;
  }, { passive: false });
  const end = () => {
    if (mode !== 'x') return;
    rowEl.style.transition = '';
    rowEl.style.transform = '';
    wrap.classList.remove('armed');
    rowEl.__swiped = Date.now();
    if (armed) (dx > 0 ? right : left).action();
  };
  rowEl.addEventListener('touchend', end);
  rowEl.addEventListener('touchcancel', end);
  // A swipe is not a tap.
  rowEl.addEventListener('click', e => { if (rowEl.__swiped && Date.now() - rowEl.__swiped < 400) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  return wrap;
}

// ---- sheets (bottom sheets / dialogs) ----
// Follows iOS sheets: a grabber, a visible close button, drag down to dismiss
// (the sheet follows the finger and springs back if not pulled far enough),
// focus kept inside while open, and the page behind does not scroll.
const stack = [];
// The iPhone app's tab bar sits above the page, so it slides away while something covers the page.
let barHidden = false;
export const nativeBar = hidden => { if (native && hidden !== barHidden) { barHidden = hidden; call('ui.tab', { hidden }).catch(() => {}); } };
const SHEET_MS = 380;
export function sheet(title, build, { onClose, wide, closeLabel = 'Done', tall = false } = {}) {
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    const i = stack.indexOf(api);
    if (i >= 0) stack.splice(i, 1);
    ov.classList.remove('open');
    sh.style.transform = '';
    const done = () => ov.remove();
    if (reduceMotion()) done(); else setTimeout(done, SHEET_MS);
    document.removeEventListener('keydown', onKey);
    if (!stack.length) { document.documentElement.classList.remove('sheet-open'); nativeBar(false); }
    onClose?.();
    prevFocus?.focus?.({ preventScroll: true });
  };
  const onKey = e => {
    if (stack[stack.length - 1] !== api) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Tab') {
      // Keep focus inside the sheet.
      const f = [...sh.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"]), summary')].filter(x => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  const prevFocus = document.activeElement;
  const body = h('div', { class: 'sheet-body' });
  const head = h('div', { class: 'sheet-head' }, h('h2', {}, title), h('button', { class: 'btn plain', type: 'button', onclick: () => close() }, closeLabel));
  const grab = h('div', { class: 'grab', 'aria-hidden': 'true' });
  const sh = h('div', { class: 'sheet' + (tall ? ' tall' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, grab, head, body);
  const ov = h('div', { class: 'overlay' + (stack.length ? ' stack2' : ''), onclick: e => { if (e.target === ov) close(); } }, sh);
  // Close, then do the next thing once the sheet is well on its way down: starting both at
  // once redraws the page mid-slide, which made the closing stutter.
  const then = fn => { close(); setTimeout(fn, reduceMotion() ? 0 : SHEET_MS - 60); };
  const api = { close, then, body, el: sh, setTitle: t => { head.firstChild.textContent = t; sh.setAttribute('aria-label', t); } };
  stack.push(api);
  document.body.append(ov);
  if (!stack.length || stack.length === 1) document.documentElement.style.setProperty('--sy', Math.round(window.scrollY) + 'px');
  document.documentElement.classList.add('sheet-open');
  nativeBar(true);
  document.addEventListener('keydown', onKey);
  const fill = () => { body.replaceChildren(); append(body, [build(api)]); };
  api.refresh = fill;
  // For multi-step sheets: back to the top, with the new step sliding in.
  api.step = (dir = 1) => { fill(); sh.scrollTo({ top: 0 }); if (!reduceMotion()) body.animate([{ opacity: 0, transform: `translateX(${dir * 18}px)` }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' }); };
  fill();
  // Every sheet slides up from the bottom. Its start (off the bottom edge) is worked out
  // first, so the slide always plays instead of the sheet appearing where it ends up.
  void getComputedStyle(sh).transform;
  ov.classList.add('open');
  // Focus goes into the sheet (its close button), not a field: no jump to the bottom, no keyboard popping up.
  setTimeout(() => head.querySelector('button').focus({ preventScroll: true, focusVisible: false }), 50);

  // Drag down to dismiss, from the grabber or the title bar (or anywhere when scrolled to the top).
  let drag = null;
  const startDrag = e => {
    if (e.button > 0 || e.target.closest('button, a, input, select, textarea, summary, .wheel, .scroller')) return;
    if (!e.target.closest('.grab, .sheet-head') && sh.scrollTop > 0) return;
    drag = { x0: e.clientX, y0: e.clientY, t0: performance.now(), dy: 0, id: e.pointerId, armed: false };
  };
  const moveDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    // A sideways swipe is for the content, not for closing.
    if (!drag.armed && Math.abs(e.clientX - drag.x0) > 10 && Math.abs(e.clientX - drag.x0) > Math.abs(e.clientY - drag.y0)) { drag = null; return; }
    drag.dy = Math.max(0, e.clientY - drag.y0);
    if (!drag.armed && drag.dy > 6) { drag.armed = true; sh.classList.add('dragging'); try { sh.setPointerCapture(e.pointerId); } catch {} }
    if (drag.armed) { e.preventDefault(); sh.style.transform = `translateY(${drag.dy}px)`; }
  };
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { dy, t0, armed } = drag; drag = null;
    sh.classList.remove('dragging');
    if (!armed) return;
    const v = dy / Math.max(1, performance.now() - t0);
    if (dy > sh.offsetHeight * 0.25 || v > 0.6) close(); else sh.style.transform = '';
  };
  sh.addEventListener('pointerdown', startDrag);
  sh.addEventListener('pointermove', moveDrag, { passive: false });
  sh.addEventListener('pointerup', endDrag);
  sh.addEventListener('pointercancel', endDrag);
  return api;
}
document.addEventListener('change', e => { if (e.target.matches?.('input[type=checkbox], select, input[type=range]')) haptic('selection'); });

export const closeAllSheets = () => [...stack].reverse().forEach(s => s.close());

export function confirmSheet(title, text, okLabel, onOk, danger = false) {
  sheet(title, s => h('div', {}, h('p', {}, text), h('div', { class: 'btn-row' },
    h('button', { class: 'btn ' + (danger ? 'danger' : ''), type: 'button', onclick: () => { s.close(); if (danger) haptic('warning'); onOk(); } }, okLabel),
    h('button', { class: 'btn secondary', type: 'button', onclick: () => s.close() }, 'Cancel'))));
}

let toastTimer;
// A short message above the tab bar. With an action (usually Undo) it stays
// longer and offers a real button, so reversible actions need no confirm step.
export function toast(text, { action, onAction, ms } = {}) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast' + (action ? ' has-action' : ''), role: 'status' }, h('span', {}, text),
    action ? h('button', { class: 'toast-btn', type: 'button', onclick: () => { clearTimeout(toastTimer); t.remove(); haptic('light'); onAction?.(); } }, action) : null);
  document.body.append(t);
  if (!reduceMotion()) t.animate([{ opacity: 0, transform: 'translate(-50%, 8px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 180, easing: 'ease-out' });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms || (action ? 5000 : 3200));
}

// An empty state that says why it's empty and what to do next.
// The empty-state runner: thighs swing from the hip, shins from the knee, arms from the
// shoulder and elbow; the far arm and leg are drawn lighter, half a stride apart.
const LIMBS = b => `<g class="ua${b}" style="transform-origin:32px 22px"><line x1="32" y1="22" x2="32" y2="33"/><g class="fa${b}" style="transform-origin:32px 33px"><line x1="32" y1="33" x2="32" y2="43"/></g></g>`;
const LEG = b => `<g class="th${b}" style="transform-origin:27px 44px"><line x1="27" y1="44" x2="27" y2="60"/><g class="sh${b}" style="transform-origin:27px 60px"><line x1="27" y1="60" x2="27" y2="75"/><line x1="27" y1="75" x2="32" y2="75"/></g></g>`;
const RUNNER = `<svg class="es-runner" viewBox="0 0 60 80" aria-hidden="true"><g class="bob" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><g opacity=".5" stroke-width="6">${LIMBS(' b')}${LEG(' b')}</g><line x1="32" y1="20" x2="27" y2="44" stroke-width="9"/><circle cx="35" cy="10" r="6.5" fill="currentColor" stroke="none"/><g stroke-width="6">${LEG('')}${LIMBS('')}</g></g></svg>`;

export function emptyState({ title, text, actions = [] }) {
  const mark = h('div', { class: 'es-mark', 'aria-hidden': 'true' }, h('span', { class: 'es-shadow' }));
  mark.insertAdjacentHTML('beforeend', RUNNER);
  return h('div', { class: 'empty-state' },
    mark,
    title ? h('h3', {}, title) : null,
    text ? h('p', {}, text) : null,
    actions.length ? h('div', { class: 'btn-row' }, ...actions.map(([label, fn, secondary], i) => h('button', { class: 'btn' + (secondary || i ? ' secondary' : ''), type: 'button', onclick: fn }, label))) : null);
}

export function seg(options, value, onchange, label) {
  const wrap = h('div', { class: 'seg', role: 'group', 'aria-label': label || '' });
  for (const [v, text] of options) {
    wrap.append(h('button', { type: 'button', 'data-v': String(v), 'aria-pressed': String(v === value), onclick: e => {
      if (e.currentTarget.getAttribute('aria-pressed') !== 'true') haptic('selection');
      for (const b of wrap.querySelectorAll('button')) b.setAttribute('aria-pressed', 'false');
      e.currentTarget.setAttribute('aria-pressed', 'true');
      onchange(v);
    } }, text));
  }
  return segPill(wrap);
}

// The chosen segment gets a pill that slides (with a little overshoot) to the new choice.
function segPill(wrap) {
  const pill = h('i', { class: 'seg-pill', 'aria-hidden': 'true' });
  wrap.prepend(pill);
  wrap.classList.add('pilled');
  const place = animate => {
    const b = wrap.querySelector('button[aria-pressed=true]');
    if (!b || !b.offsetWidth) { pill.style.opacity = '0'; return; }
    pill.style.opacity = '1';
    pill.style.transition = animate && !reduceMotion() ? '' : 'none';
    pill.style.width = b.offsetWidth + 'px';
    pill.style.transform = `translateX(${b.offsetLeft - 2}px)`;
  };
  let tries = 0;
  const first = () => { if (!wrap.isConnected || !wrap.offsetWidth) { if (tries++ < 40) requestAnimationFrame(first); return; } place(false); };
  requestAnimationFrame(first);
  wrap.addEventListener('click', () => requestAnimationFrame(() => place(true)));
  if ('ResizeObserver' in window) new ResizeObserver(() => place(false)).observe(wrap);
  return wrap;
}
export function chips(options, selected, onchange, { multi = true } = {}) {
  const sel = new Set(selected);
  const wrap = h('div', { class: 'chips' });
  const draw = () => wrap.replaceChildren(...options.map(([v, text]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(sel.has(v)), onclick: () => {
    if (multi || !sel.has(v)) haptic('selection');
    if (multi) sel.has(v) ? sel.delete(v) : sel.add(v); else { sel.clear(); sel.add(v); }
    draw(); onchange(multi ? [...sel] : v);
  } }, text)));
  draw();
  return wrap;
}
export function inputRow(label, input, meta) {
  const id = 'f' + Math.random().toString(36).slice(2, 8);
  input.id = id;
  // Label and input share the first line; the hint runs full width underneath.
  return h('div', { class: 'row field' }, h('label', { class: 'title', for: id }, label), input, meta ? h('div', { class: 'meta hint' }, meta) : null);
}
export const input = (attrs) => h('input', attrs);

// ---- small celebration: dots that burst out of an element ----
const BURST = ['var(--accent, #ee7448)', '#2c9a52', '#1d6fe0', '#f2b705', '#e2477a'];
export function burst(el, { n = 10, spread = 34, size = 6 } = {}) {
  if (!el || reduceMotion()) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, d = spread * (0.7 + Math.random() * 0.6);
    const dot = h('i', { class: 'burst-dot', style: { left: cx + 'px', top: cy + 'px', width: size + 'px', height: size + 'px', background: BURST[i % BURST.length] } });
    document.body.append(dot);
    dot.animate([{ transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(.3)`, opacity: 0 }],
      { duration: 520 + Math.random() * 180, easing: 'cubic-bezier(.15,.8,.3,1)' }).finished.then(() => dot.remove(), () => dot.remove());
  }
}

// ---- animated number ----
export function countUp(el, to, fmt = x => String(Math.round(x)), ms = 600) {
  if (reduceMotion() || !isFinite(to)) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(to * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Fade/slide a freshly rendered view in.
export function enter(el) {
  if (reduceMotion()) return;
  // Each block rises in a beat after the one above it.
  [...el.children].slice(0, 8).forEach((c, i) => c.animate(
    [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
    { duration: 320, delay: i * 40, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
}

// ---- charts (SVG, drawn with an animation) ----
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); return e; };

function drawIn(path) {
  if (reduceMotion()) return;
  requestAnimationFrame(() => {
    const len = path.getTotalLength?.() || 0;
    if (!len) return;
    path.style.strokeDasharray = len; path.style.strokeDashoffset = len;
    path.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 900, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'forwards' })
      .finished.then(() => { path.style.strokeDasharray = ''; path.style.strokeDashoffset = ''; }).catch(() => {});
  });
}

// Wider drawing space on wide screens, so text stays the same size instead of scaling up.
const chartW = () => Math.max(340, Math.min(640, (document.querySelector('.app')?.clientWidth || 360) - 64));

// Bars: data [{label, value, value2?, title?}], value2 drawn behind (e.g. planned).
export function barChart(data, { height = 150, fmt = v => String(Math.round(v)), color = 'var(--navy)', color2 = 'var(--z1)', label, width, fullH, ref, labelEvery, band, max: maxIn } = {}) {
  const W = width || chartW(), H = fullH || Math.round(height * W / 340 * 0.8 + height * 0.2), padB = 20, padT = 14;
  const max = Math.max(1, maxIn || 0, band?.hi || 0, ...data.map(d => Math.max(d.value || 0, d.value2 || 0)));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label || 'bar chart' });
  const bw = W / data.length;
  // A shaded target band behind the bars (e.g. 8–10 hours of sleep).
  if (band) {
    const yy = v => H - padB - (H - padB - padT) * (v / max);
    svg.append(s('rect', { x: 0, y: yy(band.hi), width: W, height: yy(band.lo) - yy(band.hi), fill: 'var(--good)', opacity: 0.12 }));
    if (band.label) { const t = s('text', { x: W - 4, y: yy(band.hi) + 11, 'text-anchor': 'end', class: 'ref-label' }); t.textContent = band.label; svg.append(t); }
  }
  data.forEach((d, i) => {
    const x = i * bw + bw * 0.18, w = bw * 0.64;
    const hh = v => (H - padB - padT) * (v / max);
    if (d.value2) svg.append(s('rect', { x, y: H - padB - hh(d.value2), width: w, height: hh(d.value2), rx: 3, fill: color2 }));
    const r = s('rect', { x: x + (d.value2 ? w * 0.18 : 0), y: H - padB - hh(d.value || 0), width: d.value2 ? w * 0.64 : w, height: hh(d.value || 0), rx: 3, fill: d.color || color });
    // Bars rise one after another, like a wave running along the chart, with a small overshoot.
    if (!reduceMotion()) r.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.06)', offset: 0.7 }, { transform: 'scaleY(1)' }],
      { duration: 520, delay: i * Math.min(45, 700 / data.length), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    r.style.transformOrigin = `0 ${H - padB}px`;
    const t = s('title'); t.textContent = d.title || `${d.label}: ${fmt(d.value || 0)}`; r.append(t);
    svg.append(r);
    if (labelEvery ? i % labelEvery === (data.length - 1) % labelEvery : (data.length <= 16 || i % 2 === 0)) { const tx = s('text', { x: i * bw + bw / 2, y: H - 5, 'text-anchor': 'middle' }); tx.textContent = d.label; svg.append(tx); }
  });
  const top = s('text', { x: 2, y: 10 }); top.textContent = fmt(max); svg.append(top);
  // A dashed reference line (e.g. your average), labelled at the right.
  if (ref?.value) {
    const y = H - padB - (H - padB - padT) * (ref.value / max);
    svg.append(s('line', { x1: 0, x2: W, y1: y, y2: y, stroke: 'var(--muted)', 'stroke-width': 1, 'stroke-dasharray': '4 4' }));
    if (ref.label) { const t = s('text', { x: 44, y: 10, class: 'ref-label' }); t.textContent = '– – ' + ref.label; svg.append(t); }
  }
  const host = h('div', { class: 'chart-host' }, svg);
  scrubbable(host, (cx) => {
    const r = svg.getBoundingClientRect(), k = r.width / W;
    const i = Math.max(0, Math.min(data.length - 1, Math.floor((cx - r.left) / k / bw)));
    const d = data[i];
    return { key: i, x: (i * bw + bw / 2) * k, lines: [d.title || `${d.label}: ${fmt(d.value || 0)}`], hl: svg.querySelectorAll('rect')[i] };
  });
  return host;
}

// Lines: series [{points: [{x (number), y}], color, dash, width, fillBand: [{x, lo, hi}]}]
// opts: xFmt, yFmt, invert (lower is better, e.g. race times), yMin, yMax, markers [{x, y, label}]
export function lineChart(series, { height = 170, xFmt = String, yFmt = String, invert = false, yMin, yMax, markers = [], xTicks = 4, label, yNice, tipX, width, fullH } = {}) {
  const W = width || chartW(), H = fullH || Math.round(height * W / 340 * 0.8 + height * 0.2), R = 8, T = 10, B = 22;
  let L = 44;
  const all = series.flatMap(se => [...se.points.map(p => p.y), ...(se.band || []).flatMap(b => [b.lo, b.hi])]).concat(markers.map(m => m.y)).filter(v => v != null && isFinite(v));
  const xs = series.flatMap(se => se.points.map(p => p.x)).concat(markers.map(m => m.x));
  if (!all.length || !xs.length) return h('div', { class: 'empty' }, 'Not enough data yet.');
  let y0 = yMin ?? Math.min(...all), y1 = yMax ?? Math.max(...all);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const padY = (y1 - y0) * 0.08; if (yMin == null) y0 -= padY; if (yMax == null) y1 += padY;
  const x0 = Math.min(...xs), x1 = Math.max(...xs) === x0 ? x0 + 1 : Math.max(...xs);
  const X = x => L + (W - L - R) * (x - x0) / (x1 - x0);
  const Y = y => invert ? T + (H - T - B) * (y - y0) / (y1 - y0) : H - B - (H - T - B) * (y - y0) / (y1 - y0);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label || 'line chart' });
  // Grid lines on round values (1-2-5 steps, or the steps given), not on arbitrary quarters.
  const steps = yNice || [1, 2, 5].flatMap(m => [-2, -1, 0, 1, 2, 3, 4].map(e => m * 10 ** e)).sort((a, b) => a - b);
  // A step whose labels all read differently once formatted (0.5 bpm steps showed "64, 64, 63").
  const ticksFor = st => { const out = []; for (let v = Math.ceil(y0 / st - 1e-9) * st; v <= y1 + 1e-9; v += st) out.push(v); return out; };
  const distinct = vs => new Set(vs.map(v => yFmt(v))).size === vs.length;
  let step = steps.find(st => (y1 - y0) / st <= 4.5) || (y1 - y0) / 3;
  for (const st of steps.filter(x => x > step)) { if (distinct(ticksFor(step))) break; step = st; }
  // Room for the longest label: "160 bpm" used to lose its first digit.
  L = Math.max(44, 9 + 6.2 * Math.max(0, ...ticksFor(step).map(v => String(yFmt(v)).length)));
  for (const v of ticksFor(step)) {
    const y = Y(v);
    svg.append(s('line', { x1: L, x2: W - R, y1: y, y2: y, stroke: 'var(--sep)', 'stroke-width': 0.6 }));
    const t = s('text', { x: L - 4, y: y + 3.5, 'text-anchor': 'end' }); t.textContent = yFmt(v); svg.append(t);
  }
  // x labels, skipping any that would repeat the one before (a few days of data gave "21 Dec, 21 Dec").
  let lastX = null;
  for (let i = 0; i <= xTicks; i++) {
    const v = x0 + (x1 - x0) * i / xTicks, txt = xFmt(v);
    if (txt === lastX) continue;
    lastX = txt;
    const t = s('text', { x: X(v), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === xTicks ? 'end' : 'middle' }); t.textContent = txt; svg.append(t);
  }
  for (const se of series) {
    if (se.band?.length) {
      const d = se.band.map((b, i) => `${i ? 'L' : 'M'}${X(b.x).toFixed(1)},${Y(b.hi).toFixed(1)}`).join('') +
        [...se.band].reverse().map(b => `L${X(b.x).toFixed(1)},${Y(b.lo).toFixed(1)}`).join('') + 'Z';
      const p = s('path', { d, fill: se.bandColor || 'var(--z1)', opacity: 0.7 });
      if (!reduceMotion()) p.animate([{ opacity: 0 }, { opacity: 0.7 }], { duration: 700 });
      svg.append(p);
    }
    const pts = se.points.filter(p => p.y != null && isFinite(p.y));
    if (!pts.length) continue;
    if (pts.length > 1 && !se.dotsOnly) {
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
      const path = s('path', { d, fill: 'none', stroke: se.color || 'var(--navy)', 'stroke-width': se.width || 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': se.dash || null });
      svg.append(path);
      if (!se.dash) drawIn(path);
    }
    if (se.dots || se.dotsOnly) for (const p of pts) {
      const c = s('circle', { cx: X(p.x), cy: Y(p.y), r: se.r || 3, fill: se.color || 'var(--navy)' });
      if (p.title) { const t = s('title'); t.textContent = p.title; c.append(t); }
      svg.append(c);
    }
  }
  for (const m of markers) {
    const c = s('circle', { cx: X(m.x), cy: Y(m.y), r: 4.5, fill: 'var(--card)', stroke: m.color || 'var(--navy)', 'stroke-width': 2 });
    if (m.label) { const t = s('title'); t.textContent = m.label; c.append(t); }
    svg.append(c);
  }
  // Hold (or hover) for the values under your finger.
  const host = h('div', { class: 'chart-host' }, svg);
  const lines = series.filter(se => !se.noTip).map(se => ({ se, pts: se.points.filter(p => p.y != null && isFinite(p.y)).sort((a, b) => a.x - b.x) })).filter(l => l.pts.length);
  const near = (pts, x) => pts.reduce((a, p) => Math.abs(p.x - x) < Math.abs(a.x - x) ? p : a, pts[0]);
  scrubbable(host, (cx) => {
    if (!lines.length) return null;
    const r = svg.getBoundingClientRect(), k = r.width / W;
    const xv = x0 + ((cx - r.left) / k - L) / (W - L - R) * (x1 - x0);
    const p0 = near(lines[0].pts, xv);
    const out = [(tipX || xFmt)(p0.x)];
    const dots = [];
    for (const { se, pts } of lines) {
      const p = near(pts, p0.x);
      if (Math.abs(p.x - p0.x) > (x1 - x0) / Math.max(8, pts.length)) continue;
      out.push((se.name ? se.name + ': ' : '') + (p.title || yFmt(p.y)));
      dots.push({ x: X(p.x) * k, y: Y(p.y) * k, color: se.color || 'var(--navy)' });
    }
    const m = markers.find(m => Math.abs(m.x - p0.x) <= (x1 - x0) / 40);
    if (m?.label) out.push(m.label);
    return { key: p0.x, x: X(p0.x) * k, lines: out, dots };
  });
  return host;
}

// ---- touch details on charts ----
// Hold a chart (or move the mouse over it) and a guide shows the value under the
// finger, with a light tick each time it moves to another point. In full screen it
// follows the finger straight away.
let lastTouch = 0;
export function scrubbable(host, pick, { immediate = false, onPick } = {}) {
  host.classList.add('scrub-host');
  host.__pick = pick;
  const guide = h('div', { class: 'scrub-guide', hidden: true });
  const bubble = h('div', { class: 'scrub-bubble', hidden: true, role: 'status' });
  const dotsEl = h('div', { class: 'scrub-dots' });
  host.append(guide, dotsEl, bubble);
  let active = false, key, timer, hideT, sx = 0, sy = 0, hl = null;
  const hide = () => { guide.hidden = bubble.hidden = true; dotsEl.replaceChildren(); hl?.classList.remove('scrub-hl'); hl = null; key = undefined; host.classList.remove('scrubbing'); };
  const show = (cx, cy) => {
    const r = pick(cx, cy);
    if (!r) return;
    if (r.key !== key) { key = r.key; haptic('selection'); }
    host.classList.add('scrubbing');
    const w = host.clientWidth;
    if (r.x != null) { guide.hidden = false; guide.style.left = r.x + 'px'; } else guide.hidden = true;
    if (hl !== r.hl) { hl?.classList.remove('scrub-hl'); hl = r.hl || null; hl?.classList.add('scrub-hl'); }
    dotsEl.replaceChildren(...(r.dots || []).map(d => h('i', { style: { left: d.x + 'px', top: d.y + 'px', background: d.color } })));
    bubble.replaceChildren(...r.lines.map((t, i) => h(i ? 'div' : 'b', {}, t)));
    bubble.hidden = false;
    const bx = r.x ?? (r.hlRect ? r.hlRect.left - host.getBoundingClientRect().left : w / 2);
    bubble.style.left = Math.max(0, Math.min(w - bubble.offsetWidth, bx - bubble.offsetWidth / 2)) + 'px';
    onPick?.(r);
  };
  const end = () => { clearTimeout(timer); if (active) { active = false; host.__scrubbed = Date.now(); } if (!immediate) { clearTimeout(hideT); hideT = setTimeout(hide, 1600); } };
  host.addEventListener('touchstart', e => {
    lastTouch = Date.now();
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY; clearTimeout(hideT);
    if (immediate) { active = true; show(sx, sy); }
    else timer = setTimeout(() => { active = true; haptic('light'); show(sx, sy); }, 260);
  }, { passive: true });
  host.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (active) { e.preventDefault(); show(t.clientX, t.clientY); }
    else if (Math.hypot(t.clientX - sx, t.clientY - sy) > 8) clearTimeout(timer);
  }, { passive: false });
  host.addEventListener('touchend', end);
  host.addEventListener('touchcancel', end);
  host.addEventListener('contextmenu', e => e.preventDefault());
  host.addEventListener('mousemove', e => { if (Date.now() - lastTouch > 800) show(e.clientX, e.clientY); });
  host.addEventListener('mouseleave', () => { if (Date.now() - lastTouch > 800) hide(); });
  return host;
}

// A chart that opens full screen when tapped (or with its expand button).
// build({ width, fullH }) draws it; it's called again, bigger, for full screen.
export function expandable(title, build, { note } = {}) {
  const open = () => chartFull(title, build, { note });
  const box = h('div', { class: 'chart-box' },
    h('button', { class: 'chart-expand', type: 'button', 'aria-label': 'Full screen: ' + title, onclick: e => { e.stopPropagation(); open(); } }, icon('expand')),
    build({}));
  box.addEventListener('click', e => {
    if (e.target.closest('button, a')) return;
    const host = box.querySelector('.scrub-host');
    if (host?.__scrubbed && Date.now() - host.__scrubbed < 500) return; // that was a hold, not a tap
    open();
  });
  return box;
}

export function chartFull(title, build, { note } = {}) {
  const detail = h('div', { class: 'cf-detail' }, h('span', { class: 'muted' }, 'Touch the chart and move along it.'));
  const close = () => {
    document.removeEventListener('keydown', onKey);
    if (reduceMotion()) el.remove(); else el.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 280, easing: 'cubic-bezier(.4, 0, 1, 1)' }).finished.then(() => el.remove(), () => el.remove());
    if (!stack.length) nativeBar(false);
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const width = Math.min(window.innerWidth - 24, 980);
  // The chart takes all the height the title, the reading and the note leave.
  const fullH = Math.round(Math.max(220, window.innerHeight - 300 - (note ? 24 + 20 * Math.ceil(note.length / 46) : 0)));
  const chart = build({ width, fullH, full: true });
  const host = chart.classList?.contains('scrub-host') ? chart : chart.querySelector?.('.scrub-host');
  const el = h('div', { class: 'chart-full', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'cf-head' }, h('h2', {}, title), h('button', { class: 'btn plain', type: 'button', onclick: close }, 'Done')),
    h('div', { class: 'cf-body' }, chart), detail, note ? h('p', { class: 'small muted cf-note' }, note) : null);
  if (host && !host.__noImmediate) {
    host.classList.add('immediate');
    // Full screen: the finger scrubs straight away, and the values also show large below.
    const fresh = host.cloneNode(false);
    host.replaceWith(fresh);
    while (host.firstChild) fresh.append(host.firstChild);
    fresh.querySelectorAll('.scrub-guide, .scrub-bubble, .scrub-dots').forEach(x => x.remove());
    scrubbable(fresh, fresh.__pick || host.__pick, { immediate: true, onPick: r => detail.replaceChildren(...r.lines.map((t, i) => h(i ? 'div' : 'b', {}, t))) });
  }
  document.body.append(el);
  nativeBar(true);
  haptic('soft');
  document.addEventListener('keydown', onKey);
  // Slides up from the bottom, like the sheets.
  if (!reduceMotion()) el.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.25, 1.05, .4, 1)' });
  setTimeout(() => el.querySelector('.cf-head button').focus({ preventScroll: true }), 50);
}

// Horizontal stacked bar of zone seconds [z1..z5].
export function zoneBar(secs) {
  const tot = secs.reduce((a, b) => a + b, 0);
  if (!tot) return null;
  const bar = h('div', { class: 'zbar', role: 'img', 'aria-label': secs.map((v, i) => `Zone ${i + 1}: ${Math.round(100 * v / tot)}%`).join(', ') });
  secs.forEach((v, i) => {
    if (!v) return;
    const pct = 100 * v / tot;
    const seg = h('div', { class: 'z' + (i + 1), style: { width: pct + '%' } }, pct >= 9 ? `Z${i + 1}` : '');
    bar.append(seg);
  });
  if (!reduceMotion()) bar.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' });
  return bar;
}

// Tiny markdown for coach answers and Learn articles: escape first, then
// **bold**, "- " bullets, "## " subheadings, blank-line paragraphs.
export function md(text) {
  const out = h('div', { class: 'md' });
  const blocks = String(text || '').replace(/\r/g, '').split(/\n{2,}/);
  for (const b of blocks) {
    const lines = b.split('\n');
    if (lines.every(l => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
      // Numbered steps stay numbered; anything else is a bullet list.
      const ul = h(/^\s*\d+\./.test(lines[0]) ? 'ol' : 'ul');
      for (const l of lines) ul.append(inline(h('li'), l.replace(/^\s*([-*•]|\d+\.)\s+/, '')));
      out.append(ul);
    } else if (/^#{1,3}\s/.test(lines[0])) {
      out.append(inline(h('h3', { class: 'mdh' }), lines[0].replace(/^#+\s*/, '')));
      if (lines.length > 1) out.append(inline(h('p'), lines.slice(1).join(' ')));
    } else {
      // mixed: paragraph lines then bullets
      let para = [], ul = null;
      const flush = () => { if (para.length) { out.append(inline(h('p'), para.join(' '))); para = []; } };
      for (const l of lines) {
        if (/^\s*([-*•]|\d+\.)\s+/.test(l)) { flush(); if (!ul) { ul = h(/^\s*\d+\./.test(l) ? 'ol' : 'ul'); out.append(ul); } ul.append(inline(h('li'), l.replace(/^\s*([-*•]|\d+\.)\s+/, ''))); }
        else { ul = null; para.push(l); }
      }
      flush();
    }
  }
  return out;
}
function inline(el, text) {
  el.innerHTML = esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<i>$2</i>');
  return el;
}
