import { get, update } from '../store.js';
import { native, call } from '../native.js';
import { fold } from '../motion.js';
import { h, icon, row, section, list, toast, barChart, lineChart, confirmSheet, emptyState, tile, expandable, swipeable, sheet, chartFull } from '../ui.js';
import { GOALS, SESSION_INFO, phaseName, HARD_TYPES, allSessions, weekNotes, counts, plannedMins } from '../plan.js';
import { paces, hrZones, PACE_NAMES, predictTime } from '../science.js';
import { history, monthName } from '../analysis.js';
import { illSheet, openSession, openRun, actualStats, partText, typeName, isHard, markSession, loadPlanSheet, justTicked, watchTicks } from './common.js';
import { lighterSheet } from './lighter.js';
import { haptic } from '../native.js';
import { kindOf, sessionCard, scroller } from './widgets.js';
import { startOnboarding } from './onboarding.js';
import { rebuildSheet } from './today.js';
import { TT_CHOICES, scheduleTimeTrials } from '../timetrials.js';
import { paceSheet } from './tools.js';
import { runChoices, easedText, testSheet } from './comeback.js';
import { ymd, fmtDate, fmtTime, fmtPace, fmtMins, fmtKm, DAY_NAMES, parseYmd, addDays, daysBetween } from '../util.js';

const open = new Set(); // expanded weeks, kept across re-renders
const openGroups = new Set(); // expanded phase groups

import { isOn } from '../features.js';
import { skipSheet, weekModesSheet, reviewSheet, changesSection, busyWeek, travelWeek } from './review.js';
import { interruptions, removeInterruption } from '../judge.js';
import { seasonMap, racePackSheet } from './race.js';
import { forecast } from '../weather.js';
import { swapSessions, logChange } from './safety.js';

// The season bars rise the first time Plan shows in an app open, then stay still.
let barsGrown = false;

import { tuneUpRow, tuneUpSheet } from './ideas.js';

