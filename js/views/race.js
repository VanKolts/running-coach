// The race pack: taper explainer, checklist, pacing card, spectator card, nerves,
// race-morning food, the debrief and what next. Plus the season map on Plan.
//
// Taper: cut volume by about 41–60% over the last 2 weeks, keep the number of runs and
// some race pace (Bosquet 2007; 2023 meta-analysis). Pacing: start 5–10 s/km slower
// than goal pace for the first quarter; negative or even splits are fastest.

import { get, update } from '../store.js';
import { h, row, list, section, sheet, toast, tile, seg, inputRow, icon } from '../ui.js';
import { isOn } from '../features.js';
import { GOALS, allSessions, phaseName } from '../plan.js';
import { startOnboarding } from './onboarding.js';
import { fmtDate, fmtTime, fmtPace, daysBetween, ymd, parseTime, addDays } from '../util.js';

const CHECK = [
  ['bib', 'Bib and safety pins (or the race app)'], ['shoes', 'The shoes you did your long runs in'], ['kit', 'Kit you have run in before, laid out the night before'],
  ['watch', 'Watch charged, the race workout on it'], ['gels', 'The gels you practised with'], ['travel', 'How to get to the start, and when to leave'],
  ['breakfast', 'Breakfast you\u2019ve had before long runs, 3 hours before'], ['alarm', 'Two alarms'], ['rain', 'A bin bag or old top for the start if it\u2019s cold or wet'],
  ['meet', 'Where to meet family after the finish'],
];

export function racePackSheet() {
  sheet('Race pack', s => {
    const st = get(), g = st.goal, G = g && GOALS[g.type];
    if (!G?.race || !g.date) return h('p', { class: 'muted' }, 'The race pack is for plans with a race date.');
    const today = ymd(), days = daysBetween(today, g.date);
    const target = g.targetSec;
    const ticks = st.race?.check || {};
    return h('div', {},
      h('p', { class: 'lead' }, days > 0 ? `${G.label}: ${days} day${days === 1 ? '' : 's'} to go.` : days === 0 ? 'Race day. Start slower than you want to.' : `${G.label}: ${-days} day${days === -1 ? '' : 's'} ago.`),
      days >= 0 && days <= 21 ? section('The taper', h('div', { class: 'card prose small' },
        h('p', {}, 'In the last two weeks the plan cuts your running by about half but keeps the number of runs and a little race pace. That is the balance the research supports: rested legs, fitness kept.'),
        h('p', { style: { marginBottom: 0 } }, 'Feeling sluggish, heavy-legged or restless is normal and usually gone by race day. You can\u2019t gain fitness now, only lose freshness: when in doubt, do less.'))) : null,
      days >= 0 ? section('Checklist', list(...CHECK.map(([k, t]) => h('label', { class: 'row check-row' }, h('input', { type: 'checkbox', checked: !!ticks[k], onchange: e => update(x => { x.race = { ...(x.race || {}), check: { ...(x.race?.check || {}), [k]: e.target.checked } }; }) }), h('div', { class: 'main' }, h('div', { class: 'title' }, t))))),
        h('div', { class: 'foot' }, 'Nothing new on race day: kit, shoes, breakfast and gels all tried on long runs first.')) : null,
      target && G.distance ? pacingCard(G.distance, target) : null,
      target && G.distance ? spectatorCard(st, G.distance, target) : null,
      days >= 0 && days <= 21 ? section('Nerves', h('div', { class: 'card prose small' },
        h('p', {}, h('b', {}, 'Breathe: '), 'in for 4, out for 6, five times. A long out-breath slows your heart.'),
        h('p', {}, h('b', {}, 'Expect it: '), 'the middle third is supposed to feel hard. Hard isn\u2019t the same as going wrong.'),
        h('p', { style: { marginBottom: 0 } }, h('b', {}, 'Three words: '), 'pick a cue for when it hurts, such as "light, tall, relaxed".'))) : null,
      days >= 0 && days <= 21 ? section('Race morning', h('div', { class: 'card prose small' },
        h('p', {}, '3 hours before: a breakfast you know, mostly carbohydrate (porridge, toast and banana). 500 ml of water.'),
        h('p', {}, '30 minutes before: a few sips, the toilet, a 10-minute jog with 3 strides.'),
        h('p', { style: { marginBottom: 0 } }, 'During: a gel around 45 and 75 minutes, with water at the stations. Only gels you have practised with.'))) : null,
      days < 0 && days >= -21 && isOn('race') ? debrief(st, s) : null,
      days < 0 ? section('What next?', list(
        row({ left: tile('moon', 'indigo'), title: 'Recover', meta: 'Two weeks of easy running, no plan, any 2–3 runs a week. Your streak keeps going.', onclick: () => { s.close(); startOnboarding({ planOnly: true }); toast('Pick "Busy season" for a light maintenance plan'); } }),
        row({ left: tile('bolt', 'orange'), title: 'Get faster at 10K', meta: 'A shorter, faster block that uses your new endurance.', onclick: () => { s.close(); startOnboarding({ planOnly: true }); } }),
        row({ left: tile('trophy', 'red'), title: 'A full marathon, one day', meta: 'Usually a year or more after a first half. The app carries your paces forward.', onclick: () => { s.close(); startOnboarding({ planOnly: true }); } }))) : null);
  }, { tall: true });
}

