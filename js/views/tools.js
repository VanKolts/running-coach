// Pace calculator: distance and a time or a pace give the other, with even splits,
// and what the runner's current fitness says for each race distance.
// Maths: pace = time / distance; race equivalents from Daniels' VDOT (Daniels &
// Gilbert 1979), the same model the plan's paces use. Even pacing is the most
// reliable strategy for distance races (Abbiss & Laursen 2008, Sports Med 38:239).
import { get } from '../store.js';
import { h, list, row, section, seg, sheet } from '../ui.js';
import { predictTime } from '../science.js';
import { fmtTime, parseTime } from '../util.js';
import { GOALS } from '../plan.js';

const DISTS = [['1000', '1K'], ['5000', '5K'], ['10000', '10K'], ['21097.5', 'Half'], ['42195', 'Marathon'], ['other', 'Other']];
const RACES = [[5000, '5K'], [10000, '10K'], [21097.5, 'Half marathon'], [42195, 'Marathon']];

// "5:30" → 330 s; a pace typed as a plain number means minutes ("6" → 6:00).
const parsePace = str => {
  const t = parseTime(str);
  return t && t >= 120 && t <= 1200 ? t : null;
};
const paceText = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const kmText = m => m % 1000 ? (m / 1000).toFixed(m === 21097.5 || m === 42195 ? 1 : 2).replace(/\.?0+$/, '') + ' km' : `${m / 1000} km`;

// Split points: every km up to 10K, then every 5 km, always ending at the finish.
function splitPoints(m) {
  const step = m <= 10000 ? 1000 : 5000;
  const out = [];
  for (let d = step; d < m - 1; d += step) out.push(d);
  out.push(m);
  return out;
}

export function paceSheet() {
  const st = get();
  const goal = st.goal && GOALS[st.goal.type];
  const vdot = st.profile?.vdot;
  // Start on the runner's own race: its distance, and the goal time or today's predicted time.
  const startDist = goal?.distance || 21097.5;
  const startTime = st.goal?.targetSec || (vdot ? predictTime(vdot, startDist) : null);
  const f = {
    dist: DISTS.some(d => +d[0] === startDist) ? String(startDist) : 'other',
    other: DISTS.some(d => +d[0] === startDist) ? '' : String(startDist / 1000),
    knows: 'time',
    time: startTime ? fmtTime(startTime) : '',
    pace: '',
    exact: null, // the unrounded pace carried over from a time, until the pace is edited
  };
  sheet('Pace calculator', s => {
    const metres = () => f.dist === 'other' ? (parseFloat(f.other) || 0) * 1000 : +f.dist;
    const out = h('div', { class: 'calc-out', 'aria-live': 'polite' });
    const draw = () => {
      const m = metres();
      const t = f.knows === 'time' ? parseTime(f.time) : null;
      const p = f.knows === 'pace' ? (f.exact && paceText(f.exact) === f.pace.trim() ? f.exact : parsePace(f.pace)) : null;
      const pace = t && m ? t / (m / 1000) : p;
      const time = p && m ? p * (m / 1000) : t;
      if (!m || !pace || !time || pace < 120 || pace > 1200) {
        out.replaceChildren(h('p', { class: 'muted calc-wait' }, f.knows === 'time' ? 'Type a finish time, like 1:50:00 or 24:30.' : 'Type a pace per km, like 5:13.'));
        return;
      }
      const kmh = 3600 / pace;
      out.replaceChildren(...[
        h('div', { class: 'calc-big' },
          h('div', {}, h('span', {}, f.knows === 'time' ? 'Pace' : 'Finish time'), h('b', {}, f.knows === 'time' ? paceText(pace) : fmtTime(time)), h('small', {}, f.knows === 'time' ? 'per km' : kmText(m))),
          h('div', {}, h('span', {}, 'Per mile'), h('b', {}, paceText(pace * 1.609344)), h('small', {}, `${kmh.toFixed(1)} km/h`))),
        m >= 3000 ? section('Even splits', list(...splitPoints(m).map(d => row({ title: d === m ? 'Finish' : kmText(d), val: fmtTime(pace * d / 1000) })))) : null,
        m >= 3000 ? h('p', { class: 'small muted' }, 'Even pace is the most reliable way to race a distance. If anything, start a few seconds per km slower for the first kilometre, not faster.') : null].filter(Boolean));
    };
    const input = f.knows === 'time'
      ? h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Finish time', placeholder: 'h:mm:ss', value: f.time, oninput: e => { f.time = e.target.value; draw(); } })
      : h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Pace per km', placeholder: 'm:ss', value: f.pace, oninput: e => { f.pace = e.target.value; draw(); } });
    draw();
    return h('div', { class: 'calc' },
      section('Distance', seg(DISTS, f.dist, v => { f.dist = v; s.refresh(); }, 'distance')),
      f.dist === 'other' ? list(h('div', { class: 'row field' }, h('label', { class: 'title', for: 'calc-km' }, 'Distance'),
        h('input', { id: 'calc-km', type: 'number', inputmode: 'decimal', step: '0.1', min: '0.1', placeholder: 'km', value: f.other, oninput: e => { f.other = e.target.value; draw(); } }))) : null,
      section('I know my', seg([['time', 'Finish time'], ['pace', 'Pace']], f.knows, v => {
        // Carry the answer over, so switching doesn't lose it.
        const m = metres();
        if (v === 'pace' && parseTime(f.time) && m) { f.exact = parseTime(f.time) / (m / 1000); f.pace = paceText(f.exact); }
        if (v === 'time' && parsePace(f.pace) && m) f.time = fmtTime((f.exact && paceText(f.exact) === f.pace.trim() ? f.exact : parsePace(f.pace)) * m / 1000);
        f.knows = v; s.refresh();
      }, 'what you know')),
      list(h('div', { class: 'row field' }, h('label', { class: 'title' }, f.knows === 'time' ? 'Finish time' : 'Pace per km'), input)),
      out,
      vdot ? section('What your fitness says now', list(...RACES.map(([d, name]) => row({ title: name, meta: `${paceText(predictTime(vdot, d) / (d / 1000))} per km`, val: fmtTime(predictTime(vdot, d)) }))),
        h('p', { class: 'foot' }, `From your fitness (VDOT ${vdot.toFixed(1)}) using Daniels\u2019 tables. Each time assumes you have trained for that distance: the longer races need the long runs first.`)) : null);
  }, { tall: true });
}