export function render(root, params = []) {
  const st = get();
  const today = ymd();
  root.append(h('div', { class: 'nav' }, h('div', {}, h('h1', {}, 'Plan'), st.plan ? h('div', { class: 'sub' }, planTitle(st)) : null),
    st.plan ? h('div', { class: 'nav-actions' }, h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Plan options', onclick: () => optionsSheet(st) }, icon('more'))) : null));
  if (!st.plan) {
    root.append(emptyState({ title: 'No plan yet', text: 'Five questions about your running and your goal. Every run in the plan then says why it is that long.', actions: [['Make my plan', () => startOnboarding()], ['Load my own plan', loadPlanSheet]] }));
    return;
  }
  const P = st.plan;
  const auto = watchTicks(st);
  const cur = P.weeks.find(w => w.monday <= today && addDays(w.monday, 6) >= today);
  const runs = P.weeks.flatMap(w => w.sessions).filter(s => !s.noRun);
  const past = runs.filter(s => s.date < today);
  const done = past.filter(s => s.done).length;

  // Rain swaps and warnings: only when there is one, at the top.
  const rainBox = h('div');
  root.append(rainBox);
  if (isOn('rain') && st.prefs?.weather) rainSwap(st, rainBox).catch(() => {});
  if (P.warnings?.length) root.append(h('div', { class: 'warnbox', style: { marginBottom: '12px' } }, h('ul', { style: { margin: 0, paddingLeft: '18px' } }, ...P.warnings.map(w => h('li', {}, w)))));

  // 1. One top card: the week, the phase and the season bars. Tap it for how the plan builds.
  const curN = cur ? cur.n : (today < P.start ? 0 : P.weeks.length);
  const B = P.build;
  const maxM = Math.max(...P.weeks.map(w => w.mins), 1);
  const curRuns = cur ? cur.sessions.filter(counts) : [];
  root.append(h('button', { class: 'plan-top', type: 'button', 'aria-label': `Week ${Math.max(curN, 1)} of ${P.weeks.length}. ${B ? 'How your plan builds' : 'Weekly running time'}`,
    onclick: () => B ? sheet('How your plan builds', () => buildCard(P), { tall: true }) : weeklyChart(st) },
    h('div', { class: 'pt-top' },
      h('div', {}, h('div', { class: 'pt-kicker' }, cur ? phaseName(cur) : today < P.start ? 'Starts ' + fmtDate(P.start, { day: true }) : 'Finished'),
        h('div', { class: 'pt-week' }, `Week ${Math.max(curN, 1)} `, h('small', {}, `of ${P.weeks.length}`))),
      cur ? h('div', { class: 'pt-done' }, h('b', {}, `${curRuns.filter(s => s.done).length} / ${curRuns.length}`), h('span', {}, 'runs this week')) : null),
    h('div', { class: 'pt-bars' + (barsGrown ? '' : ' grow'), 'aria-hidden': 'true' }, ...P.weeks.map(w => h('i', { class: 'ph-' + phaseKey(w) + (w.n < curN ? ' past' : w.n === curN ? ' now' : ''), style: { height: Math.round(8 + 40 * w.mins / maxM) + 'px' } }))),
    h('div', { class: 'pt-legend' }, ...[...new Set(P.weeks.map(phaseKey))].map(k => h('span', {}, h('i', { class: 'ph-' + k }), PHASE_WORD[k]))),
    h('div', { class: 'pt-foot' }, h('span', {}, h('b', {}, fmtMins(P.weeks.find(w => w.meta?.long)?.meta.long || B?.longStart || 0)), ' → ', h('b', {}, fmtMins(P.peakLong)), ' long run'), h('span', { class: 'pt-more' }, B ? 'How it builds ›' : 'Weekly time ›'))));

  barsGrown = true;

  // 2. Something came up: always one tap away.
  root.append(h('div', { class: 'list came-up' }, row({ left: tile('heart', 'red'), title: 'Something came up?', meta: 'Ill, busy, travelling or missed runs', onclick: () => cameUpSheet(st) })));

  // 3. This week: a day strip; tap a day to see it. Swipe for last week and next week, no further.
  const base = cur || P.weeks.find(w => w.monday > today);
  if (base) {
    const pages = [cur && P.weeks.find(w => w.n === cur.n - 1), base, cur && P.weeks.find(w => w.n === cur.n + 1)].filter(Boolean);
    let at = Math.max(0, pages.findIndex(w => w.n === (viewWeek ?? base.n)));
    if (viewWeek != null && !pages.some(w => w.n === viewWeek)) at = pages.indexOf(base);
    const name = w => !cur ? 'First week' : w === cur ? 'This week' : w.n < cur.n ? 'Last week' : 'Next week';
    const card = h('div', { class: 'day-card' });
    const title = h('h2', {}), link = h('button', { class: 'link-btn', type: 'button', onclick: () => weekSheet(pages[at].n) });
    const dots = h('div', { class: 'pg-dots', 'aria-hidden': 'true' }, ...pages.map(() => h('i')));
    // The day shown first: today; last week, its last run; next week, its first.
    const firstDay = w => {
      if (selDay >= w.monday && selDay <= addDays(w.monday, 6)) return selDay;
      const ds = w.sessions.filter(s => !s.noRun).map(s => s.date).sort();
      return w === cur ? today : (cur && w.n < cur.n ? ds[ds.length - 1] : ds[0]) || w.monday;
    };
    const show = (w, date, still) => {
      selDay = date;
      for (const b of pager.querySelectorAll('.ds-day')) { const on = b.dataset.date === date; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); }
      card.replaceChildren(...dayCard(st, w, date, today));
      if (!still) card.animate([{ opacity: .4, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1.2)' });
    };
    const head = () => {
      const w = pages[at];
      title.textContent = name(w); link.textContent = `${fmtMins(plannedMins(w))} \u00b7 change it`;
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i === at));
    };
    const strip = w => {
      const el = h('div', { class: 'day-strip', role: 'tablist', 'aria-label': 'Days, ' + name(w).toLowerCase() });
      for (let i = 0; i < 7; i++) {
        const date = addDays(w.monday, i), ss = w.sessions.filter(s => s.date === date && !s.noRun), s = ss[0];
        const mark = !s ? '' : s.done ? '\u2713' : s.skipped ? '\u2013' : date < today ? '\u00d7' : date === today ? '\u25cf' : '\u25cb';
        el.append(h('button', { class: 'ds-day' + (date === today ? ' today' : '') + (s ? ' k-' + kindOf(s) : '') + (s && date < today && !s.done && !s.skipped ? ' miss' : '') + (s?.done ? ' done' : ''), type: 'button', role: 'tab', 'data-date': date,
          'aria-label': `${DAY_NAMES[parseYmd(date).getDay()]} ${parseYmd(date).getDate()}${s ? ', ' + s.title : ', rest'}`, onclick: () => { haptic('selection'); show(w, date); } },
          h('span', {}, DAY_NAMES[parseYmd(date).getDay()].slice(0, 1)), h('b', {}, String(parseYmd(date).getDate())), h('i', {}, mark)));
      }
      return el;
    };
    const pager = h('div', { class: 'wk-pager', tabindex: '0', 'aria-label': 'This week. Swipe for last week and next week' }, ...pages.map(strip));
    let t = null;
    pager.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => {
      const i = Math.max(0, Math.min(pages.length - 1, Math.round(pager.scrollLeft / (pager.clientWidth || 1))));
      if (i === at) return;
      at = i; viewWeek = pages[i] === base ? null : pages[i].n; haptic('selection'); head(); show(pages[i], firstDay(pages[i]));
    }, 90); }, { passive: true });
    root.append(h('div', { class: 'section' }, h('div', { class: 'sec-head' }, title, link), pager, pages.length > 1 ? dots : null, card));
    pager.scrollLeft = at * pager.clientWidth;
    head(); show(pages[at], firstDay(pages[at]), true);
  }

  // 4. Paces in one line; tap to open them.
  if (st.profile?.vdot) {
    const p = paces(st.profile.vdot), z = hrZones(st.profile);
    const easyHR = P.easyHR ? `${P.easyHR.lo}–${P.easyHR.hi} bpm` : z ? `${z[1].lo}–${z[1].hi} bpm` : null;
    const hasGoal = !!(st.goal?.targetSec && GOALS[st.goal.type]?.distance);
    const grid = h('div', { class: 'fold-wrap', hidden: !pacesOpen }, h('div', { class: 'pace-grid' + (hasGoal ? ' four' : '') },
      h('div', { class: 'pg easy' }, h('span', {}, 'Easy'), h('b', {}, `${fmtPace(p.E[1], false)}–${fmtPace(p.E[0], false)}`), easyHR ? h('small', {}, easyHR + ', heart rate wins') : null),
      ...['T', 'I', 'R'].map(k => h('div', { class: 'pg' }, h('span', {}, PACE_NAMES[k].replace(/ \(.*\)/, '')), h('b', {}, fmtPace(p[k], false)), h('small', {}, '/km'))),
      hasGoal ? h('div', { class: 'pg goal' }, h('span', {}, 'Race pace'), h('b', {}, fmtPace(st.goal.targetSec / (GOALS[st.goal.type].distance / 1000), false)), h('small', {}, '/km')) : null));
    const head = h('button', { class: 'paces-line', type: 'button', 'aria-expanded': String(pacesOpen), onclick: () => {
      pacesOpen = !pacesOpen; head.setAttribute('aria-expanded', String(pacesOpen)); fold(grid, pacesOpen);
    } }, h('span', {}, h('b', {}, 'Your paces'), h('small', {}, `Easy ${fmtPace(p.E[1], false)}–${fmtPace(p.E[0], false)} · ${PACE_NAMES.T.replace(/ \(.*\)/, '')} ${fmtPace(p.T, false)} · ${PACE_NAMES.I.replace(/ \(.*\)/, '')} ${fmtPace(p.I, false)}`)), icon('chev', 'chev'));
    root.append(h('div', { class: 'section' }, h('div', { class: 'card paces-card' }, head, grid)));
  }

  // 6. All weeks, folded by phase. Each week is a card: tap it to open and change the week.
  const groups = [];
  for (const w of P.weeks) {
    const key = addDays(w.monday, 6) < today ? 'Done' : phaseName(w).replace(/,? *\(?recovery( week)?\)?$/i, '').trim();
    const g = groups[groups.length - 1];
    if (g && g.key === key) g.weeks.push(w); else groups.push({ key, weeks: [w] });
  }
  if (params[0] === 'weeks') openGroups.clear();
  const firstAhead = groups.find(g => g.weeks.includes(cur)) || groups.find(g => g.key !== 'Done');
  const wl = h('div', { class: 'section' }, h('h2', {}, 'All weeks'));
  for (const g of groups) {
    const a = g.weeks[0].n, b = g.weeks[g.weeks.length - 1].n;
    const mins = g.weeks.map(w => w.mins);
    const isOpen = openGroups.has(g.key + a) || (!openGroups.size && g === firstAhead);
    if (isOpen) openGroups.add(g.key + a);
    const body = h('div', { class: 'group-body wk-cards', hidden: !isOpen }, ...g.weeks.map(w => weekCard(st, w, cur, today)));
    const head = h('button', { class: 'group-head', type: 'button', 'aria-expanded': String(isOpen), onclick: () => {
      const k = g.key + a, on = !openGroups.has(k);
      if (on) openGroups.add(k); else openGroups.delete(k);
      head.setAttribute('aria-expanded', String(on)); fold(body, on);
    } },
      h('span', { class: 'gh-name' }, g.key),
      h('span', { class: 'gh-meta' }, `${a === b ? 'Week ' + a : `Weeks ${a}–${b}`} · ${Math.min(...mins) === Math.max(...mins) ? fmtMins(mins[0]) : `${fmtMins(Math.min(...mins))}–${fmtMins(Math.max(...mins))}`}`),
      icon('chev', 'chev'));
    wl.append(head, body);
  }
  root.append(wl);
  // From "Plan" beside Coming up: straight to All weeks, with this week's phase open.
  if (params[0] === 'weeks') {
    window.history.replaceState(null, '', '#plan');
    const to = () => { const el = wl.querySelector('.wk-card.current') || wl; window.scrollTo({ top: Math.max(0, wl.getBoundingClientRect().top + window.scrollY - 70 + (el !== wl && el.getBoundingClientRect().bottom - wl.getBoundingClientRect().top > window.innerHeight - 160 ? el.offsetTop - wl.offsetTop - 60 : 0)), behavior: 'instant' }); };
    const show = () => root.querySelectorAll('.reveal').forEach(e => e.classList.add('shown')); // no fade-in for what we jump to
    setTimeout(() => { show(); to(); }, 60); setTimeout(() => { show(); to(); }, 420); // once it's drawn, and again after the tab's slide
  }
}

