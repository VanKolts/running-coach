// Warm-up drills: a timed, spoken routine for the gap between the easy jog and the
// fast part of a session. It moves on by itself, so the phone can stay in a pocket.
//
// Why moving drills and not held stretches: dynamic warm-ups improve sprint, jump and
// running performance, while long static holds just before can blunt them a little
// (Behm & Chaouachi 2011, Eur J Appl Physiol 111:2633; Fradkin et al. 2010, J Strength
// Cond Res 24:140). Structured warm-ups cut injuries in young athletes by about a third
// across sports (Emery et al. 2015, Br J Sports Med 49:865); running-only trials are
// few, so the app says "linked to", not "prevents". Strides finish it, as in most
// coaching plans: short, fast but relaxed, full recovery.
import { h, icon, list, row, section, sheet } from '../ui.js';
import { haptic } from '../native.js';
import { clock, ring, awake, say, voiceOn, setVoice } from './workout.js';

const READY = 5; // seconds to get into position between steps

export const DRILLS = [
  { name: 'Leg swings, front to back', secs: 40, half: 'Other leg.', cue: 'Hold something steady. Swing one leg loosely, a little higher each time.', kind: 'Hips' },
  { name: 'Leg swings, side to side', secs: 40, half: 'Other leg.', cue: 'Face the support. Swing across your body and out, staying tall.', kind: 'Hips' },
  { name: 'Walking lunges with a twist', secs: 40, cue: 'Long step, back knee towards the ground, turn your chest over the front leg.', kind: 'Legs and back' },
  { name: 'High knees', secs: 30, cue: 'Quick, light steps on the balls of your feet. Knees to hip height, arms driving.', kind: 'Running form' },
  { name: 'Butt kicks', secs: 30, cue: 'Heels flick up towards your bum. Quick and light, body upright.', kind: 'Running form' },
  { name: 'A-skips', secs: 30, cue: 'Skip with one knee driving up and the other foot landing under your hip.', kind: 'Running form' },
  { name: 'Side steps, crossing over', secs: 30, half: 'Change direction.', cue: 'Move sideways, the back foot crossing in front then behind. Turn your hips, keep your shoulders square.', kind: 'Coordination' },
];
const STRIDES = 4, STRIDE_S = 20, WALK_S = 40;

export function warmupSteps() {
  const out = DRILLS.map(d => ({ ...d }));
  for (let i = 1; i <= STRIDES; i++) {
    out.push({ name: `Stride ${i} of ${STRIDES}`, secs: STRIDE_S, kind: 'Strides', cue: i === 1 ? 'Build to fast but relaxed, about the speed you could hold for a mile. Ease off before it gets hard.' : 'Smooth and fast. Relaxed face and shoulders.', stride: true });
    if (i < STRIDES) out.push({ name: 'Walk back', secs: WALK_S, kind: 'Recovery', cue: 'Walk or jog slowly back. Breathe right down before the next one.', walk: true });
  }
  return out;
}
export const warmupMins = () => Math.round((warmupSteps().reduce((a, s) => a + s.secs + READY, 0)) / 60);

/** A sheet that says what is in it and why, with a Start button. */
export function warmupSheet() {
  sheet('Warm-up drills', s => h('div', {},
    h('p', {}, `About ${warmupMins()} minutes, after your easy jog and before the fast part. The phone counts each drill and says when to move on.`),
    h('button', { class: 'btn block', type: 'button', style: { margin: '4px 0 14px' }, onclick: () => { s.close(); startWarmup(); } }, icon('play'), 'Start the drills'),
    section('Drills', list(...DRILLS.map(d => row({ title: d.name, meta: d.cue, val: `${d.secs} s` })),
      row({ title: `Strides × ${STRIDES}`, meta: `${STRIDE_S} s fast but relaxed, ${WALK_S} s walk back`, val: `${STRIDES * STRIDE_S + (STRIDES - 1) * WALK_S} s` }))),
    h('p', { class: 'foot' }, 'Moving drills, not long held stretches: they make the first fast minutes feel easier, and warm-ups like this are linked to fewer injuries in young athletes. Skip the strides on a sore day.')));
}

