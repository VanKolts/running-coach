// A lighter run, chosen before you go: feeling sick, stiff, tired, a short night.
// The session becomes a shorter easy run (a hard session becomes easy too), the Watch
// gets the new version, and the run counts as done against the lighter length.
// The full session is kept (se.orig) so "Back to the full run" undoes it exactly.

import { get, update } from '../store.js';
import { h, section, sheet, toast, chips, list, row, tile } from '../ui.js';
import { findSession, completes, HARD_TYPES } from '../plan.js';
import { neckBlock, logChange } from './safety.js';
import { illSheet } from './common.js';
import { painSheet } from './pain.js';
import { fmtDate } from '../util.js';

export const LIGHT_WHY = [['sick', 'Feeling sick'], ['stiff', 'Stiff or sore'], ['tired', 'Tired'], ['sleep', 'Short night'], ['stress', 'Stressed or busy'], ['other', 'Something else']];
export const lightWord = id => (id === 'swap' ? 'swapped for easy' : LIGHT_WHY.find(x => x[0] === id)?.[1] || 'lighter').toLowerCase();

const ADVICE = {
  sick: 'Nose or throat only: keep it easy and short, and stop if you feel worse. If it moves to your chest or you get a fever, rest instead.',
  stiff: 'Walk briskly for 5 minutes first. If it hasn\u2019t loosened after 10 minutes of easy running, stop there: that still counts. Pain in one spot isn\u2019t stiffness: log it in the pain log instead.',
  tired: 'Keep it conversational the whole way. Tired legs often feel better after 10 minutes; if they don\u2019t, cut it short.',
  sleep: 'One short night changes nothing about your fitness. Easy and shorter is the right call.',
  stress: 'An easy run is one of the best things for stress. Keep it gentle; this isn\u2019t the day to prove anything.',
  other: 'Easy and shorter. Missing a little running changes nothing; pushing through a bad day can.',
};
// Also used after the run: a run cut short can be counted as the lighter run it was.
const SUGGEST = { sick: 0.5, stiff: 0.75, tired: 0.75, sleep: 0.75, stress: 0.75, other: 0.75 };

const r5 = m => Math.round(m / 5) * 5;
/** Lighter lengths to pick from: about three quarters, about half, and 10 minutes. */
export function lighterChoices(mins) {
  const xs = [r5(mins * 0.75), r5(mins * 0.5), 10].filter(m => m >= 10 && m < mins);
  return [...new Set(xs)].sort((a, b) => b - a);
}

/** Make a session a lighter easy run (inside update). */
export function makeLighter(x, se, mins, why) {
  if (!se.orig) se.orig = { mins: se.mins, title: se.title, parts: JSON.parse(JSON.stringify(se.parts)), hardMins: se.hardMins, type: se.type };
  else if (!se.orig.type) se.orig.type = se.type;
  const wasHard = HARD_TYPES.has(se.orig.type) || se.orig.type === 'long';
  Object.assign(se, { mins, title: `Easy ${mins} min`, parts: [{ label: 'Easy', mins, pace: 'E' }], hardMins: 0, light: { why, from: se.orig.mins } });
  if (wasHard) se.type = 'easy';
  recheck(x, se);
  logChange(x, `${fmtDate(se.date, { day: true })}: ${se.orig.title} made lighter (${mins} min, ${lightWord(why)})`);
}

/** Back to the full session. */
export function undoLighter(x, se) {
  if (!se.orig) return;
  Object.assign(se, { mins: se.orig.mins, title: se.orig.title, parts: se.orig.parts, hardMins: se.orig.hardMins, type: se.orig.type || se.type });
  delete se.orig; delete se.light;
  if (x.mild?.date === se.date) delete x.mild;
  recheck(x, se);
  logChange(x, `${fmtDate(se.date, { day: true })}: back to ${se.title}`);
}

// A run already linked to the session is judged again against the new length.
function recheck(x, se) {
  const run = se.runId && x.runs.find(r => r.id === se.runId);
  if (!run) return;
  se.done = completes(run, se); se.partial = !se.done;
}