let selDay = null, viewWeek = null, pacesOpen = false;
const PHASE_WORD = { base: 'Base', build: 'Build', race: 'Race pace', taper: 'Taper' };
function phaseKey(w) { const n = phaseName(w); return /taper/i.test(n) ? 'taper' : /race|specific|sharpen/i.test(n) ? 'race' : /build/i.test(n) ? 'build' : 'base'; }
const dayLabel = d => `${DAY_NAMES[parseYmd(d).getDay()]} ${parseYmd(d).getDate()}`;
const stateOf = (s, today) => s.done ? 'done' : s.partial ? 'partly done' : s.skipped === 'ill' ? 'ill' : s.skipped === 'injured' ? 'resting: injured' : s.skipped ? 'skipped' : s.date < today && !s.noRun ? 'missed' : '';

// The selected day under the strip.
function dayCard(st, w, date, today) {
  const ss = w.sessions.filter(s => s.date === date);
  if (!ss.length) return [h('div', { class: 'dc-kicker rest' }, date === today ? 'Today · rest day' : 'Rest day'), h('b', { class: 'dc-title' }, 'Nothing planned'), h('div', { class: 'dc-meta' }, 'Rest is part of the plan. A walk is fine.')];
  return ss.flatMap(s => {
    const stt = stateOf(s, today);
    const kick = date === today ? 'Today' : stt ? stt[0].toUpperCase() + stt.slice(1) : 'Coming up';
    const run = s.done && s.runId ? st.runs.find(r => r.id === s.runId) : null;
    // A run you've done shows what you did, not what was planned; the button opens the run.
    if (run) return [h('div', { class: 'dc-kicker done' }, `Done \u00b7 ${dayLabel(date)}`), h('b', { class: 'dc-title' }, s.title), actualStats(run, isHard(s)),
      h('button', { class: 'btn', type: 'button', onclick: () => openRun(run.id) }, 'Run summary')];
    // Resting for an injury or illness: no targets, there is nothing to run.
    if (!s.noRun && ['ill', 'injured'].includes(s.skipped)) return [h('div', { class: 'dc-kicker rest' }, `Resting: ${s.skipped} \u00b7 ${dayLabel(date)}`), h('b', { class: 'dc-title' }, 'Rest and get better'),
      h('div', { class: 'dc-meta' }, `${s.title} is off and doesn\u2019t count as missed.`), h('button', { class: 'btn secondary', type: 'button', onclick: () => openSession(s.id) }, 'Details')];
    const target = !s.noRun && s.parts?.length === 1 ? partText(s.parts[0], st)[1] : s.noRun ? s.parts?.[0]?.label : s.parts?.length ? `${s.parts.length} steps` : '';
    return [h('div', { class: 'dc-kicker' + (stt === 'missed' ? ' miss' : stt === 'done' ? ' done' : '') }, `${kick} · ${dayLabel(date)}`),
      h('b', { class: 'dc-title' }, s.title), target ? h('div', { class: 'dc-meta' }, target) : null,
      h('button', { class: 'btn', type: 'button', onclick: () => stt === 'missed' ? moveSheet(s.id) : openSession(s.id) }, stt === 'missed' ? 'Move it to another day' : date === today && !s.done ? 'Open today' : 'Details')];
  });
}

