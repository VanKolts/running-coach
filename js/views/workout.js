// The strength workout player: one exercise at a time, set by set, with a rest timer.
//
// Timing is kept as absolute end times, not ticks, so it stays right when the phone is
// locked or the app is in the background (timers pause there). In the iPhone app a
// notification is scheduled for the end of a rest when the app is left, and cancelled
// on return, so the Lock Screen says when to go again.

import { get, latestMetric } from '../store.js';
import { h, icon, toast } from '../ui.js';
import { native, call, haptic } from '../native.js';
import { STRENGTH } from '../learn.js';
import { noHops } from '../comeback.js';
import { soreFor } from '../ideas.js';
import { ymd } from '../util.js';
import { EXERCISES } from '../exercises.js';

export const REST_DEFAULT = 75;

// Which stage of the routine a strength session is: named in the app's own plans,
// otherwise by the plan week (1–2 bodyweight, 3–6 loaded, 7+ single-leg).
export function strengthStage(session, st = get()) {
  const label = session.parts?.[0]?.label || '';
  if (/Single-leg/.test(label)) return 2;
  if (/Loaded/.test(label)) return 1;
  if (/Bodyweight/.test(label)) return 0;
  const wk = st.plan?.weeks.find(w => w.sessions.some(x => x.id === session.id))?.n || 1;
  return wk <= 2 ? 0 : wk <= 6 ? 1 : 2;
}

// How the session's title trims the routine: '(light)' one set less, 'half the sets',
// '(2 sets)', 'Core only'.
function trim(title, sets) {
  if (/half/i.test(title)) return Math.max(1, Math.ceil(sets / 2));
  const n = title.match(/\((\d) sets?\)/);
  if (n) return Math.min(sets, +n[1]);
  if (/light/i.test(title)) return Math.max(1, sets - 1);
  return sets;
}

// '3 × 8–12' → { sets: 3, reps: '8–12', hold: null }; '2 × 20–30 s each side' → hold 30.
export function parseSets(text, title = '') {
  const m = String(text).match(/^(\d+)\s*×\s*(.+)$/);
  if (!m) return { sets: 2, reps: text, hold: null };
  const sets = trim(title, +m[1]);
  const reps = m[2].trim();
  const s = reps.match(/(\d+)(?:–(\d+))?\s*s\b/);
  return { sets, reps, hold: s ? +(s[2] || s[1]) : null };
}

export function workoutSteps(session, st = get()) {
  const p = st.profile || {};
  const stage = STRENGTH.stages[strengthStage(session, st)];
  const core = /core only/i.test(session.title);
  const mass = latestMetric('weight')?.value || p.weight || null;
  const step = p.dumbbellStep || 2;
  const noWeights = p.equipment === 'none';
  const hopsOut = p.softGround === false || noHops(st, session.date || ymd());
  // Exercises that load a sore spot wait until it settles.
  const sore = new Set(soreFor(st, session.date || ymd()).flatMap(q => q.out));
  return stage.exercises
    .filter(e => !sore.has(e.name))
    .filter(e => !hopsOut || !/hop|jump|bound|plyo/i.test(e.name))
    .filter(e => !core || /plank/i.test(e.name))
    .map(e => {
      const g = EXERCISES[e.name] || {};
      const kg = e.dumbbell && mass && !noWeights ? Math.max(step, Math.round(mass * e.dumbbell.startFraction / step) * step) : null;
      return { ...e, ...parseSets(e.sets, session.title), guide: g, kg, perHand: e.dumbbell?.perHand };
    });
}

