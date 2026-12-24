// After a run: a short review, a few taps, card by card (like Strava's "how did it go").
// 1. Was it one of your planned runs? (and, if it was short: was it lighter on purpose?)
// 2. How hard did it feel? (the 1–10 dial)
// 3. Legs and any pain in one spot (pain becomes a niggle, as in the check-in)
// 4. A note. Saved on the run as run.review, so the prompt doesn't come back.

import { get, update } from '../store.js';
import { h, section, sheet, toast, chips, seg, icon, burst, row, list, tile } from '../ui.js';
import { findSession, completes, allSessions } from '../plan.js';
import { haptic } from '../native.js';
import { RPE_WORDS } from '../effort.js';
import { isOn } from '../features.js';
import { LIGHT_WHY, lightWord, makeLighter } from './lighter.js';
import { rpeDial, routeSvg } from './common.js';
import { dial } from '../motion.js';
import { fmtDate, fmtTime, fmtKm, fmtPace, ymd, addDays, daysBetween, uuid } from '../util.js';

const LEGS = [['fresh', 'Fresh'], ['fine', 'Fine'], ['heavy', 'Heavy'], ['sore', 'Sore']];

/** The newest run from the last two days that hasn't been reviewed or waved off. */
export function toReview(st, today = ymd()) {
  if (!isOn('postrun', st)) return null;
  return (st.runs || []).find(r => !r.review && !r.reviewLater && r.date <= today && daysBetween(r.date, today) <= 1) || null;
}

/** Sessions the run could have been: this one, or any open one within 3 days. */
export function planChoices(st, run) {
  return allSessions(st.plan).filter(s => !s.noRun && (s.runId === run.id || (!s.runId && !s.skipped && Math.abs(daysBetween(run.date, s.date)) <= 3)))
    .sort((a, b) => Math.abs(daysBetween(run.date, a.date)) - Math.abs(daysBetween(run.date, b.date)) || a.date.localeCompare(b.date)).slice(0, 5);
}

/** Link a run to a planned session (or to none), judging it against that session. Inside update. */
export function linkRun(x, runId, sessionId) {
  const run = x.runs.find(r => r.id === runId);
  if (!run) return null;
  for (const w of x.plan?.weeks || []) for (const se of w.sessions) if (se.runId === run.id && se.id !== sessionId) { se.runId = null; se.done = false; se.partial = false; }
  if (!sessionId) { run.sessionId = null; return null; }
  const f = findSession(x.plan, sessionId);
  if (!f) return null;
  const se = f.session;
  se.runId = run.id; run.sessionId = se.id;
  se.done = completes(run, se); se.partial = !se.done; se.skipped = false;
  return se;
}

/** A run that fell short counts as a lighter run of its own length. Inside update. */
export function countAsLighter(x, runId, sessionId, why) {
  const run = x.runs.find(r => r.id === runId);
  const f = findSession(x.plan, sessionId);
  if (!run || !f) return false;
  if (f.session.runId !== run.id) linkRun(x, runId, sessionId);
  const mins = Math.max(5, Math.floor((run.duration || 0) / 60));
  makeLighter(x, f.session, mins, why);
  f.session.done = true; f.session.partial = false;
  return true;
}