// One week in All weeks: tall, with its run days, tap to open it.
function weekCard(st, w, cur, today) {
  const runs = w.sessions.filter(counts), done = runs.filter(s => s.done).length;
  const long = runs.find(s => /long/.test(s.type));
  const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(w.monday, i), s = runs.find(x => x.date === d && !x.skipped);
    return h('i', { class: s ? 'k-' + kindOf(s) + (s.done ? ' done' : d < today ? ' miss' : '') : '' }, DAY_NAMES[parseYmd(d).getDay()].slice(0, 1)); });
  const changed = (st.plan.changes || []).some(c => c.week === w.n);
  return h('button', { class: 'wk-card' + (w === cur ? ' current' : ''), type: 'button', 'aria-label': `Week ${w.n}, ${fmtMins(w.mins)}. Open the week`, onclick: () => weekSheet(w.n) },
    h('span', { class: 'wk-top' }, h('b', {}, `Week ${w.n}`), h('span', { class: 'muted' }, w === cur ? 'This week' : `${fmtDate(w.monday)} – ${fmtDate(addDays(w.monday, 6))}`), h('span', { class: 'sp' }), h('b', { class: 'wk-mins' }, fmtMins(plannedMins(w)))),
    h('span', { class: 'wk-days', 'aria-hidden': 'true' }, ...days),
    h('span', { class: 'small muted' }, [`${runs.filter(s => !s.skipped).length} runs`, long ? `long run ${fmtMins(long.mins)}` : null, w.monday <= today ? `${done}/${runs.length} done` : null, w.recovery ? (w.sessions.some(s => s.type === 'tt') ? 'easier week + time trial' : 'easier week') : null, changed ? 'changed by you' : null].filter(Boolean).join(' · ')));
}

/** A week on its own: tap a run to move it, make it lighter, skip it or tick it off. */
// Swipe sideways for the week before or after.
export function weekSheet(n, openId = null) {
  let opened = openId;
  const go = (s, d) => { if (!get().plan?.weeks.some(x => x.n === n + d)) return; n += d; opened = null; s.setTitle(`Week ${n}`); haptic('selection'); s.step(d); };
  let wired = false;
  sheet(`Week ${n}`, s => {
    if (!wired) { wired = true; sideSwipe(s.el, d => go(s, d)); }
    const st = get(), P = st.plan, w = P?.weeks.find(x => x.n === n), today = ymd();
    if (!w) return h('p', {}, 'This week is no longer in the plan.');
    const auto = watchTicks(st);
    const runMins = plannedMins(w);
    const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(w.monday, i), x = w.sessions.find(y => y.date === d && !y.noRun && !y.skipped);
      return h('i', { class: (x ? 'k-' + kindOf(x) + (x.done ? ' done' : '') : '') + (d === today ? ' today' : '') }, DAY_NAMES[parseYmd(d).getDay()].slice(0, 1)); });
    const runCard = x => {
      const stt = stateOf(x, today), isOpen = opened === x.id;
      const body = h('div', { class: 'wr-body', hidden: !isOpen });
      if (isOpen) {
        if (!x.done) {
          const chips = dayChips(st, w, x, () => s.refresh());
          body.append(h('div', { class: 'wr-label' }, 'Move to, or swap with a day that has a run'), h('div', { class: 'mv-row' }, ...chips));
        }
        if (easedText(x) && !x.done) body.append(h('p', { class: 'small muted' }, easedText(x)));
        body.append(h('div', { class: 'btn-row wr-actions' },
          ...runChoices(x, () => s.close()).map(([label, ic, fn]) => h('button', { class: 'btn secondary small', type: 'button', onclick: fn }, icon(ic), label)),
          !x.done && !x.skipped && !x.noRun && isOn('lighter') && x.type !== 'strength' && (x.date >= today || x.partial) ? h('button', { class: 'btn secondary small', type: 'button', onclick: () => s.then(() => lighterSheet(x.id)) }, icon('moon'), x.light ? 'Lighter run' : x.partial ? 'Count as lighter' : 'Make lighter') : null,
          !x.done ? h('button', { class: 'btn secondary small', type: 'button', onclick: () => { if (x.skipped) markSession(x.id, { skipped: false }); else if (isOn('reasons') && !x.noRun) { s.close(); skipSheet(x.id); return; } else markSession(x.id, { skipped: true }); s.refresh(); } }, x.skipped ? 'Put it back' : 'Skip it') : null,
          (!auto || x.noRun) && !x.skipped ? h('button', { class: 'btn secondary small', type: 'button', onclick: () => { markSession(x.id, x.done ? { done: false } : { done: true, skipped: false }); s.refresh(); } }, icon(x.done ? 'x' : 'check'), x.done ? 'Not done' : 'Done') : null,
          h('button', { class: 'btn plain small', type: 'button', onclick: () => s.then(() => (x.done && x.runId ? openRun(x.runId) : openSession(x.id))) }, x.done && x.runId ? 'Run summary' : 'Details')));
      }
      const head = h('button', { class: 'wr-head', type: 'button', 'aria-expanded': String(isOpen), onclick: () => { opened = isOpen ? null : x.id; s.refresh(); } },
        h('i', { class: 'wr-bar k-' + kindOf(x) }),
        h('span', { class: 'wr-text' }, h('b', { class: x.skipped ? 'struck' : '' }, x.title), h('small', {}, [dayLabel(x.date), x.light ? (x.light.why === 'swap' ? 'swapped for easy' : 'lighter') : x.eased ? (x.eased.kind === 'test' ? 'moved here' : 'easing back') : null, stt || null].filter(Boolean).join(' · '))),
        x.done ? h('span', { class: 'tick on', 'aria-hidden': 'true' }, icon('check')) : null, icon('chev', 'chev'));
      return h('div', { class: 'wr' + (isOpen ? ' open' : '') + (x.skipped ? ' skipped' : '') }, head, body);
    };
    return h('div', { class: 'week-sheet' },
      h('div', { class: 'ws-kicker' }, phaseName(w)), h('div', { class: 'ws-sub' }, `${fmtDate(w.monday)} – ${fmtDate(addDays(w.monday, 6))} · ${fmtMins(runMins)} of running`),
      h('div', { class: 'wk-days big', 'aria-hidden': 'true' }, ...days),
      weekNotes(w).length ? h('details', { class: 'week-notes' }, h('summary', {}, P.custom ? 'Notes for this week' : w.recovery ? 'Why this week is lighter' : 'Why this week looks like this'), h('ul', {}, ...weekNotes(w).map(t => h('li', {}, t)))) : null,
      h('div', { class: 'sec-head' }, h('h2', {}, 'Runs'), h('span', { class: 'small muted' }, 'Tap a run to change it')),
      ...w.sessions.map(runCard),
      h('div', { class: 'ws-nav' }, ...[-1, 1].map(d => P.weeks.some(q => q.n === n + d) ? h('button', { class: 'btn plain small', type: 'button', onclick: () => go(s, d) }, `Week ${n + d}`) : h('span'))));
  }, { tall: true });
}

