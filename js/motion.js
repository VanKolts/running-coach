// Motion and touch: wheel pickers (the spinning kind), a horizontal dial, rolling
// numbers, reveal-on-scroll, a sliding pill for segmented controls and page
// transitions. Everything checks reduceMotion() and still works without animation.

import { h, reduceMotion } from './ui.js';
import { haptic } from './native.js';

// ---------------- wheel picker ----------------
// A scroll-snap list that spins like a slot reel: the centre row is the value, rows
// tilt away on a cylinder, each new row ticks with a light haptic.
let lastTick = 0;
const tick = () => { const t = performance.now(); if (t - lastTick > 45) { lastTick = t; haptic('selection'); } };

export function wheel({ values, value, format = String, itemClass, onchange, onsettle, label = '', horizontal = false, size, visible = 5, className = '' }) {
  size = size || (horizontal ? 48 : 38);
  let idx = values.indexOf(value);
  if (idx < 0) idx = value == null ? 0 : values.reduce((b, v, i) => v != null && Math.abs(v - value) < Math.abs((values[b] ?? 1e9) - value) ? i : b, 0);
  let settleT = null, raf = 0, touched = false, gliding = null;
  const items = values.map((v, i) => h('div', { class: 'wi' + (itemClass ? ' ' + itemClass(v) : ''), onclick: () => {
    touched = true;
    // A tap picks that number now; the glide to it must not pick the ones it passes.
    haptic('selection'); onsettle?.(values[i]);
    if (i !== idx) { gliding = i; go(i, true); }
  } }, format(v)));
  const pad = ((visible - 1) / 2) * size;
  const list = h('div', { class: 'wl', style: horizontal ? {} : { padding: `${pad}px 0` } }, ...items);
  const el = h('div', {
    class: `wheel${horizontal ? ' h' : ''} ${className}`.trim(), role: 'slider', tabindex: '0', 'aria-label': label,
    style: { height: (horizontal ? size : visible * size) + 'px' },
    onkeydown: e => {
      const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
      if (d) { e.preventDefault(); touched = true; go(Math.min(values.length - 1, Math.max(0, idx + d)), true); }
      if (e.key === 'Enter') { touched = true; onsettle?.(values[idx]); }
    },
  }, list);
  el.style.setProperty('--ws', size + 'px'); // custom properties need setProperty
  for (const ev of ['pointerdown', 'touchstart', 'wheel']) el.addEventListener(ev, e => { touched = true; if (!e.target.closest?.('.wi') || ev === 'wheel') gliding = null; }, { passive: true });
  const pos = () => horizontal ? el.scrollLeft : el.scrollTop;
  const paint = () => {
    const p = pos() / size;
    const lo = Math.max(0, Math.floor(p) - 6), hi = Math.min(items.length - 1, Math.ceil(p) + 6);
    for (let i = lo; i <= hi; i++) {
      const d = i - p, a = Math.abs(d), st = items[i].style;
      st.opacity = String(Math.max(horizontal ? 0.25 : 0.12, 1 - a * (horizontal ? 0.18 : 0.3)));
      st.transform = horizontal ? `scale(${Math.max(0.62, 1 - a * 0.14).toFixed(3)})`
        : `perspective(380px) rotateX(${(-d * 21).toFixed(1)}deg) scale(${Math.max(0.82, 1 - a * 0.05).toFixed(3)})`;
      items[i].classList.toggle('on', a < 0.5);
    }
  };
  const go = (i, smooth) => el.scrollTo({ [horizontal ? 'left' : 'top']: i * size, behavior: smooth && !reduceMotion() ? 'smooth' : 'auto' });
  const say = () => { el.setAttribute('aria-valuenow', String(values[idx] ?? '')); el.setAttribute('aria-valuetext', format(values[idx])); };
  el.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); });
    const i = Math.min(values.length - 1, Math.max(0, Math.round(pos() / size)));
    if (i !== idx) { idx = i; if (touched) tick(); say(); onchange?.(values[i]); }
    if (gliding != null) { if (idx === gliding) gliding = null; return; }
    if (touched) { clearTimeout(settleT); settleT = setTimeout(() => onsettle?.(values[idx]), 240); }
  }, { passive: true });
  say();
  // Centre the starting value once the wheel is on the page and has a size.
  let tries = 0;
  const place = () => {
    if (!el.isConnected || !el.clientWidth) { if (tries++ < 60) requestAnimationFrame(place); return; }
    if (horizontal) { const side = Math.max(0, (el.clientWidth - size) / 2); list.style.padding = `0 ${side}px`; }
    go(idx, false); paint();
  };
  requestAnimationFrame(place);
  if ('ResizeObserver' in window && horizontal) new ResizeObserver(() => { if (el.clientWidth) { list.style.padding = `0 ${Math.max(0, (el.clientWidth - size) / 2)}px`; go(idx, false); paint(); } }).observe(el);
  el.value = () => values[idx];
  el.set = v => { const i = values.indexOf(v); if (i >= 0) { idx = i; go(i, true); } };
  return el;
}

