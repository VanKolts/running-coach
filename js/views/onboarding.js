// First-run questions -> profile, goal and plan. Also used for "New plan".

import { get, update, addRuns, latestMetric } from '../store.js';
import { h, section, sheet, seg, chips, inputRow, toast, list, row } from '../ui.js';
import { GOALS, generatePlan } from '../plan.js';
import { vdotFromRace, estimateMaxHR, predictTime } from '../science.js';
import { ymd, nextMonday, addDays, parseTime, fmtTime, uuid, DAY_NAMES, fmtDate, daysBetween } from '../util.js';
import { importSheet } from './common.js';

// Sensible starting answers for each level, so most people only adjust them.
const LEVEL_DEFAULTS = { new: { runsNow: 1, longest: 10, typical: 10 }, returning: { runsNow: 2, longest: 30, typical: 25 }, regular: { runsNow: 4, longest: 60, typical: 40 } };
// A usual week for a given number of runs (Mon = 1 ... Sun = 0), long run on Sunday.
const DAY_PATTERNS = { 2: [3, 0], 3: [2, 4, 0], 4: [2, 4, 6, 0], 5: [1, 2, 4, 6, 0], 6: [1, 2, 3, 4, 6, 0], 7: [1, 2, 3, 4, 5, 6, 0] };
// How far ahead a race usually is when there's no date yet.
const RACE_WEEKS = { c25k: 12, '5k': 10, '10k': 12, '10mile': 14, half: 16, marathon: 18, '50k': 20 };
const sundayAfter = (date, weeks) => { const d = addDays(date, 7 * weeks); const dow = new Date(d + 'T12:00:00').getDay(); return addDays(d, (7 - dow) % 7); };

const RACE_DIST = [['5000', '5K'], ['10000', '10K'], ['16093', '10 miles'], ['21097.5', 'Half'], ['42195', 'Marathon']];