/** Left or right swipes on an element: fn(1) for the next, fn(-1) for the one before. */
function sideSwipe(el, fn) {
  let x0 = 0, y0 = 0, on = false;
  el.addEventListener('touchstart', e => { const t = e.touches[0]; on = e.touches.length === 1 && !e.target.closest('.scroller, .wheel, input'); x0 = t.clientX; y0 = t.clientY; }, { passive: true });
  el.addEventListener('touchend', e => { if (!on) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) fn(dx < 0 ? 1 : -1); }, { passive: true });
}

// The seven days as buttons that move a run. A day that already has a run swaps the two.
function dayChips(st, w, x, then) {
  const today = ymd();
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(w.monday, i), here = d === x.date, past = d < today, name = DAY_NAMES[parseYmd(d).getDay()];
    const other = x.noRun ? null : w.sessions.find(y => y.id !== x.id && y.date === d && !y.noRun && !y.skipped);
    const stuck = other && (other.done || other.partial || x.date < today); // a missed run can't push another into the past
    return h('button', { class: 'mv' + (here ? ' here' : '') + (past || stuck ? ' off' : other ? ' swap' : ''), type: 'button', 'aria-label': other && !stuck && !past ? `Swap with ${other.title} on ${name}` : `Move to ${name}`, 'aria-pressed': String(here), onclick: () => {
      if (here) return;
      if (past) return toast('That day has gone. Pick today or later.');
      if (stuck) return toast(`${name} already has ${other.title}. Pick a free day.`);
      moveRun(w.n, x.id, d); then?.();
    } }, name.slice(0, 1), other && !past && !stuck && !here ? h('i', { 'aria-hidden': 'true' }, '\u21c4') : null);
  });
}

/** Moves a run to another day of its week; if that day has a run, the two change places. */
export function moveRun(n, id, d) {
  const today = ymd(); let msg = '', clash = false, undo = null;
  update(x => {
    const w = x.plan.weeks.find(q => q.n === n), s = w?.sessions.find(q => q.id === id);
    if (!s || s.date === d) return;
    const from = s.date, other = s.noRun ? null : w.sessions.find(y => y.id !== id && y.date === d && !y.noRun && !y.skipped);
    s.date = d; if (other) other.date = from;
    w.sessions.sort((a, b) => a.date.localeCompare(b.date));
    const heavy = y => !y.noRun && !y.skipped && (isHard(y) || /^long/.test(y.type));
    clash = [s, other].filter(Boolean).some(m => heavy(m) && x.plan.weeks.some(q => q.sessions.some(y => y.id !== m.id && heavy(y) && Math.abs(daysBetween(y.date, m.date)) === 1)));
    msg = other ? `Swapped: ${s.title} on ${fmtDate(d, { day: true })}, ${other.title} on ${fmtDate(from, { day: true })}` : `Moved to ${fmtDate(d, { day: true })}`;
    logChange(x, other ? `${s.title} and ${other.title} swapped days` : `${s.title} moved to ${fmtDate(d, { day: true })}`);
    undo = { s: from, o: other?.id };
  });
  if (!msg) return;
  haptic(clash ? 'warning' : 'success');
  toast(clash ? `${msg}. That puts two hard days in a row.` : msg, { action: 'Undo', onAction: () => update(x => {
    const w = x.plan.weeks.find(q => q.n === n), s = w?.sessions.find(q => q.id === id), o = undo.o && w?.sessions.find(q => q.id === undo.o);
    if (!s) return; s.date = undo.s; if (o) o.date = d; w.sessions.sort((a, b) => a.date.localeCompare(b.date));
  }) });
}

