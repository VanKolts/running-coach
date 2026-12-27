// The Effort tab, and the "how hard did it feel?" rating used after each run.

import { get, update } from '../store.js';
import { h, row, section, list, sheet, barChart, expandable, icon } from '../ui.js';
import { haptic } from '../native.js';
import { runEffort, weeklyEffort, effortVerdict, RPE_WORDS, estimateRpe } from '../effort.js';
import { fmtDate, fmtTime, ymd, daysBetween, parseYmd } from '../util.js';
import { loadGuard, KM_CEILING } from '../guards.js';
import { isOn } from '../features.js';
import { openRun, rpeDial } from './common.js';

const VERDICT = {
  new: ['blue', 'Building your baseline', 'After two weeks of runs the app can tell you whether a week is too much or too little.'],
  light: ['blue', 'A light week', 'Less than your usual. Fine for a recovery week; otherwise there is room for more.'],
  steady: ['green', 'About right', 'In your steady range: enough to improve, not so much it piles up.'],
  high: ['orange', 'On the high side', 'More than usual. Keep the next few days easy and sleep well.'],
  'too much': ['red', 'Too much, too soon', 'A big jump on your last four weeks. Sudden jumps are linked to more running injuries, so ease off for a few days.'],
};

export function effortTab(el, st, { detail = el } = {}) {
  const today = ymd();
  const v = effortVerdict(st, today);
  let [tone, title, text] = VERDICT[v.level];
  // A jump the plan asked for (this week within 15% of it) is the plan building, not a
  // mistake: say so, in orange, and keep the warning about easy runs.
  const onPlan = v.cur?.planned && v.cur.pts <= v.cur.planned * 1.15;
  if (onPlan && (v.level === 'too much' || v.level === 'high')) {
    tone = 'orange'; title = 'A step up, as planned';
    text = 'More than your last four weeks, but it is what the plan asks. Keep easy runs truly easy and sleep well this week.';
  }
  const max = Math.max(v.hi || 0, v.last7, 1) * 1.25;
  const pct = x => Math.min(100, x / max * 100) + '%';
  el.append(h('div', { class: 'effort-hero tone-' + tone },
    h('div', { class: 'eh-top' }, h('div', {}, h('div', { class: 'eh-k' }, 'Last 7 days'), h('div', { class: 'eh-v' }, h('b', {}, v.last7), h('span', {}, 'effort points'))),
      h('button', { class: 'icon-btn info', type: 'button', 'aria-label': 'How effort points work', onclick: explain }, icon('info'))),
    h('div', { class: 'eh-gauge' },
      v.base ? h('i', { class: 'eh-band', style: { left: pct(v.lo), width: `calc(${pct(v.hi)} - ${pct(v.lo)})` } }) : null,
      h('i', { class: 'eh-fill', style: { width: pct(v.last7) } })),
    v.base ? h('div', { class: 'eh-scale' }, h('span', {}, '0'), h('span', { style: { left: pct(v.lo) } }, v.lo), h('span', { style: { left: pct(v.hi) } }, v.hi)) : null,
    h('div', { class: 'eh-verdict' }, h('b', {}, title), h('span', {}, text)),
    // This week against the plan, then the guardrails as four boxes.
    v.cur?.planned ? h('div', { class: 'eh-plan' }, h('span', {}, 'This week'), h('b', {}, `${v.cur.pts} of about ${v.cur.planned} planned points`), h('i', { style: { width: Math.min(100, Math.round(v.cur.pts / v.cur.planned * 100)) + '%' } })) : null,
    guardTiles(st, today)));

  // Twelve weeks.
  const weeks = weeklyEffort(st, 12, today);
  if (weeks.some(w => w.pts)) el.append(section('Weekly effort', h('div', { class: 'card' },
    expandable('Weekly effort', o => barChart(weeks.map(w => ({ label: String(parseYmd(w.mon).getDate()), value: w.pts, value2: w.planned || 0, title: `Week of ${fmtDate(w.mon)}: ${w.pts} points${w.planned ? ` of ${w.planned} planned` : ''}` })), { fmt: v => Math.round(v) + ' pts', label: 'effort points per week', ...o })),
    h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, 'Narrow bars: what you did. Wide bars behind: what the plan asked for.'))));

  // Runs this fortnight, with their points; unrated ones can be rated here.
  const recent = st.runs.filter(r => daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) < 14);
  if (recent.length) detail.append(section('Recent runs', list(...recent.map(r => {
    const e = runEffort(r, st.profile);
    return row({ title: fmtDate(r.date, { day: true }), meta: `${r.distance ? (r.distance / 1000).toFixed(1) + ' km · ' : ''}${fmtTime(r.duration)}${r.rpe ? ` · felt ${r.rpe}/10` : ' · tap to rate'}`, val: `${e.pts} pts`, onclick: () => r.rpe ? openRun(r.id) : rateSheet(r.id) });
  }))));
}

