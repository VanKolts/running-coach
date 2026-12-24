// Safety features on screen: the cards on Today, the body map for niggles, the neck
// check, the energy check and the effort-tab guardrails. The rules are in guards.js.

import { whyBtn } from './extras.js';
import { get, update } from '../store.js';
import { h, row, list, section, sheet, toast, tile, chips, seg, icon } from '../ui.js';
import { isOn } from '../features.js';
import { loadGuard, boneFlags, neckCheck, returnLadder, readinessSplit, recoveryTimer, badNight, restSqueeze, ENERGY_QS, energyResult, energyDue, vitDSeason, doubleDay } from '../guards.js';
import { findSession } from '../plan.js';
import { ymd, fmtDate, addDays, daysBetween, mondayOf, DAY_NAMES, uuid } from '../util.js';

const card = (tone, ic, title, meta, onclick) => list(row({ left: tile(ic, tone), title, meta, onclick }));

/** The safety cards for Today, most urgent first; bone pain always shows. */
export function safetyCards(st, today = ymd(), { all = false } = {}) {
  const out = [];
  if (isOn('bone')) for (const n of boneFlags(st, today)) out.push({ p: 100, el: card('red', 'x', `Stop running: ${n.where}`, `Bone pain in one spot for ${daysBetween(n.date, today)} days${n.worse ? ', worse when running' : ''}. See a GP or physio before your next run.`, () => boneSheet(n.id)) });
  if (isOn('ladder')) { const l = returnLadder(st, today); if (l && st.plan) out.push({ p: 60, el: card('blue', 'sync', `${l.away} days away: ${l.title.toLowerCase()}`, `${l.text}${l.weekKm ? ` Aim for no more than ${l.cap.toFixed(0)} km in your first week back (three quarters of the ${l.weekKm.toFixed(0)} km you did before).` : ''}`) }); }
  if (isOn('badnight')) {
    const b = badNight(st, today);
    if (b) out.push({ p: 55, el: card('indigo', 'moon', 'Short night: swap today\u2019s hard session?', `${Math.floor(b.sleep)} h ${String(Math.round(b.sleep % 1 * 60)).padStart(2, '0')} asleep and resting HR ${b.up} above your usual. Do ${b.easy.title.toLowerCase()} today and ${b.hard.title.toLowerCase()} on ${DAY_NAMES[new Date(b.easy.date + 'T12:00').getDay()]}.`, () => swapSessions(b.hard.id, b.easy.id)) });
  }
  if (isOn('double')) { const d = doubleDay(st, today); if (d) out.push({ p: 50, el: card('orange', 'run', 'You\u2019ve already run today', `${d.session.title} is still planned. One run a day is plenty: tick it off if this morning\u2019s run was it, or move it.`) }); }
  if (isOn('guards')) { const g = loadGuard(st, today); if (g.lines.length) out.push({ p: 45, el: card('orange', 'gauge', 'A big step up', g.lines[0].text + ' A guide, not a prediction.', () => { location.hash = '#progress/effort'; }) }); }
  if (isOn('wellbeing')) { const w = restSqueeze(st, today); if (w && st.ui?.squeezeSeen !== mondayOf(today)) out.push({ p: 40, el: card('green', 'moon', 'Rest counts too', w.text, () => update(x => { x.ui = { ...(x.ui || {}), squeezeSeen: mondayOf(today) }; })) }); }
  if (isOn('recovery')) { const r = recoveryTimer(st); if (r) out.push({ p: 30, el: card('teal', 'timer', `Ready for hard again in about ${r.left} h`, `${fmtDate(ymd(r.at), { day: true })} at ${String(r.at.getHours()).padStart(2, '0')}:00, about ${r.hours} h after your last ${r.run.duration >= 85 * 60 && !/race|time trial/.test(r.run.kind) ? 'long' : 'hard'} run. Easy running is fine before then.`) }); }
  if (isOn('energy') && st.plan && daysBetween(st.plan.start, today) >= 14 && energyDue(st, today) && +today.slice(8) <= 7) out.push({ p: 20, el: card('pink', 'heart', 'Monthly energy check', 'Five private yes/no questions, under a minute. Nothing about food or weight.', energySheet) });
  if (isOn('vitd') && vitDSeason(today) && st.ui?.vitD !== mondayOf(today)) out.push({ p: 5, tip: { icon: 'today', tone: 'orange', title: 'Vitamin D in winter', text: '10 µg a day until early March: NHS advice for everyone in the UK in autumn and winter.', hide: () => update(x => { x.ui = { ...(x.ui || {}), vitD: mondayOf(today) }; }) }, el: card('orange', 'today', 'Vitamin D: 10 µg a day until early March', 'NHS advice for everyone in the UK in autumn and winter. Tap to hide for this week.', () => update(x => { x.ui = { ...(x.ui || {}), vitD: mondayOf(today) }; })) });
  out.sort((a, b) => b.p - a.p);
  // Bone pain always shows; otherwise at most two cards, so Today stays calm.
  if (all) return out.map(x => ({ el: x.el, must: x.p >= 100, tip: x.tip || null }));
  const must = out.filter(x => x.p >= 100), rest = out.filter(x => x.p < 100).slice(0, Math.max(0, 2 - must.length));
  return [...must, ...rest].map(x => x.el);
}