/** Splits for a target: the first km 2% slower, then even, a little quicker at the end. */
export function pacingPlan(distance, target) {
  const km = Math.floor(distance / 1000), rest = distance / 1000 - km, avg = target / (distance / 1000);
  const f = i => i === 0 ? 1.02 : i === 1 ? 1.01 : i >= km - 2 ? 0.99 : 1;
  const raw = Array.from({ length: km }, (_, i) => avg * f(i));
  const sum = raw.reduce((a, x) => a + x, 0) + avg * rest;
  const k = target / sum;
  let t = 0;
  const out = raw.map((p, i) => { t += p * k; return { km: i + 1, pace: p * k, at: t }; });
  if (rest > 0.01) out.push({ km: +(distance / 1000).toFixed(1), pace: avg * k, at: target });
  return out;
}

function pacingCard(distance, target) {
  const plan = pacingPlan(distance, target);
  return section(`Pacing for ${fmtTime(target)}`, h('div', { class: 'card pace-card' },
    h('table', { class: 't' }, h('thead', {}, h('tr', {}, h('th', {}, 'km'), h('th', { class: 'n' }, 'Pace'), h('th', { class: 'n' }, 'Clock'))),
      h('tbody', {}, ...plan.map(p => h('tr', {}, h('td', {}, p.km), h('td', { class: 'n' }, fmtPace(p.pace, false)), h('td', { class: 'n' }, fmtTime(p.at)))))),
    h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, 'The first two km a little slower, the last two a little quicker. Screenshot it for your Lock Screen.')));
}

