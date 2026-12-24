// Smaller Lab features: fuel and kit tools, the error log, what the AI sees, coach
// tone, "say how it went", sharing a plan, and the ⓘ explainers for key numbers.

import { get, update } from '../store.js';
import { h, row, list, section, sheet, toast, tile, seg, inputRow, icon } from '../ui.js';
import { isOn } from '../features.js';
import { ymd, fmtTime, fmtDate, addDays } from '../util.js';
import { AI_PARTS } from '../ai.js';
import { errors, installErrorLog, errorLogLines, parseFeel, fuelPlan } from '../labcore.js';
export { errors, installErrorLog, errorLogLines, parseFeel, fuelPlan };
const ERR_KEY = 'rc-errors';

export function errorSheet() {
  sheet('Error log', s => {
    const xs = errors();
    return h('div', {},
      h('p', { class: 'small muted' }, 'Errors the app caught, kept only on this phone. They go into Export for an AI so they can be fixed. Only the message and the place in the code are kept.'),
      xs.length ? list(...[...xs].reverse().map(x => row({ title: x.m, meta: `${x.w || 'unknown place'} · ${x.n > 1 ? x.n + ' times, last ' : ''}${fmtDate(x.at.slice(0, 10))}` }))) : h('p', {}, 'No errors. Good.'),
      xs.length ? h('div', { class: 'btn-row' }, h('button', { class: 'btn secondary', type: 'button', onclick: () => { localStorage.removeItem(ERR_KEY); s.refresh(); } }, 'Clear')) : null);
  });
}

// ---------------- what the AI sees ----------------
export function aiPreviewSheet(buildContext) {
  sheet('What the AI sees', s => {
    const st = get(), off = st.prefs?.aiOmit || {};
    return h('div', {},
      h('p', { class: 'small muted' }, 'Every question to the coach sends the rulebook and this summary, nothing else. Your Gemini key goes only to Google. Switch parts off to leave them out.'),
      list(...AI_PARTS.map(([k, label]) => h('label', { class: 'row check-row' }, h('input', { type: 'checkbox', checked: !off[k], onchange: e => { update(x => { x.prefs.aiOmit = { ...(x.prefs.aiOmit || {}), [k]: !e.target.checked }; }); s.refresh(); } }), h('div', { class: 'main' }, h('div', { class: 'title' }, label))))),
      section('The summary', h('pre', { class: 'ai-preview' }, buildContext(get()))));
  }, { tall: true });
}

// ---------------- coach tone ----------------
export const TONES = [['calm', 'Calm'], ['direct', 'Direct'], ['warm', 'Encouraging']];
export const tone = (st = get()) => isOn('tone', st) ? st.prefs?.tone || 'calm' : 'calm';
/** A closing line for the readiness card in the chosen tone. */
export function toneLine(level, hard, st = get()) {
  if (!isOn('tone', st)) return null;
  const t = tone(st);
  const L = {
    calm: { green: 'Nothing to fix today.', amber: 'Go gently; it all still counts.', red: 'Rest is training too.' },
    direct: { green: hard ? 'Do the session as written.' : 'Run it easy and get it done.', amber: 'Easy only. No heroics.', red: 'Don\u2019t run today.' },
    warm: { green: 'You\u2019re building something real here.', amber: 'A gentle day still moves you forward.', red: 'Looking after yourself is the smart move.' },
  };
  return L[t]?.[level] || null;
}

// ---------------- share a plan ----------------
export async function sharePlan(se, st = get()) {
  const now = new Date(), back = new Date(now.getTime() + ((se.mins || 30) + 15) * 60000);
  const hm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const rt = (st.routes || [])[0];
  const text = `Going for a run: ${se.title} (${se.mins || 30} min)${rt ? `, probably ${rt.name}` : ''}. Leaving ${hm(now)}, back by about ${hm(back)}.`;
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Copied: paste it into a message'); } catch { toast(text); }
}