export function swapSessions(a, b, why = 'after a short night', msg = 'Swapped. Easy today, the hard one later this week.') {
  update(x => {
    const A = findSession(x.plan, a)?.session, B = findSession(x.plan, b)?.session;
    if (!A || !B) return;
    [A.date, B.date] = [B.date, A.date];
    for (const w of x.plan.weeks) w.sessions.sort((p, q) => p.date.localeCompare(q.date));
    logChange(x, `Swapped ${A.title} and ${B.title} ${why}`);
  });
  toast(msg);
}

/** Write a line in the plan's change log. */
export function logChange(x, text) { if (!x.plan) return; x.plan.changes = [...(x.plan.changes || []), { date: ymd(), text }].slice(-200); }

function boneSheet(id) {
  sheet('Bone pain', s => {
    const n = get().niggles.find(q => q.id === id);
    if (!n) return h('p', {}, 'Already resolved.');
    return h('div', { class: 'prose' },
      h('p', {}, h('b', {}, n.where), ` since ${fmtDate(n.date, { day: true })}.`),
      h('p', {}, 'Pain at one spot on a bone (shin, foot, hip) that hurts to press or to hop on can be an early bone stress injury. These are common in teenage runners and heal much faster when caught early.'),
      h('p', {}, 'Stop running and see a GP or physio. Cycling or swimming is usually fine if it doesn\u2019t hurt. This is a coaching rule, not a diagnosis.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onclick: () => { update(x => { x.niggles.find(q => q.id === id).resolved = ymd(); }); s.close(); toast('Marked as better'); } }, 'It\u2019s gone'),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => { update(x => { x.niggles.find(q => q.id === id).type = 'muscle'; }); s.close(); } }, 'It\u2019s muscle, not bone')));
  });
}

// ---- body map: tap where it hurts ----
const PARTS = [
  ['hip', 'hip', 30], ['thigh', 'thigh', 60], ['knee', 'knee', 92], ['shin', 'shin', 122], ['calf', 'calf', 128],
  ['achilles', 'Achilles', 160], ['ankle', 'ankle', 168], ['foot', 'foot', 186],
];
export function bodyMap(value, onpick) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 200'); svg.setAttribute('class', 'bodymap'); svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', 'Where it hurts');
  svg.innerHTML = '<path d="M62 20 Q100 8 138 20 L132 60 L124 100 L122 160 L128 190 L106 190 L104 150 L100 96 L96 150 L94 190 L72 190 L78 160 L76 100 L68 60 Z" fill="var(--fill)" stroke="var(--sep)"/>';
  for (const side of ['left', 'right']) for (const [k, label, y] of PARTS) {
    // The runner's left is on the picture's right, as when looking at someone.
    const back = k === 'calf' || k === 'achilles';
    const x = (side === 'left' ? 113 : 87) + (back ? (side === 'left' ? 10 : -10) : 0);
    const name = `${side} ${label}`;
    const c = document.createElementNS(svgNS, 'circle');
    c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 8);
    c.setAttribute('class', 'bm-spot' + (value === name ? ' on' : '') + (back ? ' back' : ''));
    c.setAttribute('tabindex', '0'); c.setAttribute('role', 'button'); c.setAttribute('aria-label', name);
    const t = document.createElementNS(svgNS, 'title'); t.textContent = name + (back ? ' (back of the leg)' : ''); c.append(t);
    const pick = () => { svg.querySelectorAll('.bm-spot').forEach(e => e.classList.remove('on')); c.classList.add('on'); onpick(name); };
    c.addEventListener('click', pick); c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    svg.append(c);
  }
  return h('div', { class: 'bodymap-wrap' }, svg, h('div', { class: 'small muted' }, 'Your left is on the right of the picture. Hollow dots are the back of the leg.'));
}

/** Patterns in the niggle log: the same place more than once. */
export function nigglePatterns(st) {
  const by = new Map();
  for (const n of st.niggles) { const k = (n.where || '').trim().toLowerCase(); if (!k) continue; by.set(k, [...(by.get(k) || []), n]); }
  return [...by.entries()].filter(([, ns]) => ns.length >= 2).map(([k, ns]) => {
    const after = ns.map(n => st.runs.filter(r => r.date <= n.date && daysBetween(r.date, n.date) <= 2).sort((a, b) => b.date.localeCompare(a.date))[0]).filter(Boolean);
    const longAfter = after.filter(r => r.duration >= 70 * 60).length;
    return { where: k, n: ns.length, last: ns.map(n => n.date).sort().pop(), note: longAfter >= 2 ? `${longAfter} of them within 2 days of a long run` : null };
  }).sort((a, b) => b.n - a.n);
}