// ---------- player ----------
// Spoken cues, so the phone can stay on the floor. On unless turned off in the player.
export const voiceOn = () => { try { return localStorage.getItem('rc-voice') !== 'off'; } catch { return true; } };
export function setVoice(on) {
  try { localStorage.setItem('rc-voice', on ? 'on' : 'off'); } catch {}
  if (on) say('Cues on.'); else window.speechSynthesis?.cancel();
}
export function say(text) {
  const sp = window.speechSynthesis;
  if (!sp || !text || !voiceOn() || document.hidden) return;
  sp.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB'; u.rate = 1.02;
  sp.speak(u);
}
// "8–10 each leg" → "8 to 10 reps, each leg"
const spokenReps = r => {
  const m = String(r || '').match(/^([\d–-]+)\s*(.*)$/);
  if (!m) return r || '';
  return `${m[1].replace(/[–-]/, ' to ')} reps${m[2] ? ', ' + m[2] : ''}`;
};
export function workCue(e, set) {
  return `${e.name}. Set ${set} of ${e.sets}. ${e.hold ? `Hold for ${e.hold} seconds. Tap start when you're in position.` : spokenReps(e.reps) + '.'}${e.kg ? ` ${e.kg} kilos${e.perHand ? ' in each hand' : ''}.` : ''}`;
}