/** Move a run: pick the run, then its new day. Straight to the days when the run is known. */
export function moveSheet(id = null) {
  sheet('Move a run', s => {
    const st = get(), today = ymd(), P = st.plan, end = addDays(today, 13);
    const f = id && P.weeks.map(w => ({ w, x: w.sessions.find(q => q.id === id) })).find(q => q.x);
    if (f) {
      const left = f.w.monday <= today && addDays(f.w.monday, 6) === today && f.x.date <= today;
      return h('div', {},
        h('p', { class: 'lead' }, f.x.title), h('p', { class: 'small muted' }, `Now on ${fmtDate(f.x.date, { day: true })}, week ${f.w.n}.`),
        h('div', { class: 'mv-row big' }, ...dayChips(st, f.w, f.x, () => s.close())),
        h('p', { class: 'small muted' }, left ? 'Today is the last day of this week, so there is nowhere later to put it. Let it go: next week carries on as planned.' : 'A day with \u21c4 already has a run: tap it and the two change places. Runs stay in their own week, so no week gets too big.'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn plain', type: 'button', onclick: () => { id = null; s.step(-1); } }, 'Pick another run')));
    }
    const can = P.weeks.filter(w => addDays(w.monday, 6) >= today && w.monday <= end).flatMap(w => w.sessions.filter(x => !x.noRun && !x.done && !x.partial && !x.skipped && x.type !== 'race').map(x => ({ w, x })));
    const now = can.filter(q => q.w.monday <= today), next = can.filter(q => q.w.monday > today);
    const rows = xs => list(...xs.map(({ x }) => row({ left: h('i', { class: 'm-plan k-' + kindOf(x) }), title: x.title, meta: `${fmtDate(x.date, { day: true })}${x.date < today ? ' \u00b7 missed' : ''}`, onclick: () => { id = x.id; s.step(1); } })));
    return h('div', {}, h('p', { class: 'small muted' }, 'Which run?'),
      now.length ? section('This week', rows(now)) : null, next.length ? section(now.length ? 'Next week' : 'Coming up', rows(next)) : null,
      !can.length ? h('p', { class: 'muted' }, 'No runs left to move in the next two weeks.') : null);
  });
}

function cameUpSheet(st) {
  const P = st.plan;
  sheet('Something came up?', s => h('div', {},
    h('p', { class: 'small muted' }, 'Pick what happened. The plan adjusts and your streak is kept.'),
    list(
      row({ left: tile('heart', 'red'), title: 'Feeling ill', meta: 'Pause runs for a few days', onclick: () => s.then(() => illSheet()) }),
      isOn('busy') || isOn('modes') ? row({ left: tile('timer', 'orange'), title: 'Busy, travelling or treadmill', meta: 'Shorter runs for exam weeks, any three runs when away', onclick: () => s.then(() => weekModesSheet()) }) : null,
      P.custom ? row({ left: tile('import', 'teal'), title: 'Load an updated plan', meta: 'Runs since it starts are ticked off again.', onclick: () => s.then(() => loadPlanSheet()) })
        : row({ left: tile('sync', 'blue'), title: 'Missed some runs', meta: 'Rebuild from this week. Past weeks stay.', onclick: () => s.then(() => rebuildSheet()) }),
      row({ left: tile('today', 'green'), title: 'Move a run', meta: 'Pick the run, then its new day', onclick: () => s.then(() => moveSheet()) }),
      interruptions(st).length ? row({ left: tile('list', 'gray'), title: 'Time off you\u2019ve logged', meta: 'Illness, injury, busy and travel weeks: see or remove them', onclick: () => s.then(timeOffSheet) }) : null)));
}

// Everything that has taken runs off the plan, each one removable.
export function timeOffSheet() {
  sheet('Time off', s => {
    const its = interruptions(get()), today = ymd();
    const when = i => i.start === i.end ? fmtDate(i.start, { day: true }) : `${fmtDate(i.start)} to ${fmtDate(i.end)}`;
    const take = i => {
      if (i.week) {
        const fn = i.kind === 'busy' ? busyWeek : travelWeek;
        fn(i.week, false); s.refresh(); return;
      }
      let back; update(x => { back = removeInterruption(x, i); logChange(x, `${i.title}, ${when(i)}: removed`); });
      haptic('light'); s.refresh();
      toast(i.ids.length ? `Removed. ${i.ids.length === 1 ? 'Its session is' : `Its ${i.ids.length} sessions are`} back.` : 'Removed', { action: 'Undo', onAction: () => { update(x => back(x)); s.refresh(); } });
    };
    return h('div', {}, its.length ? list(...its.map(i => h('div', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, i.title), h('div', { class: 'meta' }, when(i) + (i.ids.length ? ` \u00b7 ${i.ids.length} ${i.ids.length === 1 ? 'session' : 'sessions'}` : ''))),
      h('button', { class: 'btn plain small danger', type: 'button', 'aria-label': `Remove ${i.title}, ${when(i)}`, onclick: () => take(i) }, 'Remove'))))
      : h('p', { class: 'muted' }, 'Nothing logged.'),
      its.some(i => i.ids.length && i.start < today) ? h('p', { class: 'small muted' }, 'If you remove days that have passed, their runs count as missed.') : null);
  });
}

function changesSheet(st) {
  const ch = [...(st.plan.changes || [])].reverse();
  sheet('What changed and why', () => ch.length ? list(...ch.slice(0, 60).map(c => row({ title: c.text, meta: fmtDate(c.date, { day: true, year: true }) })))
    : h('p', { class: 'muted' }, 'No changes yet. Moves, lighter runs, rebuilds and swaps show up here.'), { tall: true });
}

function ttMeta(st) {
  const e = st.prefs?.ttEvery;
  return e == null ? 'Choose how often to test your 5K' : e ? `A 5K test every ${e} weeks` : 'Only the ones in your plan';
}

// How often to test; the app finds the best day for each.
export function ttSheet() {
  const st = get(), tests = allSessions(st.plan).filter(q => q.type === 'tt' && !q.tuneUp && !q.done && !q.skipped && q.date >= ymd()).slice(0, 6);
  sheet('Time trials', s => h('div', {},
    h('p', {}, 'A 5K time trial shows your progress and resets your paces. How often do you want one?'),
    list(...TT_CHOICES.map(([n, label]) => row({ title: label, right: (st.prefs?.ttEvery ?? null) === n ? icon('check') : null, onclick: () => {
      let placed = 0;
      update(x => { x.prefs = { ...(x.prefs || {}), ttEvery: n }; placed = scheduleTimeTrials(x.plan, n, ymd()); });
      s.close();
      toast(n ? `${placed} time trial${placed === 1 ? '' : 's'} added on the best days` : 'Only the tests in your plan');
    } }))),
    tests.length ? section('Coming up', list(...tests.map(t => row({ title: fmtDate(t.date, { day: true }), meta: easedText(t) || 'Tap to move it later', onclick: () => s.then(() => testSheet(t.id)) })))) : null,
    h('p', { class: 'small muted' }, 'Each one goes in a normal week, never a recovery week, the taper or the two weeks before a race. It takes the place of that week\u2019s hard session, or an easy run after a rest day. Tests you already have count.')));
}