// ---------------- fuel and kit ----------------
export function fuelSheet() {
  sheet('Fuel and kit', s => {
    const st = get();
    const long = (st.plan?.weeks || []).flatMap(w => w.sessions).filter(x => (x.type === 'long' || x.type === 'long_rp') && !x.done && x.date >= ymd()).sort((a, b) => a.date.localeCompare(b.date))[0];
    let before = '', after = '', drank = '', mins = '';
    const out = h('div', { class: 'small', style: { marginTop: '8px' } });
    const calc = () => {
      const b = +before, a = +after, d = +drank || 0, m = +mins;
      if (!(b > 0 && a > 0 && m > 0) || Math.abs(b - a) > 5) { out.textContent = ''; return; }
      const l = (b - a + d / 1000) / (m / 60);
      out.textContent = `About ${l.toFixed(2)} litres of sweat an hour. On a long run, aim to drink about half to two-thirds of that, to thirst.`;
      update(x => { x.fuel = { ...(x.fuel || {}), sweat: +l.toFixed(2), sweatOn: ymd() }; });
    };
    const gut = st.fuel?.gut || [];
    return h('div', {},
      long ? section(`Next long run: ${fmtDate(long.date, { day: true })}, ${long.mins} min`, h('ul', { class: 'card rv-lines' }, ...fuelPlan(long.mins).map(l => h('li', {}, l)))) : null,
      section('Before a run', h('div', { class: 'card prose small' },
        h('p', {}, h('b', {}, '2–3 hours: '), 'a normal meal is fine.'),
        h('p', {}, h('b', {}, '30–60 minutes: '), 'a small snack (banana, toast) if hungry.'),
        h('p', { style: { marginBottom: 0 } }, h('b', {}, 'After: '), 'eat something with carbohydrate and protein within an hour or two, especially after long or hard runs. Growing runners need plenty of food; never run to "earn" a meal.'))),
      section('Sweat rate', h('div', { class: 'list' },
        inputRow('Before (kg)', h('input', { type: 'number', step: '0.1', inputmode: 'decimal', oninput: e => { before = e.target.value; calc(); } })),
        inputRow('After (kg)', h('input', { type: 'number', step: '0.1', inputmode: 'decimal', oninput: e => { after = e.target.value; calc(); } })),
        inputRow('Drank (ml)', h('input', { type: 'number', inputmode: 'numeric', oninput: e => { drank = e.target.value; calc(); } })),
        inputRow('Run (min)', h('input', { type: 'number', inputmode: 'numeric', oninput: e => { mins = e.target.value; calc(); } }))), out,
        h('div', { class: 'foot' }, `Weigh yourself just before and after a run of an hour or more. Only the litres per hour is kept, not your weight.${st.fuel?.sweat ? ` Last: ${st.fuel.sweat} L/h (${fmtDate(st.fuel.sweatOn)}).` : ''}`)),
      section('Gut log', list(
        h('div', { class: 'row stack' }, h('div', { class: 'title' }, 'After a long run: how was your stomach?'),
          h('input', { type: 'text', id: 'gut-what', maxlength: 120, placeholder: 'What you ate before and during (optional)', 'aria-label': 'what you ate', style: { textAlign: 'left', width: '100%', marginBottom: '8px' } }),
          seg([['good', 'Fine'], ['meh', 'A bit off'], ['bad', 'Bad']], null, v => { const what = document.getElementById('gut-what')?.value || ''; update(x => { x.fuel = { ...(x.fuel || {}), gut: [...(x.fuel?.gut || []), { date: ymd(), v, what: what.slice(0, 120) }].slice(-40) }; }); s.refresh(); }, 'stomach')),
        ...gut.slice(-6).reverse().map(g => row({ title: { good: 'Fine', meh: 'A bit off', bad: 'Bad' }[g.v], meta: g.what || null, val: fmtDate(g.date) }))),
        h('div', { class: 'foot' }, 'Patterns show after a few long runs: which breakfasts and gels sit well.')));
  }, { tall: true });
}

// ---------------- where numbers come from ----------------
export const WHY = {
  effort: ['Effort points', 'Minutes in each heart-rate zone, multiplied by 1, 1.5, 2.5, 4 or 6 for zones 1 to 5, then averaged with your 1–10 rating times minutes when you gave one. An easy 30 minutes is about 45 points.'],
  readiness: ['Readiness', 'Last night\u2019s sleep, your resting heart rate and HRV against your own 30-day normal, how many hard days in a row, open niggles and your check-in. Green, amber or red; any red reason wins.'],
  vdot: ['Fitness (VDOT)', 'From the Daniels–Gilbert formulas: the oxygen cost of your race pace divided by the share of your maximum you can hold for that time. It sets your training paces.'],
  ef: ['Efficiency factor', 'Speed in metres per minute divided by average heart rate. The same effort giving a higher number means you are fitter.'],
  drift: ['Drift (decoupling)', 'Heart rate per unit of speed in the second half of a steady run, compared with the first half. Under 5% means good endurance for that length.'],
  model: ['Race model', 'A curve through your best efforts: time grows with distance to a power (Riegel). Your own power is fitted when there are enough efforts; 1.06 is the usual value. Critical speed comes from a straight line through distance against time.'],
  guard: ['Load guardrails', 'Your week against the one before (over 20% flagged) and two weeks against the two before (over 30%), plus the long run against your longest in 30 days. Bands from big cohort studies: a guide, not a prediction.'],
};
export function whyBtn(key) {
  if (!isOn('askwhy') || !WHY[key]) return null;
  return h('button', { class: 'why-i', type: 'button', 'aria-label': 'How this is worked out', onclick: e => { e.stopPropagation(); sheet(WHY[key][0], () => h('p', {}, WHY[key][1])); } }, 'ⓘ');
}

export { addDays, fmtTime, tile, icon };