export function startWorkout(session, { onFinish } = {}) {
  const list = workoutSteps(session);
  if (!list.length || document.querySelector('.workout')) return; // one at a time
  const t0 = Date.now();
  let ex = 0, set = 1, mode = 'work', endAt = 0, holdEnd = 0, rest = REST_DEFAULT, timer = null, lastBeep = 0, howOpen = false, quitAsk = false;

  const ov = h('div', { class: 'workout', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Strength workout' });
  document.body.append(ov);
  document.documentElement.classList.add('sheet-open');
  awake(true);
  // The elapsed clock ticks on its own, without redrawing the screen.
  const clk = setInterval(() => { const c = ov.querySelector('.wo-clock'); if (c && mode !== 'done') c.textContent = clock((Date.now() - t0) / 1000); }, 1000);

  const close = (finished) => {
    clearInterval(timer); clearInterval(clk);
    awake(false);
    if (native) { call('notify.cancel', { id: 'rest' }).catch(() => {}); call('activity.end').catch(() => {}); }
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('keydown', onKey);
    window.speechSynthesis?.cancel();
    ov.classList.add('leaving');
    setTimeout(() => { ov.remove(); if (!document.querySelector('.overlay')) document.documentElement.classList.remove('sheet-open'); }, 250);
    if (finished) onFinish?.({ mins: Math.round((Date.now() - t0) / 60000), sets: list.reduce((a, e) => a + e.sets, 0), start: t0, end: Date.now() });
  };

  // Leaving the app during a rest: ask the phone to say when it is over.
  const onVis = () => {
    if (!native) return;
    if (document.hidden && mode === 'rest') {
      const secs = Math.round((endAt - Date.now()) / 1000);
      const e = list[ex];
      if (secs >= 2) call('notify.at', { id: 'rest', seconds: secs, title: 'Rest over', body: `${e.name}: set ${set} of ${e.sets}` }).catch(() => {});
    } else if (!document.hidden) {
      call('notify.cancel', { id: 'rest' }).catch(() => {});
      draw();
    }
  };
  document.addEventListener('visibilitychange', onVis);
  const onKey = e => { if (e.key === 'Escape') { if (mode === 'done') close(true); else { quitAsk = !quitAsk; draw(); } } };
  document.addEventListener('keydown', onKey);

  const next = () => {
    const e = list[ex];
    haptic('success');
    if (set < e.sets) { set++; startRest(); return; }
    if (ex < list.length - 1) { ex++; set = 1; startRest(); return; }
    mode = 'done'; clearInterval(timer);
    say('Strength done. Nice work.');
    if (native) { call('notify.cancel', { id: 'rest' }).catch(() => {}); call('activity.end').catch(() => {}); }
    draw();
  };
  // The Lock Screen / Dynamic Island countdown (iPhone app only; quietly absent otherwise).
  const live = resting => {
    if (!native) return;
    const e = list[ex];
    call('activity.update', { title: 'Strength', next: `${e.name} \u00b7 set ${set} of ${e.sets}`, endsAt: resting ? endAt : Date.now(), resting }).catch(() => {});
  };
  const startRest = () => {
    mode = 'rest'; endAt = Date.now() + rest * 1000; lastBeep = 0; live(true); tick();
    const up = list[ex];
    say(`Rest, ${rest} seconds. ${set === 1 ? `Next: ${up.name}.` : `Then set ${set} of ${up.sets}.`}`);
  };
  const toWork = () => { mode = 'work'; live(false); clearInterval(timer); say(workCue(list[ex], set)); draw(); };
  const tick = () => {
    clearInterval(timer);
    timer = setInterval(() => {
      const left = Math.ceil(((mode === 'rest' ? endAt : holdEnd) - Date.now()) / 1000);
      if (mode === 'rest' || (mode === 'work' && holdEnd)) {
        if (left === 10 && lastBeep !== 10 && (mode === 'rest' ? rest : list[ex].hold) >= 25) { lastBeep = 10; say('Ten seconds.'); }
        if (left <= 3 && left > 0 && left !== lastBeep) { lastBeep = left; haptic('light'); }
        if (left <= 0) {
          if (mode === 'rest') { haptic('warning'); toWork(); return; }
          else { holdEnd = 0; next(); return; }
        }
      }
      draw();
    }, 250);
    draw();
  };

  function draw() {
    const e = list[ex], g = e.guide;
    const total = list.reduce((a, x) => a + x.sets, 0);
    const doneSets = list.slice(0, ex).reduce((a, x) => a + x.sets, 0) + set - 1;
    const quit = quitAsk ? h('div', { class: 'wo-quit' }, h('span', {}, 'End without ticking it off?'),
      h('button', { class: 'btn small danger', type: 'button', onclick: () => close(false) }, 'End'),
      h('button', { class: 'btn small secondary', type: 'button', onclick: () => { quitAsk = false; draw(); } }, 'Keep going')) : null;
    const bar = h('div', { class: 'wo-progress' }, h('i', { style: { width: (mode === 'done' ? 100 : doneSets / total * 100) + '%' } }));
    const top = h('div', { class: 'wo-top' },
      h('button', { class: 'btn plain', type: 'button', onclick: () => { if (mode === 'done') close(true); else { quitAsk = true; draw(); } } }, mode === 'done' ? 'Close' : 'End'),
      h('span', {}, mode === 'done' ? 'Finished' : `${ex + 1} of ${list.length}`),
      h('span', { class: 'wo-right' },
        window.speechSynthesis ? h('button', { class: 'icon-btn wo-voice', type: 'button', 'aria-pressed': String(voiceOn()), 'aria-label': 'Spoken cues', onclick: () => {
          const on = !voiceOn();
          try { localStorage.setItem('rc-voice', on ? 'on' : 'off'); } catch {}
          if (on) say('Cues on.'); else window.speechSynthesis.cancel();
          draw();
        } }, icon(voiceOn() ? 'speaker' : 'mute')) : null,
        h('span', { class: 'wo-clock' }, clock((Date.now() - t0) / 1000))));

    if (mode === 'done') {
      ov.replaceChildren(top, quit || bar, h('div', { class: 'wo-body wo-done' },
        h('div', { class: 'wo-big-icon' }, icon('check')),
        h('h2', {}, 'Strength done'),
        h('p', { class: 'muted' }, `${list.length} exercises, ${total} sets in ${Math.max(1, Math.round((Date.now() - t0) / 60000))} min.`),
        h('p', { class: 'small muted' }, 'Next time: if every set ended with 2–3 reps to spare, add reps, then weight.'),
        h('button', { class: 'btn block', type: 'button', onclick: () => close(true) }, 'Save and close')));
      return;
    }

    if (mode === 'rest') {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      const up = list[ex];
      const frac = left / rest;
      ov.replaceChildren(top, quit || bar, h('div', { class: 'wo-body wo-rest' },
        h('div', { class: 'kicker' }, 'Rest'),
        ring(frac, clock(left)),
        h('div', { class: 'wo-adjust' },
          h('button', { class: 'btn secondary small', type: 'button', onclick: () => { endAt -= 15000; rest = Math.max(30, rest - 15); live(true); draw(); } }, '−15 s'),
          h('button', { class: 'btn secondary small', type: 'button', onclick: () => { endAt += 15000; rest = Math.min(240, rest + 15); live(true); draw(); } }, '+15 s')),
        h('div', { class: 'wo-next' }, h('span', {}, 'Up next'), h('b', {}, up.name), h('span', {}, `Set ${set} of ${up.sets} · ${up.reps}${up.kg ? ` · ${up.kg} kg${up.perHand ? ' each' : ''}` : ''}`)),
        h('button', { class: 'btn block', type: 'button', onclick: toWork }, 'Skip rest')));
      return;
    }

    // Work
    const holding = holdEnd > 0;
    const holdLeft = holding ? Math.max(0, Math.ceil((holdEnd - Date.now()) / 1000)) : e.hold;
    const how = h('details', { class: 'wo-how', open: howOpen, ontoggle: ev => { howOpen = ev.target.open; } }, h('summary', {}, 'How to do it'),
      g.setup ? h('p', {}, g.setup) : null,
      g.steps?.length ? h('ol', {}, ...g.steps.map(x => h('li', {}, x))) : null,
      g.mistakes?.length ? h('div', { class: 'wo-avoid' }, h('b', {}, 'Avoid'), h('ul', {}, ...g.mistakes.map(x => h('li', {}, x)))) : null,
      g.easier || g.harder ? h('p', { class: 'small muted' }, [g.easier && `Easier: ${g.easier}`, g.harder && `Harder: ${g.harder}`].filter(Boolean).join(' ')) : null);
    ov.replaceChildren(top, quit || bar, h('div', { class: 'wo-body' },
      h('div', { class: 'kicker' }, g.muscles || 'Strength'),
      h('h2', { class: 'wo-name' }, e.name),
      h('div', { class: 'wo-set' }, h('b', {}, `Set ${set}`), h('span', {}, ` of ${e.sets}`)),
      e.hold ? ring(holding ? holdLeft / e.hold : 1, clock(holdLeft)) : h('div', { class: 'wo-reps' }, h('b', {}, e.reps.replace(/ each (leg|side)/, '')), h('span', {}, /each (leg|side)/.test(e.reps) ? `reps, each ${e.reps.match(/each (leg|side)/)[1]}` : 'reps')),
      e.kg ? h('div', { class: 'wo-kg' }, icon('dumbbell'), `${e.kg} kg${e.perHand ? ' in each hand' : ''}`) : null,
      g.tempo && !e.hold && g.tempo.down ? h('div', { class: 'wo-tempo' }, `Lower for ${g.tempo.down} s${g.tempo.pause ? `, pause ${g.tempo.pause} s` : ''}, up in ${g.tempo.up} s`) : null,
      e.cue ? h('p', { class: 'wo-cue' }, e.cue) : null,
      how,
      e.hold && !holding
        ? h('button', { class: 'btn block', type: 'button', onclick: () => { holdEnd = Date.now() + e.hold * 1000; lastBeep = 0; haptic('medium'); say('Go.'); tick(); } }, icon('play'), `Start ${e.hold} s hold`)
        : e.hold ? h('button', { class: 'btn block secondary', type: 'button', onclick: () => { holdEnd = 0; next(); } }, 'Done early')
        : h('button', { class: 'btn block', type: 'button', onclick: next }, icon('check'), set < e.sets || ex < list.length - 1 ? 'Set done' : 'Finish')));
  }

  draw();
  say(workCue(list[0], 1));
  ov.querySelector('.wo-body .btn.block')?.focus({ preventScroll: true });
}

export const clock = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function ring(frac, text) {
  const R = 88, C = 2 * Math.PI * R;
  const svg = `<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="${R}" class="wo-ring-bg"/><circle cx="100" cy="100" r="${R}" class="wo-ring-fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.max(0, Math.min(1, frac)))}" transform="rotate(-90 100 100)"/></svg>`;
  const el = h('div', { class: 'wo-ring', role: 'timer', 'aria-label': text });
  el.innerHTML = svg;
  el.append(h('b', {}, text));
  return el;
}

let wakeLock = null;
export function awake(on) {
  if (native) { call('screen.awake', { on }).catch(() => {}); return; }
  if (on && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { wakeLock = l; }, () => {});
  else if (!on) { wakeLock?.release?.(); wakeLock = null; }
}