const range = (a, b, step = 1) => { const out = []; for (let x = a; x <= b + 1e-9; x += step) out.push(+x.toFixed(4)); return out; };
const two = n => String(n).padStart(2, '0');

/** Several wheels side by side under one highlight band, e.g. h : mm : ss. */
export function wheelGroup(parts, label) {
  return h('div', { class: 'wheel-group', role: 'group', 'aria-label': label }, ...parts);
}

/** A duration picker: hours, minutes and seconds. onchange(seconds). */
export function durationWheels(sec, onchange, { hours = 9 } = {}) {
  let H = Math.floor((sec || 0) / 3600), M = Math.floor(((sec || 0) % 3600) / 60), S = Math.round((sec || 0) % 60);
  const fire = () => onchange(H * 3600 + M * 60 + S);
  return wheelGroup([
    wheel({ values: range(0, hours), value: H, visible: 3, label: 'hours', onchange: v => { H = v; fire(); } }), h('span', { class: 'wsep' }, ':'),
    wheel({ values: range(0, 59), value: M, format: two, visible: 3, label: 'minutes', onchange: v => { M = v; fire(); } }), h('span', { class: 'wsep' }, ':'),
    wheel({ values: range(0, 59), value: S, format: two, visible: 3, label: 'seconds', onchange: v => { S = v; fire(); } }),
  ], 'time');
}

/** A distance picker: whole km and hundredths. onchange(metres). */
export function distanceWheels(m, onchange, { max = 50 } = {}) {
  let K = Math.floor((m || 0) / 1000), C = Math.round(((m || 0) % 1000) / 10);
  if (C === 100) { K++; C = 0; }
  const fire = () => onchange(K * 1000 + C * 10);
  return wheelGroup([
    wheel({ values: range(0, max), value: K, visible: 3, label: 'kilometres', onchange: v => { K = v; fire(); } }), h('span', { class: 'wsep' }, '.'),
    wheel({ values: range(0, 99), value: C, format: two, visible: 3, label: 'hundredths of a kilometre', onchange: v => { C = v; fire(); } }), h('span', { class: 'wsep unit' }, 'km'),
  ], 'distance');
}

/** A horizontal dial (1–10 ratings, pain): spin or tap, the centre one counts. */
export function dial(opts) {
  return h('div', { class: 'dial' + (opts.dark ? ' dark' : '') }, wheel({ ...opts, horizontal: true }), h('i', { class: 'dial-mark', 'aria-hidden': 'true' }));
}

/** One number wheel with a unit, e.g. resting heart rate. */
export function numberWheel(value, { min, max, step = 1, unit = '', label, onchange }) {
  return wheelGroup([wheel({ values: range(min, max, step), value, label, onchange }), unit ? h('span', { class: 'wsep unit' }, unit) : null], label);
}

// ---------------- rolling numbers ----------------
// Digits roll into place like a scoreboard. Non-digits (":", ".", "km") stay still.
export function roll(el, text) {
  text = String(text);
  if (reduceMotion() || !/\d/.test(text)) { el.textContent = text; return el; }
  el.textContent = '';
  el.classList.add('roll');
  el.setAttribute('aria-label', text);
  [...text].forEach((ch, i) => {
    if (!/\d/.test(ch)) { el.append(h('span', { class: 'rch', 'aria-hidden': 'true' }, ch)); return; }
    const strip = h('span', { class: 'rstrip' }, ...'0123456789'.split('').map(d => h('span', {}, d)));
    el.append(h('span', { class: 'rd', 'aria-hidden': 'true' }, strip));
    strip.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-+ch * 10}%)` }],
      { duration: 700 + i * 70, delay: 60, easing: 'cubic-bezier(.2,1.2,.3,1)', fill: 'forwards' });
  });
  return el;
}

// ---------------- reveal on scroll ----------------
// Sections below the fold rise in as they scroll into view (once).
let io = null;
export function revealBelowFold(root) {
  if (reduceMotion() || !('IntersectionObserver' in window)) return;
  io?.disconnect();
  io = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('shown'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  const vh = innerHeight;
  for (const el of root.querySelectorAll(':scope > .section, :scope > .card, :scope > .list, .tab-body > .section, .tab-body > .card')) {
    if (el.getBoundingClientRect().top > vh * 0.92) { el.classList.add('reveal'); io.observe(el); }
  }
}

// ---------------- page transitions ----------------
// Tabs slide sideways in tab order; You rises from its button; deeper pages push in.
export function pageTransition(kind, update) {
  if (reduceMotion() || !document.startViewTransition || document.visibilityState !== 'visible') { update(); return false; }
  document.documentElement.dataset.vt = kind;
  const t = document.startViewTransition(update);
  // A transition cut short by the next tap rejects these; that is normal, not an error.
  t.ready.catch(() => {}); t.updateCallbackDone?.catch(() => {});
  t.finished.catch(() => {}).then(() => { if (document.documentElement.dataset.vt === kind) delete document.documentElement.dataset.vt; });
  return true;
}