// Everything else about the plan, one tap away.
function optionsSheet(st) {
  const P = st.plan;
  sheet('Plan', s => h('div', {},
    P.custom ? h('p', { class: 'small muted' }, `${P.custom.name}: your own plan, loaded ${fmtDate(P.custom.loadedAt, { day: true })}. The app follows it as written.`) : null,
    section('See', list(
      row({ left: tile('progress', 'blue'), title: 'Weekly running time', meta: 'Planned and done, every week', onclick: () => s.then(() => weeklyChart(st)) }),
      P.build ? row({ left: tile('book', 'indigo'), title: 'How your plan builds', meta: 'The long run, easy runs and the rules behind them', onclick: () => { s.close(); sheet('How your plan builds', () => buildCard(P), { tall: true }); } }) : null,
      isOn('calc') ? row({ left: tile('timer', 'blue'), title: 'Pace calculator', meta: 'Time ↔ pace, even splits, your race times now', onclick: () => s.then(() => paceSheet()) }) : null,
      isOn('changelog') ? row({ left: tile('log', 'indigo'), title: 'What changed and why', meta: 'Every change to the plan, newest first', onclick: () => s.then(() => changesSheet(st)) }) : null,
      row({ left: tile('copy', 'gray'), title: 'Print or save as PDF', meta: 'Your running history, then every week', onclick: () => s.then(() => printPlan(st)) }))),
    section('Change', list(
      isOn('race') && GOALS[st.goal?.type]?.race ? row({ left: tile('trophy', 'red'), title: 'Race pack', meta: 'Taper, checklist, pacing card, family card, debrief', onclick: () => s.then(() => racePackSheet()) }) : null,
      isOn('loop') ? row({ left: tile('star', 'blue'), title: 'Week review', meta: 'Last week\u2019s goal, how it felt, this week\u2019s goal and changes', onclick: () => s.then(() => reviewSheet()) }) : null,
      row({ left: tile('trophy', 'orange'), title: 'Time trials', meta: ttMeta(st), onclick: () => s.then(() => ttSheet()) }),
      isOn('tuneup') && tuneUpRow(st) ? row({ left: tile('trophy', 'red'), title: 'Tune-up races', meta: 'Weeks with room for a 5K, 10K or 10-mile race', onclick: () => s.then(() => tuneUpSheet()) }) : null,
      row({ left: tile('plus', 'green'), title: 'Make a new plan', meta: 'New goal, race or days. Your runs stay.', onclick: () => { s.close(); confirmSheet('Make a new plan?', 'The current plan and its ticks are replaced. Your logged runs stay.', 'Continue', () => startOnboarding({ planOnly: true })); } }),
      P.custom ? null : row({ left: tile('import', 'teal'), title: 'Load my own plan', meta: 'A plan file you already follow.', onclick: () => s.then(() => loadPlanSheet()) })))));
}

function weeklyChart(st) {
  const P = st.plan, today = ymd();
  const data = P.weeks.map(w => {
    const doneMins = w.sessions.filter(s => s.done && !s.noRun).reduce((a, s) => {
      const r = s.runId ? st.runs.find(x => x.id === s.runId) : null;
      return a + (r ? r.duration / 60 : s.mins);
    }, 0);
    return { label: String(w.n), value: w.monday <= today ? doneMins : 0, value2: w.mins, color: w.recovery ? 'var(--tint)' : 'var(--navy)', title: `Week ${w.n} (${phaseName(w)}): ${Math.round(w.mins)} min planned${w.monday <= today ? `, ${Math.round(doneMins)} done` : ''}` };
  });
  chartFull('Weekly running time', o => barChart(data, { fmt: v => Math.round(v) + ' min', label: 'planned and done minutes per week', ...o }),
    { note: 'Wide bars are planned, narrow bars done. Lower weeks are recovery weeks.' });
}

// "How your plan builds": the phases, the two ladders (long run, easy runs) and the rules.
function buildCard(P) {
  const B = P.build, total = P.weeks.length;
  const strip = h('div', { class: 'phase-strip', role: 'img', 'aria-label': B.phases.map(p => `${p.label} weeks ${p.from}–${p.to}`).join(', ') },
    ...B.phases.map(p => h('div', { class: 'ph ph-' + p.key, style: { flexGrow: p.to - p.from + 1 } },
      h('span', { class: 'ph-bar' }), h('span', { class: 'ph-lab' }, p.label), h('span', { class: 'ph-wk' }, p.from === p.to ? `wk ${p.from}` : `wk ${p.from}–${p.to}`))));
  const pts = k => P.weeks.filter(w => !w.meta?.rw && w.meta?.[k] != null).map(w => ({ x: w.n, y: w.meta[k], title: `Week ${w.n}: ${w.meta[k]} min` }));
  const chart = expandable('Long run and easy runs', o => lineChart([
    { points: pts('long'), color: 'var(--navy)', dots: true, name: 'Long run' },
    { points: pts('easy'), color: 'var(--z3)', dots: true, r: 2.5, name: 'Easy runs' },
  ], { ...o, tipX: v => 'Week ' + Math.round(v), xFmt: v => 'wk ' + Math.round(v), yFmt: v => Math.round(v) + '′', xTicks: Math.min(4, total - 1), label: 'long run and easy run minutes per week', yMin: 0, yMax: Math.ceil(Math.max(...P.weeks.map(w => w.meta?.long || 0), 30) / 30) * 30 }));
  const ladder = (title, from, to, meta) => row({ title, meta, val: from === to ? `${to} min` : `${from} → ${to} min` });
  const rules = [
    ['Long run', `Up about 10% a week at most. A run more than 10% longer than your longest in the last month is where injuries jump (Frandsen et al. 2025, 5,200 runners). It climbs evenly so it peaks in week ${B.peakWeek}, just before the taper.`],
    ['Easy runs', `Up 5 minutes after each recovery week, to at most ${B.easyCap} min for this goal. They wait a week if the step would make the week more than 20% bigger than your last full one: big weekly jumps (over about 30%) raise injury risk (Nielsen et al. 2014). Easy running is about 80% of the plan because that's where most aerobic fitness comes from.`],
    ['Recovery weeks', 'Every 4th week is about 20–25% lighter with no hard session. Fitness is built while you recover, so the next block can start higher.'],
    ['Hard sessions', 'None in the base phase, then one a week. Each one adds a minute or two of hard running over the last of its kind.'],
    ['Taper', 'The last weeks cut the running but keep some speed, so you arrive rested (Bosquet et al. 2007).'],
  ];
  return h('div', {}, h('div', { class: 'card' },
    strip, chart,
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--navy)' } }), 'long run'), h('span', {}, h('i', { style: { background: 'var(--z3)' } }), 'easy runs'), h('span', {}, 'every 4th week is lighter')),
    list(
      ladder('Long run', B.longStart, B.longPeak, `from your longest recent run · peak in week ${B.peakWeek}${B.peakTarget && B.longPeak < B.peakTarget ? ` (the race ideally wants about ${B.peakTarget})` : ''}`),
      B.easyStart != null ? ladder('Easy runs', B.easyStart, B.easyPeak, '+5 min after each recovery week') : null,
      row({ title: 'Running a week', meta: 'every 4th week is lighter', val: `${fmtMins(B.weekStart)} → ${fmtMins(B.weekPeak)}` })),
    h('details', { class: 'rules' }, h('summary', {}, 'Why it is built like this'),
      ...B.phases.map(p => h('p', {}, h('b', {}, `${p.label} (weeks ${p.from}–${p.to}). `), p.why.replace(/^[^:]+: /, ''))),
      ...rules.map(([t, d]) => h('p', {}, h('b', {}, t + '. '), d)),
      h('p', { class: 'small muted' }, 'Open any week below to see what changes in it, and any run to see why it is that long.'))));
}