export function reviewSheet(runId) {
  let step = 0, why = null;
  const f = { legs: null, spot: false, where: '', pain: 2, worse: false, note: '' };
  const STEPS = 4;
  sheet('How did it go?', s => {
    const st = get();
    const run = st.runs.find(r => r.id === runId);
    if (!run) return h('p', { class: 'muted' }, 'This run was deleted.');
    const pace = run.distance ? run.duration / (run.distance / 1000) : null;
    const dots = h('div', { class: 'pr-dots', 'aria-label': `step ${step + 1} of ${STEPS}` }, ...Array.from({ length: STEPS }, (_, i) => h('i', { class: i === step ? 'on' : i < step ? 'past' : '' })));
    const next = (label = 'Next') => h('div', { class: 'btn-row' },
      step ? h('button', { class: 'btn secondary', type: 'button', onclick: () => { step--; s.step(-1); } }, 'Back') : null,
      h('button', { class: 'btn block', type: 'button', onclick: () => { step++; s.step(1); } }, label));
    const summary = h('div', { class: 'pr-head' },
      run.route?.length > 5 ? h('div', { class: 'pr-route' }, routeSvg(run.route)) : null,
      h('div', { class: 'pr-when' }, `${fmtDate(run.date, { day: true })}${run.start ? ' · ' + run.start.slice(11, 16) : ''}`),
      h('div', { class: 'pr-stats' },
        run.distance ? h('div', {}, h('b', {}, (run.distance / 1000).toFixed(2)), h('span', {}, 'km')) : null,
        h('div', {}, h('b', {}, fmtTime(run.duration)), h('span', {}, 'time')),
        pace ? h('div', {}, h('b', {}, fmtPace(pace, false)), h('span', {}, 'per km')) : null,
        run.avgHR ? h('div', {}, h('b', {}, String(run.avgHR)), h('span', {}, 'bpm')) : null));

    // ---- 1. the plan ----
    if (step === 0) {
      const opts = planChoices(st, run);
      const linked = run.sessionId ? findSession(st.plan, run.sessionId)?.session : null;
      const mins = Math.round((run.duration || 0) / 60);
      const short = linked && !linked.done && linked.partial;
      const pick = id => { update(x => linkRun(x, run.id, id)); haptic('selection'); why = null; s.refresh(); };
      return h('div', {}, summary, dots,
        h('h3', { class: 'pr-q' }, 'Was this one of your planned runs?'),
        opts.length || linked ? h('div', { class: 'pr-choices' },
          ...opts.map(o => h('button', { class: 'choice' + (run.sessionId === o.id ? ' on' : ''), type: 'button', 'aria-pressed': String(run.sessionId === o.id), onclick: () => pick(o.id) },
            h('b', {}, o.title), h('span', {}, `${o.date === run.date ? 'Same day' : fmtDate(o.date, { day: true })}${o.mins ? ` · ${o.mins} min planned` : ''}`))),
          h('button', { class: 'choice' + (!run.sessionId ? ' on' : ''), type: 'button', 'aria-pressed': String(!run.sessionId), onclick: () => pick(null) },
            h('b', {}, 'Not a planned run'), h('span', {}, 'An extra run: it counts for your effort, nothing is ticked off'))) :
          h('p', { class: 'muted' }, 'There\u2019s no planned run near this day, so this one is an extra. It still counts for your effort.'),
        linked && linked.done ? h('div', { class: 'pr-ok' }, icon('check'), `Counts for ${linked.title}${linked.light ? ' (lighter run)' : ''}.`) : null,
        short ? h('div', { class: 'card pr-short' },
          h('p', { style: { marginTop: 0 } }, h('b', {}, `${mins} min against ${linked.mins} planned`), ', so it\u2019s only partly done. Was it lighter on purpose?'),
          chips(LIGHT_WHY, why ? [why] : [], v => { why = v; s.refresh(); }, { multi: false }),
          h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', disabled: !why, onclick: () => {
            update(x => countAsLighter(x, run.id, linked.id, why));
            haptic('success'); toast(`Counted as a lighter run: ${mins} min, ${lightWord(why)}`);
            s.refresh();
          } }, `Count it as a lighter ${mins}-min run`)),
          h('p', { class: 'small muted', style: { marginBottom: 0 } }, 'Or leave it: a run cut short is still on your record, just not ticked.')) : null,
        next());
    }

    // ---- 2. effort ----
    if (step === 1) {
      const word = h('div', { class: 'pr-big-word' }, run.rpe ? `${run.rpe}: ${RPE_WORDS[run.rpe]}` : 'Spin to your number');
      return h('div', {}, dots,
        h('h3', { class: 'pr-q' }, 'How hard did it feel?'),
        h('p', { class: 'small muted' }, '1 barely running, 3 easy chatting, 5 hard work, 7 very hard, 10 all out.'),
        word,
        rpeDial(run.rpe || 4, n => { haptic('medium'); update(x => { const r = x.runs.find(q => q.id === run.id); if (r) r.rpe = n; }); word.textContent = `${n}: ${RPE_WORDS[n]}`; word.classList.remove('saved'); void word.offsetWidth; word.classList.add('saved'); },
          { onchange: n => { word.textContent = `${n}: ${RPE_WORDS[n]}`; } }),
        next());
    }

    // ---- 3. body ----
    if (step === 2) {
      return h('div', {}, dots,
        h('h3', { class: 'pr-q' }, 'How do your legs feel?'),
        chips(LEGS, f.legs ? [f.legs] : [], v => { f.legs = v; }, { multi: false }),
        h('h3', { class: 'pr-q' }, 'Any pain in one spot?'),
        h('p', { class: 'small muted' }, 'Soreness in both legs is normal. Pain in one place that hurts to press or hop on is different.'),
        seg([[false, 'No'], [true, 'Yes, one spot']], f.spot, v => { f.spot = v; s.refresh(); }, 'pain in one spot'),
        f.spot ? h('div', { class: 'card', style: { marginTop: '10px' } },
          h('input', { type: 'text', 'aria-label': 'where it hurts', placeholder: 'Where? e.g. left shin', value: f.where, oninput: e => { f.where = e.target.value; }, style: { width: '100%' } }),
          h('div', { class: 'small', style: { margin: '12px 0 4px' } }, 'How bad, 0 to 10'),
          dial({ values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], value: f.pain, label: 'pain from 0 to 10', itemClass: v => 'p' + Math.min(3, Math.ceil(v / 3)), onchange: v => { f.pain = v; }, onsettle: v => { f.pain = v; } }),
          h('label', { class: 'check-line' }, h('input', { type: 'checkbox', checked: f.worse, onchange: e => { f.worse = e.target.checked; } }), 'It got worse while I ran')) : null,
        next());
    }

    // ---- 4. note and save ----
    return h('div', {}, dots,
      h('h3', { class: 'pr-q' }, 'Anything to remember?'),
      h('div', { class: 'list' }, h('div', { class: 'row stack' }, h('textarea', { 'aria-label': 'note', placeholder: 'Weather, the route, how the last km felt…', oninput: e => { f.note = e.target.value; } }, f.note || run.notes || ''))),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn secondary', type: 'button', onclick: () => { step--; s.step(-1); } }, 'Back'),
        h('button', { class: 'btn block', type: 'button', onclick: e => {
          const today = ymd();
          update(x => {
            const r = x.runs.find(q => q.id === run.id);
            if (!r) return;
            r.review = { at: new Date().toISOString(), legs: f.legs, pain: f.spot ? { where: f.where.trim(), level: f.pain, worse: f.worse } : null };
            if (f.note.trim()) r.notes = f.note.trim();
            if (f.spot && f.where.trim()) (x.niggles ||= []).push({ id: uuid(), date: today, where: f.where.trim(), pain: f.pain, note: `After the run on ${fmtDate(run.date, { day: true })}`, resolved: false, type: 'muscle', worse: f.worse });
          });
          burst(e.currentTarget, { n: 14, spread: 60, size: 6 }); haptic('success');
          setTimeout(() => s.close(), 250);
          toast(f.spot && f.pain >= 4 ? 'Saved. That pain is in your check-in now: the plan goes gently until it settles.' : 'Run reviewed');
        } }, 'Save')));
  }, { tall: true });
}

/** The prompt on Today: newest run not yet reviewed. */
export function reviewCard(st) {
  const r = toReview(st);
  if (!r) return null;
  const when = r.date === ymd() ? 'today' : r.date === addDays(ymd(), -1) ? 'yesterday' : fmtDate(r.date, { day: true });
  return h('div', { class: 'pr-card' },
    h('div', { class: 'pr-card-top' }, tile('star', 'orange'), h('div', {},
      h('b', {}, `Nice run ${when}!`),
      h('span', {}, [r.distance ? fmtKm(r.distance) : null, fmtTime(r.duration)].filter(Boolean).join(' · ') + '. A few taps: did it count, and how did it feel?'))),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn', type: 'button', onclick: () => reviewSheet(r.id) }, 'Review run'),
      h('button', { class: 'btn plain', type: 'button', onclick: () => update(x => { const q = x.runs.find(y => y.id === r.id); if (q) q.reviewLater = true; }) }, 'Not now')));
}