function spectatorCard(st, distance, target) {
  let start = st.race?.start || '09:00';
  const out = h('div');
  const draw = () => {
    const [hh, mm] = start.split(':').map(Number);
    const at = sec => { const m = hh * 60 + mm + Math.round(sec / 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
    const plan = pacingPlan(distance, target);
    const marks = [5, 10, 15, 20].filter(k => k * 1000 < distance).map(k => plan[k - 1]).filter(Boolean);
    out.replaceChildren(list(...marks.map(p => row({ title: `${p.km} km`, val: at(p.at) })), row({ title: 'Finish', val: at(target) })));
  };
  draw();
  return section('For family watching', h('div', { class: 'list' }, inputRow('Start time', h('input', { type: 'time', value: start, onchange: e => { start = e.target.value || '09:00'; update(x => { x.race = { ...(x.race || {}), start }; }); draw(); } }))), out,
    h('div', { class: 'foot' }, 'When you should pass each point at your target pace. Share a screenshot; add a few minutes if it\u2019s crowded at the start.'));
}

function debrief(st, s) {
  const d = st.race?.debrief || {};
  const field = (k, label) => h('div', { class: 'row stack' }, h('div', { class: 'title' }, label), h('textarea', { rows: 2, 'aria-label': label, onchange: e => update(x => { x.race = { ...(x.race || {}), debrief: { ...(x.race?.debrief || {}), [k]: e.target.value } }; }) }, d[k] || ''));
  return section('Debrief', h('div', { class: 'list' }, field('well', 'What went well?'), field('hurt', 'Where did it get hard, and why?'), field('next', 'What will you do differently next time?')),
    h('div', { class: 'foot' }, 'Two days after is the best time: the pain has faded but you still remember. It goes into Export for an AI.'));
}

// ---- the season map: the whole plan on one strip ----
export function seasonMap(st) {
  if (!isOn('season') || !st.plan) return null;
  const P = st.plan, today = ymd();
  const W = 340, n = P.weeks.length, bw = W / n, max = Math.max(...P.weeks.map(w => w.mins));
  const color = w => /taper/i.test(phaseName(w)) ? 'var(--z2)' : /race|specific/i.test(phaseName(w)) ? 'var(--accent)' : /build/i.test(phaseName(w)) ? 'var(--z4)' : 'var(--navy)';
  let svgIn = '';
  P.weeks.forEach((w, i) => {
    const hh = 50 * w.mins / max, done = w.sessions.filter(s => s.done && !s.noRun).reduce((a, s) => { const r = s.runId && st.runs.find(x => x.id === s.runId); return a + (r ? r.duration / 60 : s.mins); }, 0);
    const dh = Math.min(50, 50 * done / max);
    svgIn += `<rect x="${(i * bw + 1).toFixed(1)}" y="${(58 - hh).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${hh.toFixed(1)}" rx="2" fill="none" stroke="${color(w)}" stroke-width="1.2"><title>Week ${w.n} (${phaseName(w)}): ${Math.round(w.mins)} min planned, ${Math.round(done)} done</title></rect>`;
    if (w.monday <= today && dh > 0) svgIn += `<rect x="${(i * bw + 1).toFixed(1)}" y="${(58 - dh).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${dh.toFixed(1)}" rx="2" fill="${color(w)}" opacity=".85"/>`;
    if (w.sessions.some(s => s.type === 'tt')) svgIn += `<circle cx="${(i * bw + bw / 2).toFixed(1)}" cy="66" r="2.6" fill="var(--accent)"/>`;
    if (w.sessions.some(s => s.type === 'race')) svgIn += `<path d="M${(i * bw + bw / 2).toFixed(1)} 62l3 6h-6z" fill="var(--bad)"/>`;
    if (w.monday <= today && addDays(w.monday, 6) >= today) svgIn += `<line x1="${(i * bw + bw / 2).toFixed(1)}" x2="${(i * bw + bw / 2).toFixed(1)}" y1="2" y2="58" stroke="var(--text)" stroke-dasharray="2 2"/>`;
  });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} 72`); svg.setAttribute('class', 'chart season-map'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `The whole plan: ${n} weeks. Outlines are planned minutes, filled bars done. Dots are time trials, the triangle is the race.`);
  svg.innerHTML = svgIn;
  return section('The season', h('div', { class: 'card' }, svg,
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--navy)' } }), 'base'), h('span', {}, h('i', { style: { background: 'var(--z4)' } }), 'build'), h('span', {}, h('i', { style: { background: 'var(--accent)' } }), 'race-specific'), h('span', {}, h('i', { style: { background: 'var(--z2)' } }), 'taper')),
    h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, 'Outlines: planned. Filled: done. Dots: time trials. Dashed line: this week.')));
}

export { allSessions, icon, seg, parseTime };