function planTitle(st) {
  const G = GOALS[st.goal?.type];
  if (!G) return '';
  return G.race && st.goal.date ? `${G.label} · ${fmtDate(st.goal.date, { day: true, year: daysBetween(ymd(), st.goal.date) > 300 })}${st.goal.targetSec ? ' · aim ' + fmtTime(st.goal.targetSec) : ''}` : G.label;
}

// Print view: history first (what the runner has done), then the plan.
function printPlan(st) {
  const P = st.plan, hi = history(st.runs);
  const wrap = h('div', { class: 'print-only' });
  wrap.append(h('h1', {}, 'Training plan'), h('p', {}, planTitle(st)));
  if (hi) {
    wrap.append(h('h2', {}, 'Running so far'), h('ul', {},
      h('li', {}, `${hi.total} runs logged since ${monthName(hi.first)}.`),
      ...hi.years.map(y => h('li', {}, `${y.year}: ${y.runs} runs, ${y.km.toFixed(0)} km`)),
      hi.best.n > 1 ? h('li', {}, `Most consistent: ${hi.best.n} runs between ${fmtDate(hi.best.from, { year: true })} and ${fmtDate(hi.best.to, { year: true })}.`) : null,
      hi.pb5 ? h('li', {}, `Best 5K: ${fmtTime(hi.pb5.duration)} on ${fmtDate(hi.pb5.date, { year: true })}.`) : null,
      hi.gaps.length ? h('li', {}, `Longest break: ${Math.round(Math.max(...hi.gaps.map(g => g.days)) / 7)} weeks.`) : null));
  }
  if (st.profile?.vdot) {
    const p = paces(st.profile.vdot), z = hrZones(st.profile);
    wrap.append(h('p', {}, `Paces (VDOT ${st.profile.vdot.toFixed(1)}): easy ${fmtPace(p.E[1], false)}–${fmtPace(p.E[0])}, threshold ${fmtPace(p.T)}, interval ${fmtPace(p.I)}, reps ${fmtPace(p.R)}.` + (z ? ` Zones: ${z.map((x, i) => `Z${i + 1} ${x.lo}–${x.hi}`).join(', ')}.` : '')));
  }
  for (const w of P.weeks) {
    wrap.append(h('h3', {}, `Week ${w.n} · ${fmtDate(w.monday, { year: true })} · ${phaseName(w)} · ${fmtMins(w.mins)}`));
    if (weekNotes(w).length) wrap.append(h('ul', { class: 'print-notes' }, ...weekNotes(w).map(n => h('li', {}, n))));
    wrap.append(h('table', {}, h('tbody', {}, ...w.sessions.map(s => h('tr', {},
      h('td', {}, s.done ? '☑' : '☐'),
      h('td', {}, `${DAY_NAMES[parseYmd(s.date).getDay()]} ${parseYmd(s.date).getDate()}`),
      h('td', {}, h('b', {}, s.title), s.noRun ? '' : ': ' + s.parts.map(p => partText(p, st).filter(Boolean).join(' at ')).join('; ')))))));
  }
  document.body.append(wrap);
  const done = () => { wrap.remove(); window.removeEventListener('afterprint', done); };
  // The iPhone app has no window.print(): it shows the system print sheet instead.
  if (native) { call('print', { title: 'Training plan' }).catch(e => toast('Printing failed: ' + e.message)).finally(done); return; }
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 60000);
}

// Heavy rain forecast on a long or hard run day: offer the driest other run day that week.
async function rainSwap(st, box) {
  const data = await forecast(), today = ymd();
  const day = d => { const hrs = data.filter(x => x.t.slice(0, 10) === d && +x.t.slice(11, 13) >= 7 && +x.t.slice(11, 13) < 20); return hrs.length ? Math.max(...hrs.map(x => x.rain ?? 0)) : null; };
  const w = st.plan.weeks.find(w => w.monday <= today && addDays(w.monday, 6) >= today);
  if (!w) return;
  const left = w.sessions.filter(s => s.date >= today && !s.done && !s.skipped && !s.noRun);
  const key = left.filter(s => s.type === 'long' || s.type === 'long_rp' || HARD_TYPES.has(s.type)).find(s => (day(s.date) ?? 0) >= 70);
  if (!key || st.ui?.rainNo === key.id) return;
  const other = left.filter(s => s.id !== key.id && !HARD_TYPES.has(s.type) && s.type !== 'strength' && day(s.date) != null && day(s.date) <= 30).sort((a, b) => day(a.date) - day(b.date))[0];
  if (!other) return;
  box.replaceChildren(section('', list(row({ left: tile('rain', 'blue'), title: `Rain likely ${fmtDate(key.date, { day: true })} (${day(key.date)}%)`,
    meta: `Swap ${key.title.toLowerCase()} with ${fmtDate(other.date, { day: true })}\u2019s ${other.title.toLowerCase()} (${day(other.date)}% chance)?`,
    right: h('div', { class: 'prop-btns' }, h('button', { class: 'btn small', type: 'button', onclick: e => { e.stopPropagation(); swapSessions(key.id, other.id, 'to dodge the rain', 'Swapped to the drier day'); } }, 'Swap'),
      h('button', { class: 'btn plain small', type: 'button', onclick: e => { e.stopPropagation(); update(x => { x.ui = { ...(x.ui || {}), rainNo: key.id }; }); } }, 'Keep')) }))));
}