export function startOnboarding({ planOnly = false } = {}) {
  const st = get();
  const p = st.profile || {};
  const old = st.plan?.input || {};
  const f = {
    level: p.level || null,
    age: p.age || '', weight: p.weight || '',
    goal: st.goal?.type || null, date: st.goal?.date || addDays(ymd(), 7 * 16), target: st.goal?.targetSec ? fmtTime(st.goal.targetSec) : '', weeks: 12,
    runsNow: old.runsNow ?? 3, longest: old.currentLongest || 30, typical: old.typicalRun || 25, fromLog: false,
    raceDist: '5000', raceTime: '', raceDate: ymd(),
    restHR: p.restHR || latestMetric('rhr')?.value || '', maxHR: p.maxHR || (Math.max(0, ...(st.runs || []).map(r => r.maxHR || 0)) || ''), maxKnown: !!p.maxHR,
    touched: {},
    runDays: old.runDays || [2, 4, 6, 0], longDay: old.longDay ?? 0, strengthDays: old.strengthDays || [1, 5], strength: old.strength !== false,
    start: nextMonday(ymd()), softGround: p.softGround ?? true, dumbbellStep: p.dumbbellStep || 2, equipment: p.equipment || 'dumbbells',
  };
  // Fill "your running now" from the log when there are recent runs.
  const recent = (st.runs || []).filter(r => r.date <= ymd() && daysBetween(r.date, ymd()) <= 30 && r.duration > 0);
  if (recent.length) {
    const mins = recent.map(r => r.duration / 60).sort((a, b) => a - b);
    f.longest = Math.round(mins[mins.length - 1]);
    f.typical = Math.round(mins[Math.floor(mins.length / 2)]);
    f.runsNow = Math.max(1, Math.round(recent.length / (30 / 7)));
    f.fromLog = true;
  }
  let step = planOnly && p.level ? 1 : 0;
  const steps = ['level', 'goal', 'now', 'heart', 'week'];

  const go = (s, dir) => { step += dir; s.step(dir); };
  // Keep strength on two free days when the run days change.
  const fixStrength = () => {
    const free = [1, 3, 5, 2, 4, 6, 0].filter(d => !f.runDays.includes(d));
    if (f.strengthDays.filter(d => free.includes(d)).length < Math.min(2, free.length)) f.strengthDays = free.slice(0, 2);
  };
  const pickLevel = (s, v) => {
    f.level = v;
    if (!f.fromLog && !f.touched.now) Object.assign(f, LEVEL_DEFAULTS[v]);
    if (!f.touched.days) f.runDays = v === 'new' ? [2, 4, 6] : DAY_PATTERNS[Math.min(7, Math.max(3, f.runsNow))] || [2, 4, 6, 0];
    if (!f.runDays.includes(f.longDay)) f.longDay = f.runDays[f.runDays.length - 1];
    fixStrength();
    s.refresh();
  };
  const pickGoal = (s, k) => {
    f.goal = k;
    if (!f.touched.date && RACE_WEEKS[k]) f.date = sundayAfter(ymd(), RACE_WEEKS[k]);
    s.refresh();
  };

  sheet('Your running', s => {
    s.setTitle(['About you', 'Your goal', 'Your running now', 'Heart rate', 'Your week'][step]);
    const err = h('div', { class: 'warnbox', style: { display: 'none', marginTop: '12px' } });
    const nav = (canNext, nextLabel = 'Next') => h('div', { class: 'btn-row', style: { marginTop: '18px' } },
      step > 0 ? h('button', { class: 'btn secondary', type: 'button', onclick: () => go(s, -1) }, 'Back') : null,
      h('button', { class: 'btn', type: 'button', style: { flex: 1 }, onclick: () => {
        const msg = canNext();
        if (msg) { err.textContent = msg; err.style.display = ''; return; }
        if (step < steps.length - 1) go(s, 1); else finish(s);
      } }, nextLabel));
    const dots = h('p', { class: 'small muted', style: { margin: '0 0 10px' } }, `Step ${step + 1} of ${steps.length}`);

    if (steps[step] === 'level') {
      const opt = (v, t, d) => h('button', { class: 'choice', type: 'button', 'aria-pressed': String(f.level === v), onclick: () => pickLevel(s, v) }, h('b', {}, t), h('span', {}, d));
      return h('div', {}, dots,
        opt('new', 'New to running', "I can't run 20 minutes non-stop yet, or I've only just started."),
        opt('returning', 'Coming back', "I've run before but not regularly lately, or I've had a break."),
        opt('regular', 'Running regularly', 'I run 3+ times a week and have done for a few months.'),
        h('div', { class: 'list', style: { marginTop: '10px' } },
          inputRow('Age', h('input', { type: 'number', inputmode: 'numeric', value: f.age, placeholder: 'optional', oninput: e => { f.age = e.target.value; } }), 'Used for heart-rate estimates and growth-related advice'),
          inputRow('Body weight', h('input', { type: 'number', inputmode: 'decimal', value: f.weight, placeholder: 'kg, optional', oninput: e => { f.weight = e.target.value; } }), 'For strength starting weights')),
        h('p', { class: 'small muted' }, 'Already used this app? ', h('button', { class: 'btn plain', type: 'button', onclick: () => { s.close(); importSheet(); } }, 'Load a backup instead')),
        err, nav(() => f.level ? null : 'Pick the one closest to you.'));
    }
    if (steps[step] === 'goal') {
      // Show the goals most people at this level pick first.
      const order = f.level === 'new' ? ['Start running', 'Get fitter', 'Race'] : f.level === 'regular' ? ['Race', 'Get fitter', 'Start running'] : ['Get fitter', 'Race', 'Start running'];
      const groups = [...new Set(Object.values(GOALS).map(g => g.group))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
      const G = GOALS[f.goal];
      return h('div', {}, dots,
        ...groups.map(gr => section(gr, ...Object.entries(GOALS).filter(([, g]) => g.group === gr).map(([k, g]) =>
          h('button', { class: 'choice', type: 'button', 'aria-pressed': String(f.goal === k), onclick: () => pickGoal(s, k) }, h('b', {}, g.label), h('span', {}, g.blurb))))),
        G ? section(G.race ? 'Race details' : 'How long', h('div', { class: 'list' },
          G.race ? inputRow('Race date', h('input', { type: 'date', value: f.date, min: addDays(ymd(), 14), onchange: e => { f.date = e.target.value; f.touched.date = true; } }), 'No race yet? Keep this date and change it later.') : null,
          G.race && G.distance ? inputRow('Target time', h('input', { type: 'text', value: f.target, placeholder: 'optional, e.g. 1:50:00', oninput: e => { f.target = e.target.value; } }), 'Leave blank and the app suggests one from your data') : null,
          !G.race ? inputRow('Weeks', h('input', { type: 'number', min: 4, max: 30, value: f.weeks || G.weeks, oninput: e => { f.weeks = +e.target.value; } })) : null,
          inputRow('Start on', h('input', { type: 'date', value: f.start, onchange: e => { f.start = e.target.value; } }), 'Plans start on a Monday'))) : null,
        err, nav(() => {
          if (!f.goal) return 'Pick a goal.';
          if (GOALS[f.goal].race && (!f.date || daysBetween(ymd(), f.date) < 14)) return 'Pick a race date at least 2 weeks away.';
          if (f.target && !parseTime(f.target)) return 'Target time should look like 24:00 or 1:50:00.';
          return null;
        }));
    }
    if (steps[step] === 'now') {
      // Live preview: what the plan will start with, from these answers.
      const preview = h('div', { class: 'infobox', style: { marginTop: '12px' }, 'aria-live': 'polite' });
      const showPreview = () => {
        preview.replaceChildren();
        let plan = null;
        try { plan = generatePlan(planInput()); } catch { /* incomplete answers */ }
        const w1 = plan?.weeks.find(w => !w.meta?.rw), B = plan?.build;
        if (!plan || !w1) { preview.append('Fill these in to see how your plan starts.'); return; }
        const rw = plan.weeks[0].meta?.rw;
        preview.append(h('b', {}, 'So your plan starts like this'), h('ul', { style: { margin: '6px 0 0', paddingLeft: '18px' } },
          rw ? h('li', {}, `Run/walk first (for ${plan.weeks.filter(w => w.meta?.rw).length} weeks), because you can't run 20 minutes non-stop yet.`) : null,
          h('li', {}, `First long run: ${w1.meta.long} min, just above your longest (one run should never be more than 10% longer than your longest recent one). It grows to ${B.longPeak} min by week ${B.peakWeek}.`),
          w1.meta.easy != null ? h('li', {}, B.easyPeak > w1.meta.easy ? `Easy runs: ${w1.meta.easy} min, going up 5 min after each lighter week to ${B.easyPeak} min.` : `Easy runs: ${w1.meta.easy} min, your normal run. They stay there while the long run grows.`) : null),
          h('p', { class: 'small', style: { margin: '6px 0 0' } }, `With ${f.runDays.length} runs a week. You can change the days in the last step.`));
      };
      const numIn = (key, attrs) => h('input', { type: 'number', inputmode: 'numeric', value: f[key], ...attrs, oninput: e => {
        f[key] = +e.target.value; f.touched.now = true;
        if (key === 'runsNow' && !f.touched.days && f.level !== 'new') { f.runDays = DAY_PATTERNS[Math.min(7, Math.max(3, f[key]))]; f.longDay = 0; fixStrength(); }
        showPreview();
      } });
      showPreview();
      return h('div', {}, dots,
        f.fromLog ? h('p', { class: 'small muted', style: { margin: '0 0 8px' } }, 'Filled in from the runs in your log. Change anything that looks wrong.') : null,
        section('Your running in the last month', h('div', { class: 'list' },
          inputRow('Runs a week', numIn('runsNow', { min: 0, max: 14 }), 'On average. 0 is fine if you have had a break.'),
          inputRow('Longest run', numIn('longest', { min: 0, max: 300 }), 'Minutes, your single longest run in the last 30 days (Fitness app → Workouts). The first long run starts just above it.'),
          inputRow('A normal run', numIn('typical', { min: 0, max: 200 }), 'Minutes, how long most of your runs last. Easy runs start near this.'))),
        preview,
        section('A recent all-out run (optional, gives your paces)', h('div', { class: 'list' },
          inputRow('Distance', h('select', { onchange: e => { f.raceDist = e.target.value; } }, ...RACE_DIST.map(([v, t]) => h('option', { value: v, selected: v === f.raceDist }, t)))),
          inputRow('Time', h('input', { type: 'text', value: f.raceTime, placeholder: 'e.g. 24:50', oninput: e => { f.raceTime = e.target.value; } })),
          inputRow('Date', h('input', { type: 'date', value: f.raceDate, max: ymd(), onchange: e => { f.raceDate = e.target.value; } })))),
        h('p', { class: 'foot small muted' }, 'This sets the pace of every session (easy, tempo, intervals). No recent time? Leave it blank: sessions will use effort and heart rate, and the first time trial sets your paces.'),
        err, nav(() => f.raceTime && !parseTime(f.raceTime) ? 'Time should look like 24:50.' : null));
    }
    if (steps[step] === 'heart') {
      return h('div', {}, dots,
        h('div', { class: 'list' },
          inputRow('Resting heart rate', h('input', { type: 'number', inputmode: 'numeric', value: f.restHR, placeholder: 'bpm', oninput: e => { f.restHR = e.target.value; } }), 'Health app → Heart → Resting Heart Rate'),
          inputRow('Highest heart rate seen', h('input', { type: 'number', inputmode: 'numeric', value: f.maxHR, placeholder: 'bpm', oninput: e => { f.maxHR = e.target.value; } }), 'The peak from your hardest recent run or race')),
        h('div', { class: 'infobox', style: { marginTop: '12px' } }, 'Why the highest you have actually seen: formulas like 220 − age are wrong by 10 bpm or more for many people, and a max set too low makes every run look like zone 5. If you leave it blank, the app estimates it and tells you when your runs show it is too low.'),
        err, nav(() => null));
    }
    // week
    return h('div', {}, dots,
      section('Which days can you run?', chips([1, 2, 3, 4, 5, 6, 0].map(d => [d, DAY_NAMES[d]]), f.runDays, v => { f.runDays = v; f.touched.days = true; if (!v.includes(f.longDay)) f.longDay = v[v.length - 1]; s.refresh(); })),
      h('p', { class: 'foot small muted' }, f.level === 'new' ? 'Three days with rest days between is ideal to start.' : 'More days means more easy running, not more hard sessions: the plan never has more than two hard sessions a week.'),
      section('Long run day', seg(f.runDays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => [d, DAY_NAMES[d]]), f.longDay, v => { f.longDay = v; }, 'long run day')),
      section('Strength', h('div', { class: 'list' },
        inputRow('20 min, twice a week', h('input', { type: 'checkbox', checked: f.strength, style: { width: '24px', height: '24px' }, onchange: e => { f.strength = e.target.checked; s.refresh(); } }), 'Makes you more efficient and less injury-prone. Equipment and weights are in Settings.'))),
      f.strength ? section('Strength days', chips([1, 2, 3, 4, 5, 6, 0].filter(d => !f.runDays.includes(d)).map(d => [d, DAY_NAMES[d]]), f.strengthDays.filter(d => !f.runDays.includes(d)), v => { f.strengthDays = v; })) : null,
      err, nav(() => f.runDays.length < 2 ? 'Pick at least two days.' : f.runDays.length > 7 ? null : null, 'Make my plan'));
  }, { closeLabel: 'Close', tall: true });

  function planInput() {
    const G = GOALS[f.goal];
    return {
      goal: { type: f.goal, date: G.race ? f.date : null, targetSec: parseTime(f.target) || null },
      start: f.start, level: f.level, runDays: f.runDays, longDay: f.longDay, qualityDay: null,
      strengthDays: f.strength ? f.strengthDays : [], strength: f.strength,
      currentLongest: f.longest || 0, typicalRun: f.typical || 20, runsNow: Number.isFinite(f.runsNow) ? f.runsNow : null,
      weeks: G.race ? null : f.weeks || G.weeks,
    };
  }

  function finish(s) {
    const n = v => { const x = parseFloat(v); return isFinite(x) && x > 0 ? x : null; };
    const age = n(f.age);
    let maxHR = n(f.maxHR), maxEst = false;
    if (!maxHR && age) { maxHR = estimateMaxHR(age); maxEst = true; }
    const raceSec = parseTime(f.raceTime);
    const vdot = raceSec ? vdotFromRace(+f.raceDist, raceSec) : get().profile?.vdot || null;
    const G = GOALS[f.goal];
    let plan;
    const input = planInput();
    try { plan = generatePlan(input); } catch (e) { toast(e.message); return; }
    update(x => {
      x.profile = {
        ...(x.profile || {}), level: f.level, age, weight: n(f.weight),
        restHR: n(f.restHR), maxHR, maxEstimated: maxEst, zonesMode: x.profile?.zonesMode || 'hrr',
        softGround: f.softGround, dumbbellStep: f.dumbbellStep, equipment: f.equipment,
      };
      if (raceSec) {
        x.profile.vdot = vdot; x.profile.vdotDate = f.raceDate;
        x.profile.vdotFrom = `${RACE_DIST.find(r => r[0] === f.raceDist)[1]} in ${fmtTime(raceSec)} on ${fmtDate(f.raceDate, { year: true })}`;
        // Keep the effort in the log so projections have a starting point.
        addRuns([{ id: uuid(), source: 'manual', kind: 'time trial', date: f.raceDate, start: `${f.raceDate}T12:00:00`, distance: Math.round(+f.raceDist), duration: raceSec, avgHR: null, maxHR: null, samples: [], splits: [], notes: 'Entered when setting up' }]);
      }
      x.goal = input.goal;
      x.plan = plan;
    });
    s.close();
    toast(`Plan ready: ${plan.weeks.length} weeks`);
    location.hash = '#plan';
  }
}

export { predictTime };
