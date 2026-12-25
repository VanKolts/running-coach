// Motion and touch: wheel pickers (the spinning kind), a horizontal dial, rolling
// numbers, reveal-on-scroll, a sliding pill for segmented controls and page
// transitions. Everything checks reduceMotion() and still works without animation.

import { h, reduceMotion } from './ui.js';
import { haptic } from './native.js';

// ---------------- wheel picker ----------------
// A scroll-snap list that spins like a slot reel: the centre row is the value, rows
// tilt away on a cylinder, each new row ticks with a light haptic.
let lastTick = 0;
const tick = () => { const t = performance.now(); if (t - lastTick > 40) { lastTick = t; haptic('tick'); } };

export function wheel({ values, value, format = String, itemClass, onchange, onsettle, label = '', horizontal = false, size, visible = 5, className = '' }) {
  size = size || (horizontal ? 48 : 38);
  let idx = values.indexOf(value);
  if (idx < 0) idx = value == null ? 0 : values.reduce((b, v, i) => v != null && Math.abs(v - value) < Math.abs((values[b] ?? 1e9) - value) ? i : b, 0);
  let settleT = null, raf = 0, touched = false, gliding = null;
  const items = values.map((v, i) => h('div', { class: 'wi' + (itemClass ? ' ' + itemClass(v) : ''), onclick: () => {
    touched = true;
    // A tap picks that number now; the glide to it must not pick the ones it passes.
    haptic('tick'); onsettle?.(values[i]);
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
    if (horizontal) { const w = Math.min(el.clientWidth, innerWidth); list.style.padding = `0 ${Math.max(0, (w - size) / 2)}px`; }
    go(idx, false); paint();
  };
  requestAnimationFrame(place);
  // Re-centre when the dial's own box changes size (the box, not its contents, sets it).
  let lastW = 0;
  if ('ResizeObserver' in window && horizontal) new ResizeObserver(() => {
    const w = el.parentElement?.clientWidth || el.clientWidth;
    if (!w || Math.abs(w - lastW) < 1) return;
    lastW = w; list.style.padding = `0 ${Math.max(0, (Math.min(w, innerWidth) - size) / 2)}px`; go(idx, false); paint();
  }).observe(el.parentElement || el);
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

// ---------------- a dot that runs along a path ----------------
// Moves `dot` (an SVG circle) along `path` over `ms`, the line drawing in behind it.
export function runAlong(path, dot, { ms = 1800, line = path, delay = 0 } = {}) {
  const L = path.getTotalLength?.() || 0;
  if (!L) return;
  const end = path.getPointAtLength(L);
  if (reduceMotion()) { dot.setAttribute('cx', end.x); dot.setAttribute('cy', end.y); return; }
  line.style.strokeDasharray = L; line.style.strokeDashoffset = L;
  const t0 = performance.now() + delay;
  const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const step = now => {
    const k = Math.max(0, Math.min(1, (now - t0) / ms)), e = ease(k);
    const p = path.getPointAtLength(L * e);
    dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
    line.style.strokeDashoffset = String(L * (1 - e));
    if (k < 1 && dot.isConnected) requestAnimationFrame(step);
    else { line.style.strokeDasharray = ''; line.style.strokeDashoffset = ''; dot.classList.add('arrived'); }
  };
  dot.classList.remove('arrived');
  requestAnimationFrame(step);
}

// ---------------- confetti ----------------
// Paper pieces fall from the top of the screen, turning as they go.
const CONF = ['#ee7448', '#2c9a52', '#1d6fe0', '#f2b705', '#e2477a', '#7b5cff'];
export function confetti({ n = 70, ms = 2400 } = {}) {
  if (reduceMotion()) return;
  const W = innerWidth, H = innerHeight;
  for (let i = 0; i < n; i++) {
    const w = 6 + Math.random() * 6, x = Math.random() * W, drift = (Math.random() - .5) * 160;
    const p = h('i', { class: 'confetti', style: { left: x + 'px', width: w + 'px', height: w * (0.4 + Math.random() * 0.5) + 'px', background: CONF[i % CONF.length], borderRadius: Math.random() < .3 ? '50%' : '2px' } });
    document.body.append(p);
    const spin = (Math.random() < .5 ? -1 : 1) * (360 + Math.random() * 540);
    p.animate([
      { transform: `translate(0, -20px) rotate(0) rotateY(0)`, opacity: 1 },
      { transform: `translate(${drift}px, ${H * 0.6}px) rotate(${spin / 2}deg) rotateY(540deg)`, opacity: 1, offset: .7 },
      { transform: `translate(${drift * 1.3}px, ${H + 40}px) rotate(${spin}deg) rotateY(900deg)`, opacity: 0 },
    ], { duration: ms * (0.7 + Math.random() * 0.6), delay: Math.random() * 400, easing: 'cubic-bezier(.2,.6,.4,1)' }).finished.then(() => p.remove(), () => p.remove());
  }
}

// ---------------- swipe between the parts of a page ----------------
// The content follows a sideways swipe; let go past a third and the next part slides in.
export function swipeParts(holder, order, current, go) {
  if (!('ontouchstart' in window) && !navigator.maxTouchPoints) return;
  let s = null;
  holder.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || e.target.closest('.scroller, .wheel, .cmap-scroll, .chart, input, textarea, select, .filter-chips, [data-noswipe]')) { s = null; return; }
    s = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, on: false, t: performance.now() };
  }, { passive: true });
  holder.addEventListener('touchmove', e => {
    if (!s) return;
    const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
    if (!s.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { s = null; return; } if (Math.abs(dx) > 12) s.on = true; else return; }
    const i = order.indexOf(current());
    const edge = (dx > 0 && i === 0) || (dx < 0 && i === order.length - 1);
    s.dx = edge ? dx * 0.25 : dx; // resist at the ends
    holder.style.transition = 'none';
    holder.style.transform = `translateX(${s.dx}px)`;
    holder.style.opacity = String(1 - Math.min(.5, Math.abs(s.dx) / 600));
  }, { passive: true });
  const end = () => {
    if (!s || !s.on) { s = null; return; }
    const { dx, t } = s; s = null;
    const i = order.indexOf(current());
    const fast = Math.abs(dx) / Math.max(1, performance.now() - t) > 0.5;
    const j = (Math.abs(dx) > holder.clientWidth / 3 || (fast && Math.abs(dx) > 40)) ? i + (dx < 0 ? 1 : -1) : i;
    holder.style.transition = '';
    if (j === i || j < 0 || j >= order.length) { holder.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,1.35,.45,1)' }); holder.style.transform = ''; holder.style.opacity = ''; return; }
    const dir = dx < 0 ? -1 : 1;
    holder.animate([{ transform: `translateX(${dx}px)`, opacity: 1 - Math.min(.5, Math.abs(dx) / 600) }, { transform: `translateX(${dir * holder.clientWidth * 0.6}px)`, opacity: 0 }], { duration: 160, easing: 'ease-in' })
      .finished.then(() => {
        holder.style.transform = ''; holder.style.opacity = '';
        go(order[j]);
        holder.animate([{ transform: `translateX(${-dir * holder.clientWidth * 0.4}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' });
      }, () => {});
  };
  holder.addEventListener('touchend', end, { passive: true });
  holder.addEventListener('touchcancel', end, { passive: true });
}

// ---------------- folding sections open and shut ----------------
// The box eases to its new height while what's inside fades and slides in a beat
// later, one row after another; shutting runs the same way back. A second tap
// mid-way turns it round from where it is.
const FOLD = new WeakMap();
export function fold(body, open, { onDone } = {}) {
  const prev = FOLD.get(body);
  const from = body.hidden ? 0 : body.getBoundingClientRect().height;
  prev?.forEach(a => a.cancel());
  if (reduceMotion()) { body.hidden = !open; onDone?.(); return; }
  body.hidden = false;
  body.style.overflow = 'hidden';
  const to = open ? body.scrollHeight : 0;
  const ms = Math.max(320, Math.min(620, 300 + Math.abs(to - from) * 0.35));
  const kids = [...body.children].slice(0, 14);
  const anims = [body.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: ms, easing: open ? 'cubic-bezier(.25, 1, .3, 1)' : 'cubic-bezier(.4, 0, .2, 1)' })];
  if (open) kids.forEach((k, i) => anims.push(k.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }],
    { duration: 380, delay: 70 + i * 45, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' })));
  else kids.forEach((k, i) => anims.push(k.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-6px)' }],
    { duration: 200, delay: Math.max(0, (kids.length - 1 - i)) * 15, easing: 'ease-in', fill: 'forwards' })));
  FOLD.set(body, anims);
  anims[0].finished.then(() => {
    FOLD.delete(body);
    body.style.overflow = '';
    if (!open) { body.hidden = true; anims.forEach(a => a.cancel()); }
    onDone?.();
  }, () => {});
}

// <details> boxes (the "why" notes) fold the same way instead of snapping.
document.addEventListener('click', e => {
  const sum = e.target.closest?.('details.week-notes > summary, details.rules > summary, details.more-detail > summary');
  if (!sum || reduceMotion()) return;
  const d = sum.parentElement;
  let body = d.querySelector(':scope > .fold-body');
  if (!body) { body = h('div', { class: 'fold-body' }); body.append(...[...d.childNodes].filter(n => n !== sum)); d.append(body); }
  e.preventDefault();
  if (d.open && !d.classList.contains('closing')) {
    d.classList.add('closing');
    fold(body, false, { onDone: () => { d.open = false; d.classList.remove('closing'); body.hidden = false; } });
  } else { d.classList.remove('closing'); d.open = true; fold(body, true); }
});

// A number that flips like a station departure board when it changes. The last value
// shown is kept under key, so the flip plays once, the first time the new number is seen
// (e.g. the race countdown going from 143 to 142 days).
export function flipNumber(n, key) {
  const now = String(n), was = localStorage.getItem(key);
  const el = h('span', { class: 'flip', 'aria-label': now });
  const old = was && was !== now ? was.padStart(now.length, ' ') : null;
  [...now].forEach((ch, i) => {
    const d = h('span', { class: 'flip-d', 'aria-hidden': 'true' }, ch);
    if (old && old[i] !== ch && !reduceMotion()) {
      d.dataset.old = old[i].trim();
      d.animate([{ transform: 'rotateX(90deg)', opacity: 0.2 }, { transform: 'rotateX(-12deg)', opacity: 1, offset: 0.75 }, { transform: 'rotateX(0)' }],
        { duration: 520, delay: 250 + i * 110, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    }
    el.append(d);
  });
  localStorage.setItem(key, now);
  return el;
}

// ---------------- presses ----------------
// One press for everything you can tap, the way iOS does it: it sinks the moment your
// finger lands (not on lift), stays down at least a beat so a quick tap still shows, and
// springs back with a small overshoot. Bigger things sink less, so a full-width row and
// a small button move by about the same few pixels. Starting to scroll lets go at once.
// It uses the `scale` property, so it never fights an element's own transform.
const PRESSABLE = 'button, a[href], [role=button], summary, label.row, .scard, .htile, .stat-card';
const NO_PRESS = '.wi, .wheel, .dial, input, textarea, select, [disabled], [aria-disabled=true], .no-press, .scrub-host';
let press = null;
const pressScale = el => { const r = el.getBoundingClientRect(); return 1 - Math.min(0.06, 6 / Math.max(40, Math.min(r.width, r.height * 3))); };

function letGo(cancelled) {
  if (!press) return;
  const { el, down, t, s } = press;
  press = null;
  const wait = cancelled ? 0 : Math.max(0, 110 - (performance.now() - t));
  setTimeout(() => {
    if (!el.isConnected) return;
    el.animate([{ scale: String(s) }, { scale: String(1 + (1 - s) * 0.22), offset: 0.42 }, { scale: '1' }],
      { duration: cancelled ? 260 : 460, easing: 'cubic-bezier(.25, .8, .35, 1)' });
    down.cancel();
  }, wait);
}

document.addEventListener('pointerdown', e => {
  if (e.button !== 0 || reduceMotion()) return;
  const el = e.target.closest?.(PRESSABLE);
  if (!el || e.target.closest(NO_PRESS) || el.matches(NO_PRESS)) return;
  letGo(true);
  const s = pressScale(el);
  const down = el.animate([{ scale: '1' }, { scale: String(s) }], { duration: 120, easing: 'cubic-bezier(.2, .9, .3, 1)', fill: 'forwards' });
  press = { el, down, t: performance.now(), s, x: e.clientX, y: e.clientY };
}, { passive: true, capture: true });
document.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) letGo(true); }, { passive: true, capture: true });
document.addEventListener('pointerup', () => letGo(false), { passive: true, capture: true });
document.addEventListener('pointercancel', () => letGo(true), { passive: true, capture: true });
document.addEventListener('scroll', () => letGo(true), { passive: true, capture: true });