// ---- illness: the neck check ----
export function neckBlock(onResult) {
  const a = { fever: false, chest: false, aches: false, neckOnly: false };
  const out = h('div', { class: 'card small neck-out' });
  const draw = () => { const r = neckCheck(a); out.replaceChildren(h('b', {}, r.level === 'rest' ? 'Rest. ' : 'Easy only. '), r.text); onResult?.(r); };
  const el = h('div', {}, section('What do you have?', chips([['fever', 'Fever or chills'], ['chest', 'Chest, cough or breathless'], ['aches', 'Aching muscles'], ['neckOnly', 'Nose or throat only']], [], v => { for (const k in a) a[k] = v.includes(k); draw(); })), out,
    h('p', { class: 'small muted' }, 'A coaching rule of thumb (the "neck check"), not medical advice.'));
  draw();
  return el;
}

// ---- monthly energy check ----
export function energySheet() {
  const ans = {};
  sheet('Monthly energy check', s => {
    const res = h('div');
    const draw = () => { const r = energyResult(ans); res.replaceChildren(h('div', { class: 'card small' }, r.text)); };
    draw();
    return h('div', {},
      h('p', { class: 'small muted' }, 'Over the last month, tick any that are true. This stays on this device and is never sent anywhere.'),
      chips(ENERGY_QS, [], v => { for (const [k] of ENERGY_QS) ans[k] = v.includes(k); draw(); }),
      section('Food', chips([['calcium', 'At least one serving of milk, yoghurt, cheese or a fortified alternative most days']], [], v => { ans.calcium = v.includes('calcium'); })),
      res,
      h('p', { class: 'small muted' }, 'Based on the warning signs in the IOC\u2019s 2023 consensus on low energy availability (REDs). Calcium matters for growing bones.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => {
        const r = energyResult(ans);
        update(x => { x.energy = [...(x.energy || []), { date: ymd(), n: r.n, calcium: !!ans.calcium }].slice(-36); });
        s.close(); toast(r.level === 'see' ? 'Saved. Worth a chat with your GP.' : 'Saved. See you next month.');
      } }, 'Save')));
  });
}

// ---- the Effort tab: the guardrail numbers ----
export function guardSection(st) {
  if (!isOn('guards')) return null;
  const g = loadGuard(st);
  const rows = [
    row({ title: 'This week against last', meta: 'Effort points, last 7 days against the 7 before', val: `${g.w0} / ${g.w1}` }),
    row({ title: 'Average week', meta: 'The four weeks before this one', val: g.base != null ? String(g.base) : '–' }),
    row({ title: 'Distance, last 7 days', meta: `Soft ceiling about 48 km for a teenage runner`, val: `${g.km.toFixed(1)} km` }),
    row({ title: 'Longest run in 30 days', meta: 'Keep single runs within about 10% of this', val: g.longest ? `${Math.round(g.longest)} min` : '–' }),
    ...g.lines.map(l => row({ left: h('span', { class: 'badge warn' }, '!'), title: l.text })),
  ];
  return section('Guardrails', list(...rows), h('div', { class: 'foot' }, 'A guide, not a prediction: big jumps are linked with injury in studies of runners, but no number makes a week safe or unsafe.'));
}

// ---- readiness in two parts ----
export function splitLine(st, rd, today = ymd()) {
  if (!isOn('split')) return null;
  const sp = readinessSplit(st, rd, today);
  return h('div', { class: 'ready-split' },
    h('span', { class: sp.run ? 'yes' : 'no' }, icon(sp.run ? 'check' : 'x'), sp.run ? (sp.quality ? 'OK to run' : 'OK to run easy') : 'Rest'),
    h('span', { class: sp.quality ? 'yes' : 'no' }, icon(sp.quality ? 'check' : 'x'), sp.quality ? 'OK to go hard' : 'Not hard today'),
    sp.calibrating != null ? h('span', { class: 'calib' }, `Calibrating: ${sp.calibrating} of 14 nights`) : null);
}

// ---- hide-numbers week ----
export const calm = (st = get(), today = ymd()) => isOn('calm', st) && st.prefs?.calmUntil && st.prefs.calmUntil >= today;
/** Readiness reasons without the numbers. */
export const wordsOnly = t => t.replace(/\s*\([^)]*\)/g, '').replace(/\s\d+(\.\d+)?%?(\s*bpm)?/g, '').replace(/\s{2,}/g, ' ');

export { uuid, addDays };