export function startWarmup({ onFinish } = {}) {
  if (document.querySelector('.workout')) return; // one player at a time
  const steps = warmupSteps();
  const t0 = Date.now();
  let i = 0, phase = 'ready', endAt = Date.now() + READY * 1000, paused = 0, timer = null, halfSaid = false, lastBeep = 0, quitAsk = false;

  const ov = h('div', { class: 'workout warmup', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Warm-up drills' });
  document.body.append(ov);
  document.documentElement.classList.add('sheet-open');
  awake(true);

  const close = finished => {
    clearInterval(timer);
    awake(false);
    document.removeEventListener('keydown', onKey);
    window.speechSynthesis?.cancel();
    ov.classList.add('leaving');
    setTimeout(() => { ov.remove(); if (!document.querySelector('.overlay')) document.documentElement.classList.remove('sheet-open'); }, 250);
    if (finished) onFinish?.();
  };
  const onKey = e => { if (e.key === 'Escape') { if (phase === 'done') close(true); else { quitAsk = !quitAsk; draw(); } } };
  document.addEventListener('keydown', onKey);

  const begin = () => {
    const st = steps[i];
    phase = 'go'; endAt = Date.now() + st.secs * 1000; halfSaid = false; lastBeep = 0;
    haptic('medium');
    say(st.stride ? 'Go. Build it up.' : st.walk ? 'Walk back.' : 'Go.');
    draw();
  };
  const ready = () => {
    phase = 'ready'; endAt = Date.now() + READY * 1000; lastBeep = 0;
    const st = steps[i];
    say(`${st.name}. ${st.secs} seconds.`);
    draw();
  };
  const advance = () => {
    if (i < steps.length - 1) { i++; haptic('success'); steps[i].walk ? begin() : ready(); return; }
    phase = 'done'; clearInterval(timer);
    haptic('success'); say('Warm-up done. You are ready for the fast part.');
    draw();
  };
  const pause = () => {
    if (paused) { endAt += Date.now() - paused; paused = 0; haptic('light'); }
    else { paused = Date.now(); window.speechSynthesis?.cancel(); }
    draw();
  };

  timer = setInterval(() => {
    if (paused || phase === 'done') return;
    const st = steps[i];
    const left = Math.ceil((endAt - Date.now()) / 1000);
    if (phase === 'go' && st.half && !halfSaid && left <= st.secs / 2) { halfSaid = true; haptic('light'); say(st.half); }
    if (left <= 3 && left > 0 && left !== lastBeep) { lastBeep = left; haptic('light'); }
    if (left <= 0) { phase === 'ready' ? begin() : advance(); return; }
    const c = ov.querySelector('.wo-ring b'); if (c) c.textContent = clock(left);
    const fg = ov.querySelector('.wo-ring-fg');
    if (fg) { const C = 2 * Math.PI * 88, total = phase === 'ready' ? READY : st.secs; fg.setAttribute('stroke-dashoffset', C * (1 - Math.max(0, left / total))); }
  }, 250);

  function draw() {
    const top = h('div', { class: 'wo-top' },
      h('button', { class: 'btn plain', type: 'button', onclick: () => { if (phase === 'done') close(true); else { quitAsk = true; draw(); } } }, phase === 'done' ? 'Close' : 'End'),
      h('span', {}, phase === 'done' ? 'Finished' : `${i + 1} of ${steps.length}`),
      h('span', { class: 'wo-right' },
        window.speechSynthesis ? h('button', { class: 'icon-btn wo-voice', type: 'button', 'aria-pressed': String(voiceOn()), 'aria-label': 'Spoken cues', onclick: () => { setVoice(!voiceOn()); draw(); } }, icon(voiceOn() ? 'speaker' : 'mute')) : null,
        h('span', { class: 'wo-clock' }, clock((Date.now() - t0) / 1000))));
    const quit = quitAsk ? h('div', { class: 'wo-quit' }, h('span', {}, 'Stop the warm-up?'),
      h('button', { class: 'btn small danger', type: 'button', onclick: () => close(false) }, 'Stop'),
      h('button', { class: 'btn small secondary', type: 'button', onclick: () => { quitAsk = false; draw(); } }, 'Keep going')) : null;
    const bar = h('div', { class: 'wo-progress' }, h('i', { style: { width: (phase === 'done' ? 100 : i / steps.length * 100) + '%' } }));

    if (phase === 'done') {
      ov.replaceChildren(top, quit || bar, h('div', { class: 'wo-body wo-done' },
        h('div', { class: 'wo-big-icon' }, icon('check')),
        h('h2', {}, 'Warmed up'),
        h('p', { class: 'muted' }, `${DRILLS.length} drills and ${STRIDES} strides in ${Math.max(1, Math.round((Date.now() - t0) / 60000))} min. Start the fast part within 5 minutes, before you cool down.`),
        h('button', { class: 'btn block', type: 'button', onclick: () => close(true) }, 'Close')));
      return;
    }
    const st = steps[i], nx = steps[i + 1];
    ov.classList.toggle('stride', !!st.stride && phase === 'go');
    ov.classList.toggle('ready', phase === 'ready');
    const left = Math.max(0, Math.ceil((endAt - (paused || Date.now())) / 1000));
    const total = phase === 'ready' ? READY : st.secs;
    ov.replaceChildren(top, quit || bar, h('div', { class: 'wo-body' },
      h('div', { class: 'kicker' }, phase === 'ready' ? 'Get ready' : st.kind),
      h('h2', { class: 'wo-name' }, st.name),
      ring(left / total, clock(left)),
      h('p', { class: 'wo-cue' }, st.cue),
      st.half ? h('p', { class: 'small muted' }, `Halfway: ${st.half.toLowerCase().replace(/\.$/, '')}.`) : null,
      nx ? h('div', { class: 'wo-next' }, h('span', {}, 'Then'), h('b', {}, nx.name), h('span', {}, `${nx.secs} s`)) : null,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn secondary', type: 'button', onclick: pause }, icon(paused ? 'play' : 'pause'), paused ? 'Resume' : 'Pause'),
        h('button', { class: 'btn', type: 'button', onclick: () => { paused = 0; phase === 'ready' ? begin() : advance(); } }, phase === 'ready' ? 'Start now' : 'Next'))));
  }

  ready();
  ov.querySelector('.wo-body .btn')?.focus({ preventScroll: true });
}