export function lighterSheet(id) {
  let why = null, mins = null, rest = false, neckEl = null;
  sheet('A lighter run', s => {
    const found = findSession(get().plan, id);
    if (!found) return h('p', { class: 'muted' }, 'This session is no longer in the plan.');
    const se = found.session;
    if (se.light) return h('div', {},
      h('p', { class: 'lead' }, `${se.title} instead of ${se.orig?.title || 'the full run'}, because: ${lightWord(se.light.why)}.`),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn secondary block', type: 'button', onclick: () => {
        update(x => { const f = findSession(x.plan, id); if (f) undoLighter(x, f.session); });
        s.close(); toast('Back to the full run');
      } }, `Back to ${se.orig?.title || 'the full run'}`)));
    const full = se.orig?.mins || se.mins;
    // Already ran it, short: the run's own length is the first choice, so it counts as it is.
    const ran0 = se.runId && get().runs.find(r => r.id === se.runId);
    const ranMins = ran0 && !completes(ran0, se) ? Math.max(5, Math.floor(ran0.duration / 60)) : null;
    const choices = [...new Set([ranMins, ...lighterChoices(full)].filter(Boolean))];
    if (!choices.length) return h('p', {}, 'This run is already as short as a run gets here (10 minutes). Take it very easy, or skip it: one run changes nothing.');
    const hard = HARD_TYPES.has(se.type) || se.type === 'long';
    if (why && mins == null && ranMins) mins = ranMins;
    if (why && mins == null) mins = choices.reduce((a, b) => Math.abs(b - full * SUGGEST[why]) < Math.abs(a - full * SUGGEST[why]) ? b : a);
    const ran = se.runId && get().runs.find(r => r.id === se.runId);
    return h('div', {},
      h('p', { class: 'small muted', style: { marginTop: 0 } }, `${se.title}, ${fmtDate(se.date, { day: true })}. A lighter run still counts for the plan and your streak.`),
      section('Why?', chips(LIGHT_WHY, why ? [why] : [], v => { why = v; mins = null; rest = false; neckEl = null; s.refresh(); }, { multi: false })),
      // Made once per answer to "Why?", so redrawing the sheet keeps the ticks.
      why === 'sick' ? (neckEl ||= neckBlock(r => { const was = rest; rest = r.level === 'rest'; if (was !== rest && neckEl) s.refresh(); })) : null,
      why && rest ? h('div', { class: 'card' },
        h('p', { style: { marginTop: 0 } }, 'With those symptoms, no run is the lighter run. Rest today: you lose nothing.'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => { s.close(); illSheet(se.date); } }, 'Pause my runs'))) : null,
      why && !rest ? section(ranMins ? 'Count it as' : 'How long?', chips(choices.map(m => [m, m === ranMins ? `${m} min, what I ran` : `${m} min`]), [mins], v => { mins = v; s.refresh(); }, { multi: false }),
        h('div', { class: 'foot' }, `Planned: ${full} min.${hard ? ' The session becomes an easy run; the hard work isn\u2019t moved to another day.' : ''}`)) : null,
      why && !rest ? h('div', { class: 'card small' }, ADVICE[why]) : null,
      why === 'stiff' ? list(row({ left: tile('x', 'orange'), title: 'Pain in one spot?', meta: 'That isn\u2019t stiffness. Show where in the pain log, and rest it if needed.', onclick: () => { s.close(); painSheet({ date: se.date, source: 'lighter' }); } })) : null,
      why && !rest && ran ? h('p', { class: 'small' }, `Your ${Math.round(ran.duration / 60)}-minute run ${completes(ran, { ...se, type: hard ? 'easy' : se.type, mins }) ? 'will count for it.' : 'is still short of this, so it stays partly done.'}`) : null,
      why && !rest ? h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => {
        update(x => { const f = findSession(x.plan, id); if (f) { makeLighter(x, f.session, mins, why); if (why === 'sick') x.mild = { date: se.date, days: 3 }; } });
        s.close(); toast(ran ? 'Made lighter' : `Lighter: Easy ${mins} min. The Watch gets the new version.`);
      } }, `Make it ${mins} min`)) : null);
  });
}
