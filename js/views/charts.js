// The new charts and insight cards on Progress: daily effort with a headline, the
// effort river, pace against heart rate, best efforts, past you, long-run drift,
// what predicts a good run, sleep links, the race model and the timeline.

import { h, row, list, section, sheet, barChart, lineChart, expandable, icon } from '../ui.js';
import { isOn } from '../features.js';
import { runEffort } from '../effort.js';
import { hrZones } from '../science.js';
import { whyBtn } from './extras.js';
import { bestEfforts, paceAtHR, driftTrend, predictors, sleepDebt, sleepLink, raceModel, riverWeeks } from '../insights.js';
import { openRun } from './common.js';
import { ymd, fmtDate, fmtTime, fmtPace, addDays, daysBetween, parseYmd, mean, MONTHS } from '../util.js';

// A chart that needs more data: what it waits for, and how close it is.
export function fillsIn(have, need, unit, title, note) {
  const n = Math.min(have, need);
  return h('div', { class: 'card fills-in' },
    h('b', {}, title),
    h('div', { class: 'fi-row' }, h('span', { class: 'fi-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(need), 'aria-valuenow': String(n), 'aria-label': title }, h('i', { style: { width: Math.round(n / need * 100) + '%' } })), h('span', { class: 'fi-n' }, `${n} of ${need} ${unit}`)),
    note ? h('p', { class: 'small muted' }, note) : null);
}
const headline = text => text ? h('p', { class: 'chart-headline' }, text) : null;
const info = (title, ...paras) => h('button', { class: 'info-i', type: 'button', 'aria-label': 'About ' + title, onclick: () => sheet(title, () => h('div', { class: 'prose' }, ...paras.map(t => h('p', {}, t)))) }, icon('info'));
const isec = (title, why, ...kids) => { const el = section(title, ...kids); if (why) el.querySelector('h2')?.append(info(title, ...[].concat(why))); return el; };

// ---- Effort: one bar a day, and the river ----
export function effortCharts(el, st, { dailyInto = el } = {}) {
  const today = ymd();
  if (isOn('headlines')) {
    const days = 28;
    const data = Array.from({ length: days }, (_, i) => {
      const d = addDays(today, i - days + 1);
      const runs = st.runs.filter(r => r.date === d), cross = (st.cross || []).filter(c => c.date === d);
      const p = runs.reduce((a, r) => a + runEffort(r, st.profile).pts, 0) + cross.reduce((a, c) => a + c.pts, 0);
      return { label: String(parseYmd(d).getDate()), value: p, color: cross.length && !runs.length ? 'var(--tint)' : null, title: `${fmtDate(d, { day: true })}: ${p ? Math.round(p) + ' points' : 'rest'}${runs.length ? ` (${runs.length} run${runs.length > 1 ? 's' : ''})` : ''}${cross.length ? ' + other sport' : ''}` };
    });
    const prior = [0, 1, 2].map(k => data.slice(days - 14 - 7 * k, days - 7 - 7 * k).reduce((a, d) => a + d.value, 0));
    const wk = data.slice(-7).reduce((a, d) => a + d.value, 0), before = mean(prior);
    // Only compare with an average made of at least two weeks that had running in them.
    const ch = prior.filter(Boolean).length >= 2 && before ? wk / before - 1 : null;
    dailyInto.append(section('Effort each day', h('div', { class: 'card' }, whyBtn('effort'),
      headline(!wk ? 'No effort points in the last 7 days.' : ch == null ? null : Math.abs(ch) < 0.1 ? 'The last 7 days are about your usual.' : `The last 7 days are ${Math.round(Math.abs(ch) * 100)}% ${ch > 0 ? 'above' : 'below'} your 3-week average.`),
      expandable('Effort each day', o => barChart(data, { fmt: v => Math.round(v) + ' pts', label: 'effort points each day, last 4 weeks', labelEvery: o.width ? 2 : 4, ref: before ? { value: before / 7, label: 'average day' } : null, ...o }),
        { note: 'One bar per day. Light bars: other sport only. Gaps are rest days, which is where fitness is built.' }))));
  }
  if (isOn('river')) {
    const w = riverWeeks(st, 12, today);
    const weeksWith = w.filter(x => x.easy + x.mod + x.hard > 0).length;
    // One or two weeks of heart rate make a misleading split ("0% easy"): say how close it is instead.
    if (weeksWith < 3 && st.runs.length) el.append(section('Easy, moderate and hard', fillsIn(weeksWith, 3, 'weeks', 'Fills in after 3 weeks of runs with heart rate', 'Until then one or two runs would decide the split.')));
    else if (weeksWith) {
      const tot = w.reduce((a, x) => a + x.easy + x.mod + x.hard, 0), easy = w.reduce((a, x) => a + x.easy, 0);
      el.append(isec('Easy, moderate and hard', ['Twelve weeks of running minutes, split by heart-rate zone: easy (zones 1–2), moderate (zone 3) and hard (zones 4–5).', 'Both pyramidal and polarised training beat lots of moderate running. There is no strict 80/20 rule for you to hit: the thing to avoid is easy runs drifting into zone 3.'],
        h('div', { class: 'card' }, headline(`${Math.round(easy / tot * 100)}% of the last 12 weeks was easy.`), river(w),
          h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--z2)' } }), 'Easy'), h('span', {}, h('i', { style: { background: 'var(--z4)' } }), 'Moderate'), h('span', {}, h('i', { style: { background: 'var(--accent)' } }), 'Hard')))));
    }
  }
}

function river(w) {
  const W = 340, H = 120, max = Math.max(1, ...w.map(x => x.easy + x.mod + x.hard));
  const X = i => 6 + (W - 12) * i / Math.max(1, w.length - 1), Y = v => H - 16 - (H - 26) * v / max;
  const layer = (lo, hi, color) => {
    const top = w.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(hi(x)).toFixed(1)}`).join('');
    const bot = [...w].reverse().map((x, j) => `L${X(w.length - 1 - j).toFixed(1)},${Y(lo(x)).toFixed(1)}`).join('');
    return `<path d="${top}${bot}Z" fill="${color}" opacity="0.9"/>`;
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'running minutes per week by intensity, last 12 weeks');
  svg.innerHTML = layer(() => 0, x => x.easy, 'var(--z2)') + layer(x => x.easy, x => x.easy + x.mod, 'var(--z4)') + layer(x => x.easy + x.mod, x => x.easy + x.mod + x.hard, 'var(--accent)')
    + w.map((x, i) => i % 3 === (w.length - 1) % 3 ? `<text x="${X(i).toFixed(1)}" y="${H - 3}" text-anchor="middle">${parseYmd(x.mon).getDate()} ${MONTHS[parseYmd(x.mon).getMonth()]}</text>` : '').join('')
    + `<text x="2" y="10">${Math.round(max)} min</text>`;
  return svg;
}

// ---- Fitness: race model, best efforts, past you, scatter, drift ----
export function fitnessCharts(el, st) {
  const today = ymd(), z = hrZones(st.profile);
  if (isOn('model')) {
    const m = raceModel(st, today);
    if (m) el.append(isec('Your race model', ['Two models fitted to your own best efforts from the last 6 months, found inside any run.',
      `Riegel: time grows with distance to the power k. The usual k is 1.06; ${m.own ? `yours, fitted from your efforts, is ${m.k.toFixed(3)}. Above 1.06 means you slow more over distance than average: endurance is your gap. Below means speed is.` : 'there aren\u2019t enough different distances yet to fit your own, so 1.06 is used.'}`,
      'Critical speed: from efforts of 2 to 30 minutes, distance = CS × time + D′. CS is about the fastest pace you can hold for a long time; D′ is the extra distance you can cover above it before you have to slow (your "sprint tank").',
      'Both are estimates. They ignore hills, heat, wind and how well you pace, and they assume the training is done.'],
      h('div', { class: 'card' },
        h('div', { class: 'model-grid' },
          h('div', {}, h('span', {}, 'Riegel'), h('b', {}, fmtTime(m.half)), h('small', {}, `half marathon, k = ${m.k.toFixed(3)}${m.own ? '' : ' (standard)'}`)),
          m.halfCS ? h('div', {}, h('span', {}, 'Critical speed'), h('b', {}, `${fmtTime(m.halfCS[0])}–${fmtTime(m.halfCS[1])}`), h('small', {}, `CS ${fmtPace(1000 / m.CS)} · D′ ${Math.round(m.Dp)} m`)) : null,
          st.goal?.targetSec ? h('div', {}, h('span', {}, 'Your aim'), h('b', {}, fmtTime(st.goal.targetSec)), h('small', {}, m.half <= st.goal.targetSec ? 'the model says on track' : `${fmtTime(m.half - st.goal.targetSec)} to find by race day`)) : null),
        h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, `From ${m.pts.map(p => `${p.d >= 1000 ? p.d / 1000 + ' km' : p.d + ' m'} in ${fmtTime(p.t)}`).join(', ')}. When the two models disagree, the truth is usually between them.`))));
  }
  if (isOn('pbs')) {
    const b = bestEfforts(st.runs);
    if (b.length) el.append(isec('Best efforts', 'The fastest stretch of each distance inside any run, not just whole runs. From the Watch\u2019s distance samples, so GPS wobble can add or take a few seconds.',
      list(...b.map(x => row({ title: x.label, meta: `${fmtDate(x.run.date, { year: true })} · ${fmtPace(x.t / (x.d / 1000))}`, val: fmtTime(x.t), onclick: () => openRun(x.run.id) })))));
  }
  if (isOn('pastyou') && z) {
    const hr = z[1].hi - 5;
    const [now, then] = paceAtHR(st.runs, hr, today);
    if (now && then) {
      const d = then.pace - now.pace;
      el.append(isec('You against past you', 'Pace each easy run would have at the same heart rate, from its efficiency factor (speed divided by heart rate). The median of each window, so one odd run doesn\u2019t swing it. Wrist heart rate is accurate to about 4 bpm averaged over many runs.',
        h('div', { class: 'card' }, headline(Math.abs(d) < 3 ? `About the same pace at ${hr} bpm as 3–5 months ago.` : `At ${hr} bpm you run ${fmtTime(Math.abs(d))}/km ${d > 0 ? 'faster' : 'slower'} than 3–5 months ago.`),
          h('div', { class: 'model-grid' }, h('div', {}, h('span', {}, 'Last 4 weeks'), h('b', {}, fmtPace(now.pace)), h('small', {}, `${now.n} easy runs`)), h('div', {}, h('span', {}, '3–5 months ago'), h('b', {}, fmtPace(then.pace)), h('small', {}, `${then.n} easy runs`))))));
    }
  }
  if (isOn('scatter') && z) {
    const easy = st.runs.filter(r => r.avgHR && r.distance && r.duration >= 15 * 60 && r.kind !== 'race' && r.kind !== 'time trial' && r.avgHR <= z[2].hi && daysBetween(r.date, today) < 365);
    if (easy.length >= 6) {
      const pt = r => ({ x: r.duration / (r.distance / 1000), y: r.avgHR, title: `${fmtDate(r.date, { year: true })}: ${fmtPace(r.duration / (r.distance / 1000))} at ${r.avgHR} bpm` });
      const age = r => daysBetween(r.date, today);
      el.append(isec('Pace against heart rate', 'Every easy run in the last year as a dot: pace across, average heart rate up. As you get fitter the cloud moves left (faster) or down (lower heart rate). Darker dots are more recent.',
        h('div', { class: 'card' }, expandable('Pace against heart rate', o => lineChart([
          { points: easy.filter(r => age(r) >= 90).map(pt), dotsOnly: true, color: 'var(--z2)', r: 3, name: 'Older' },
          { points: easy.filter(r => age(r) >= 30 && age(r) < 90).map(pt), dotsOnly: true, color: 'var(--z4)', r: 3, name: '1–3 months' },
          { points: easy.filter(r => age(r) < 30).map(pt), dotsOnly: true, color: 'var(--accent)', r: 3.5, name: 'Last month' }],
        { invert: false, xFmt: v => fmtTime(v), tipX: v => fmtPace(v), yFmt: v => Math.round(v) + '', yNice: [2, 5, 10], label: 'pace against heart rate for easy runs', ...o })),
          h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--accent)' } }), 'last month'), h('span', {}, h('i', { style: { background: 'var(--z4)' } }), '1–3 months'), h('span', {}, h('i', { style: { background: 'var(--z2)' } }), 'older')))));
    }
  }
  if (isOn('drift')) {
    const d = driftTrend(st.runs);
    if (d.length >= 3) {
      const first = mean(d.slice(0, 3).map(x => x.dc)), last = mean(d.slice(-3).map(x => x.dc));
      el.append(isec('Long-run drift', 'How much your heart rate climbs against pace in the second half of runs over an hour (aerobic decoupling). Under 5% means good endurance; it falls as your base grows, and rises in heat or when tired.',
        h('div', { class: 'card' }, headline(`Last three long runs: ${(last * 100).toFixed(1)}% drift${d.length >= 6 ? `, ${last < first ? 'down' : 'up'} from ${(first * 100).toFixed(1)}%` : ''}.`),
          expandable('Long-run drift', o => lineChart([{ points: d.map(x => ({ x: parseYmd(x.r.date).getTime() / 864e5, y: x.dc * 100, title: `${fmtDate(x.r.date, { year: true })}: ${(x.dc * 100).toFixed(1)}%` })), dots: true, color: 'var(--navy)' }],
            { xFmt: x => { const t = new Date(x * 864e5); return `${t.getDate()} ${MONTHS[t.getMonth()]}`; }, yFmt: v => v.toFixed(0) + '%', label: 'heart-rate drift on long runs', ...o })))));
    }
  }
  if (isOn('predict')) {
    const p = predictors(st);
    el.append(isec('What predicts a good run', ['A good run here is one that felt easier than your heart rate says (your rating against the heart-rate estimate). For each factor, the app compares runs with and without it.', 'With a few dozen runs this is a hint, not proof: small samples often show differences that aren\u2019t real.'],
      p.factors.length ? list(...p.factors.map(f => row({ title: f.name, meta: `Runs after ${f.yes} felt ${Math.abs(f.d).toFixed(1)} points ${f.d < 0 ? 'easier' : 'harder'} than after ${f.no} (${f.n[0]} against ${f.n[1]} runs).` })))
        : fillsIn(p.n, 12, 'rated runs', 'Unlocks after 12 rated runs with heart rate', 'Rate how each run felt when you finish it.')));
  }
}

// ---- Health: sleep debt and the sleep–running link ----
export function sleepCards(el, st) {
  if (!isOn('sleeplink')) return;
  const d = sleepDebt(st), l = sleepLink(st);
  if (!d && !l) return;
  const hm = v => { const m = Math.round(Math.abs(v) * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
  el.append(section('Sleep and running', list(
    d ? row({ title: d.debt > 0.5 ? `${hm(d.debt)} short of 8½ h a night this week` : 'No sleep debt this week', meta: d.debt > 2 ? 'An earlier night or two at the weekend helps; one long lie-in doesn\u2019t fully make it up.' : `Averaging ${hm(d.avg)} over ${d.nights} nights.` }) : null,
    l ? row({ title: l.best > l.rest + 0.25 ? `Your three best runs came after ${hm(l.best)} of sleep` : 'Your best runs don\u2019t line up with sleep yet', meta: `Your other rated runs: ${hm(l.rest)} the night before (${l.n} runs, last 2 months).` }) : null)));
}

// ---- the timeline: one scroll of your training life ----
export function timelineSheet(st) {
  sheet('Timeline', () => {
    const ev = [];
    for (const r of st.runs) if (r.kind === 'race' || r.kind === 'time trial' || r.duration >= 80 * 60) ev.push({ date: r.date, ic: r.kind === 'race' ? 'trophy' : r.kind === 'time trial' ? 'bolt' : 'run', text: `${r.kind === 'race' ? 'Race' : r.kind === 'time trial' ? 'Time trial' : 'Long run'}: ${(r.distance / 1000).toFixed(1)} km in ${fmtTime(r.duration)}`, run: r.id });
    for (const n of st.niggles) ev.push({ date: n.date, ic: 'x', text: `Niggle: ${n.where}${n.resolved ? `, better ${fmtDate(n.resolved)}` : ''}` });
    for (const w of st.plan?.weeks || []) { if (w.sessions.some(s => s.skipped === 'ill')) ev.push({ date: w.monday, ic: 'heart', text: `Week ${w.n}: ill` }); if (w.sessions.some(s => s.skipped === 'injured')) ev.push({ date: w.monday, ic: 'x', text: `Week ${w.n}: rested an injury` }); }
    for (const c of st.plan?.changes || []) ev.push({ date: c.date, ic: 'sync', text: c.text });
    if (st.plan) ev.push({ date: st.plan.start, ic: 'plan', text: 'Plan started' });
    if (st.goal?.date) ev.push({ date: st.goal.date, ic: 'trophy', text: 'Race day' });
    ev.sort((a, b) => b.date.localeCompare(a.date));
    if (!ev.length) return h('p', { class: 'muted' }, 'Races, long runs, niggles, illness and plan changes show up here.');
    let ym = null;
    return h('div', { class: 'timeline' }, ...ev.flatMap(e => {
      const out = [];
      if (e.date.slice(0, 7) !== ym) { ym = e.date.slice(0, 7); out.push(h('h3', { class: 'tl-month' }, parseYmd(ym + '-01').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))); }
      out.push(h(e.run ? 'button' : 'div', { class: 'tl-item', type: e.run ? 'button' : null, onclick: e.run ? () => openRun(e.run) : null }, h('span', { class: 'tl-dot' }, icon(e.ic)), h('div', {}, h('b', {}, fmtDate(e.date, { day: true })), h('span', {}, e.text))));
      return out;
    }));
  }, { tall: true });
}