// The four guardrails as small boxes inside the verdict card; tap one for why it matters.
function guardTiles(st, today) {
  if (!isOn('guards')) return null;
  const g = loadGuard(st, today);
  const warn = id => g.lines.some(l => l.id === id);
  const T = [
    { k: 'This week vs last', v: `${g.w0} / ${g.w1}`, sub: 'effort points', ok: !warn('week') && !warn('two'),
      why: ['Effort points in the last 7 days against the 7 before.', 'Big jumps from one week to the next are linked with more injuries in studies of runners. Keep jumps under about 20%, unless the plan is stepping up on purpose.'] },
    { k: 'Average week', v: g.base != null ? String(g.base) : '–', sub: 'the 4 weeks before', ok: true,
      why: ['Your average week over the four weeks before this one, in effort points.', 'The verdict above compares the last 7 days with this.'] },
    { k: 'Distance, 7 days', v: `${g.km.toFixed(1)} km`, sub: `ceiling about ${KM_CEILING} km`, ok: !warn('ceiling'),
      why: [`A soft ceiling of about ${KM_CEILING} km a week for a teenage runner.`, 'Above it, the risk of bone stress injuries rises while bones are still growing.'] },
    { k: 'Longest in 30 days', v: g.longest ? `${Math.round(g.longest)} min` : '–', sub: g.longest ? `next long run under ${Math.round(g.longest * 1.1)} min` : 'no runs yet', ok: !warn('long'),
      why: ['Your longest run in the last 30 days, by time.', 'In a 2025 study of 5,205 runners, single runs more than 10% longer than this raised injury rates by about half.'] },
  ];
  return h('div', { class: 'eh-guards' },
    h('div', { class: 'eh-grid' }, ...T.map(t => h('button', { class: 'eh-g' + (t.ok ? '' : ' warn'), type: 'button', onclick: () => sheet(t.k, () => h('div', { class: 'prose' }, ...t.why.map(p => h('p', {}, p)), h('p', { class: 'small muted' }, 'A guide, not a prediction: no number makes a week safe or unsafe.'))) },
      h('span', { class: 'eh-gk' }, t.k, h('em', {}, t.ok ? '\u2713' : '!')), h('b', {}, t.v), h('span', { class: 'eh-gs' }, t.sub)))),
    ...g.lines.map(l => h('p', { class: 'eh-warn' }, h('span', { class: 'badge warn' }, '!'), ' ', l.text)));
}

function explain() {
  sheet('Effort points', () => h('div', { class: 'prose' },
    h('p', {}, 'Each minute of running counts, weighted by how hard it was. An easy 30 minutes is about 45 points; a tempo session about 100; a hard 5K test about 120.'),
    h('p', {}, h('b', {}, 'Heart rate: '), 'zone 1 counts 1 a minute, zone 2 1.5, zone 3 2.5, zone 4 4 and zone 5 6, because harder minutes cost disproportionately more.'),
    h('p', {}, h('b', {}, 'Your rating: '), 'after each run, rate how hard it felt from 1 to 10. With heart rate, the two are averaged, so heat, hills and tired legs count too. Without heart rate, pace against your training paces is used.'),
    h('p', {}, h('b', {}, 'The verdict: '), 'the last 7 days against your average week over the 4 before. Between 0.8 and 1.3 times is the steady range; much more than 1.5 is a jump worth easing off.')));
}

// The 1–10 rating, as a dial with the word for the number in the middle.
export function rateRow(runId, { onDone } = {}) {
  const run = get().runs.find(r => r.id === runId);
  const guess = run && !run.rpe ? estimateRpe(run, get().profile) : null;
  const word = h('div', { class: 'rpe-word' }, run?.rpe ? `${run.rpe}: ${RPE_WORDS[run.rpe]}` : 'How hard did it feel?',
    guess ? h('span', { class: 'rpe-guess' }, `Heart rate says about ${guess}`) : null);
  const set = n => {
    update(x => { const r = x.runs.find(q => q.id === runId); if (r) r.rpe = n; });
    word.textContent = `${n}: ${RPE_WORDS[n]}`;
    word.classList.remove('saved'); void word.offsetWidth; word.classList.add('saved');
    haptic('success');
    onDone?.(n);
  };
  // Spin or tap the dial; the word follows as it turns, and it saves when it stops.
  const d = rpeDial(run?.rpe || guess || 5, set, { onchange: n => { word.firstChild.textContent = `${n}: ${RPE_WORDS[n]}`; } });
  return h('div', { class: 'rpe' }, word, d, h('div', { class: 'rpe-hint' }, run?.rpe ? 'Spin to change' : 'Spin to your number, or tap it'));
}

export function rateSheet(runId) {
  const r = get().runs.find(x => x.id === runId);
  if (!r) return;
  sheet('How did it feel?', s => h('div', {},
    h('p', { class: 'muted' }, `${fmtDate(r.date, { day: true })} · ${r.distance ? (r.distance / 1000).toFixed(1) + ' km in ' : ''}${fmtTime(r.duration)}`),
    rateRow(runId, { onDone: () => setTimeout(() => s.close(), 450) }),
    h('p', { class: 'small muted' }, '1 is barely running, 3 easy chatting, 5 hard work, 7 very hard, 10 all out.')));
}

/** The newest run, if it still needs a rating: from the last two days, not rated, and not
 *  already waved past in the review. Older ones, and a second copy of a run you did rate,
 *  are never asked about. */
export function unrated(st, today = ymd()) {
  const at = r => r.start || r.date;
  const r = st.runs.filter(q => q.date <= today && !q.cross).reduce((a, q) => (!a || at(q) > at(a) ? q : a), null);
  if (!r || r.rpe || r.review || daysBetween(r.date, today) > 2) return null;
  return st.runs.some(q => q !== r && q.date === r.date && q.rpe && Math.abs((q.duration || 0) - (r.duration || 0)) < 180) ? null : r;
}

