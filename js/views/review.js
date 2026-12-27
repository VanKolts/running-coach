// The Monday review as a closed loop (last goal → feedback → how it felt → a new small
// goal → next week's changes, each one accepted or not), skip reasons, if-then backups,
// busy and travel weeks, the plan's change log and other sport.
//
// Evidence: goal review plus feedback are the best-supported app techniques (Michie 2009);
// low-challenge process goals do at least as well as hard ones; if-then plans work best
// in students and with barrier plans (Bélanger-Gravel 2013). Changes are proposed and
// wait for a yes, so the plan never changes silently.

import { get, update } from '../store.js';
import { h, row, list, section, sheet, toast, tile, chips, seg, icon, inputRow } from '../ui.js';
import { isOn } from '../features.js';
import { allSessions, findSession, weekOf, HARD_TYPES } from '../plan.js';
import { hrZones, zoneSeconds } from '../science.js';
import { weeklyEffort, rpeWeight } from '../effort.js';
import { logChange } from './safety.js';
import { illSheet, markSession, rpeDial } from './common.js';
import { painSheet } from './pain.js';
import { wheel } from '../motion.js';
import { ymd, fmtDate, addDays, mondayOf, daysBetween, DAY_NAMES, uuid, parseYmd } from '../util.js';

export const GOAL_CHOICES = [
  ['talk', 'Every easy run slow enough to talk'],
  ['strength2', 'Two strength sessions'],
  ['bed', 'In bed by 22:45 on four nights'],
  ['rate', 'Rate every run'],
  ['all', 'Every planned run, even if short'],
  ['stretch', 'Five minutes of mobility after each run'],
];
export const BACKUPS = [
  ['short', 'If I\u2019m wiped after school → 20 min easy instead of skipping'],
  ['rain', 'If it\u2019s pouring → 30 min treadmill or the strength routine'],
  ['exam', 'If exams take the evening → run before school'],
  ['late', 'If it\u2019s dark and late → a lit loop in Victoria Park, or tomorrow morning'],
];

// ---- scaling a session (busy week, proposals) ----
export function scaleSession(se, f) {
  if (se.noRun || !se.mins) return;
  if (!se.orig) se.orig = { mins: se.mins, title: se.title, parts: JSON.parse(JSON.stringify(se.parts)), hardMins: se.hardMins };
  const old = se.mins;
  se.mins = Math.max(10, Math.round(se.mins * f / 5) * 5);
  const k = se.mins / old;
  for (const p of se.parts) if (p.mins && p.pace === 'E') p.mins = Math.max(5, Math.round(p.mins * k));
  se.title = se.title.replace(/(\d+) min/, (_, n) => `${Math.max(5, Math.round(+n * k / 5) * 5)} min`);
}
export function restoreSession(se) { if (se.orig) { Object.assign(se, { mins: se.orig.mins, title: se.orig.title, parts: se.orig.parts, hardMins: se.orig.hardMins, type: se.orig.type || se.type }); delete se.orig; delete se.light; } }

// ---- feedback: one specific line about last week ----
export function feedbackLine(st, mon) {
  const sun = addDays(mon, 6), z = hrZones(st.profile);
  const ss = allSessions(st.plan).filter(s => s.date >= mon && s.date <= sun);
  const easy = ss.filter(s => s.done && s.runId && !HARD_TYPES.has(s.type)).map(s => st.runs.find(r => r.id === s.runId)).filter(Boolean);
  if (z && easy.length >= 2) {
    const ok = easy.filter(r => { const zs = zoneSeconds(r.samples, z); if (zs) { const t = zs.reduce((a, b) => a + b, 0) || 1; return (zs[0] + zs[1]) / t >= 0.7; } return r.avgHR && r.avgHR <= z[1].hi + 3; }).length;
    if (ok === easy.length) return `All ${easy.length} easy runs stayed easy (mostly zones 1\u20132). That\u2019s the hardest discipline in running.`;
    if (ok < easy.length / 2) return `${easy.length - ok} of ${easy.length} easy runs drifted into zone 3 or higher. Slower on those is the quickest win this week.`;
  }
  const str = ss.filter(s => s.type === 'strength');
  if (str.length && str.every(s => s.done)) return `Every strength session done (${str.length}). Strength work is the best-evidenced way to stay injury-free.`;
  const runs = ss.filter(s => !s.noRun), done = runs.filter(s => s.done).length;
  if (runs.length && done === runs.length) return `All ${done} runs done.`;
  if (runs.length) return `${done} of ${runs.length} runs done. Plans bend: the next week carries on from here.`;
  return null;
}

// ---- next week's proposal ----
/** Changes for the week starting `mon`, each with its reason. Nothing is changed here. */
export function proposals(st, mon) {
  const out = [];
  const wk = (st.plan?.weeks || []).find(w => w.monday === mon);
  if (!wk) return out;
  const feels = st.weekFeel || {};
  const last = [addDays(mon, -7), addDays(mon, -14)].map(m => feels[m]);
  const long = wk.sessions.find(s => s.type === 'long' || s.type === 'long_rp');
  const skips = allSessions(st.plan).filter(s => s.date >= addDays(mon, -7) && s.date < mon && s.skipReason === 'tired');
  if (last[0] === 'hard' && (last[1] === 'hard' || skips.length)) {
    // Worked out from the session as planned, so an accepted change reads the same afterwards.
    const lo = long?.orig || long;
    if (long) out.push({ id: 'long-down', text: `${lo.title} → about ${Math.max(10, Math.round(lo.mins * 0.9 / 5) * 5)} min`, why: last[1] === 'hard' ? 'The last two weeks felt too hard.' : 'Last week felt too hard and you skipped a run for tiredness.', apply: x => { const s = findSession(x.plan, long.id)?.session; if (s) { restoreSession(s); scaleSession(s, 0.9); } } });
    const q = wk.sessions.find(s => (HARD_TYPES.has(s.type) || HARD_TYPES.has(s.orig?.type)) && s.type !== 'tt' && s.type !== 'race');
    if (q) out.push({ id: 'q-easy', text: `${q.orig?.title || q.title} → an easy run of the same length`, why: 'Two hard-feeling weeks in a row: one easier week now saves a forced break later.', apply: x => { const s = findSession(x.plan, q.id)?.session; if (!s) return; s.orig = s.orig || { mins: s.mins, title: s.title, parts: JSON.parse(JSON.stringify(s.parts)), hardMins: s.hardMins, type: s.type }; s.type = 'easy'; s.title = `Easy ${Math.round(s.mins)} min`; s.parts = [{ label: 'Easy', mins: Math.round(s.mins), pace: 'E' }]; s.hardMins = 0; } });
  }
  // A week back after resting an injury: the quality session becomes easy, the long run shorter.
  const rested = allSessions(st.plan).some(s => s.date >= addDays(mon, -7) && s.date < mon && s.skipped === 'injured');
  if (rested && !out.length) {
    const q = wk.sessions.find(s => (HARD_TYPES.has(s.type) || HARD_TYPES.has(s.orig?.type)) && s.type !== 'tt' && s.type !== 'race');
    if (q) out.push({ id: 'q-easy', text: `${q.orig?.title || q.title} → an easy run of the same length`, why: 'You rested an injury last week. Easy runs first; hard sessions once it stays quiet.', apply: x => { const s = findSession(x.plan, q.id)?.session; if (!s) return; s.orig = s.orig || { mins: s.mins, title: s.title, parts: JSON.parse(JSON.stringify(s.parts)), hardMins: s.hardMins, type: s.type }; s.type = 'easy'; s.title = `Easy ${Math.round(s.mins)} min`; s.parts = [{ label: 'Easy', mins: Math.round(s.mins), pace: 'E' }]; s.hardMins = 0; } });
    const lo = long?.orig || long;
    if (long) out.push({ id: 'long-down', text: `${lo.title} → about ${Math.max(10, Math.round(lo.mins * 0.8 / 5) * 5)} min`, why: 'First week back after resting an injury: build back up over a week or two.', apply: x => { const s = findSession(x.plan, long.id)?.session; if (s) { restoreSession(s); scaleSession(s, 0.8); } } });
  }
  if (last[0] === 'easy' && last[1] === 'easy' && !st.niggles.some(n => !n.resolved)) out.push({ id: 'easy-note', text: 'Keep the plan as it is', why: 'Two weeks felt easy: that\u2019s the plan working. The long run already grows each week; adding more on top is how injuries start.', apply: null });
  const ew = weeklyEffort(st, 2, addDays(mon, -1))[1];
  if (ew?.planned && ew.pts > ew.planned * 1.3 && long && !out.some(o => o.id === 'long-down')) out.push({ id: 'long-hold', text: `${long.title}: keep it, but no extra runs`, why: `Last week was ${Math.round((ew.pts / ew.planned - 1) * 100)}% over the plan in effort points.`, apply: null });
  return out;
}

// ---- the review sheet ----
export function reviewSheet(mon = mondayOf(ymd())) {
  const lastMon = addDays(mon, -7);
  sheet('Week review', s => {
    const st = get();
    const goal = (st.goals || []).find(g => g.mon === lastMon);
    const fb = feedbackLine(st, lastMon);
    const props = proposals(st, mon);
    const acc = st.ui?.accepted?.[mon] || {};
    const nowGoal = (st.goals || []).find(g => g.mon === mon);
    const ifthen = (st.ifthen || []).find(g => g.mon === mon);
    const set = fn => { update(fn); s.refresh(); };
    return h('div', { class: 'review-loop' },
      goal ? section('Last week\u2019s goal', h('div', { class: 'card' }, h('p', { style: { margin: '0 0 8px' } }, goal.text),
        seg([['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']], goal.result || null, v => set(x => { x.goals.find(g => g.mon === lastMon).result = v; }), 'did you keep it'))) : null,
      fb ? section('Feedback', h('div', { class: 'card' }, h('p', { style: { margin: 0 } }, fb))) : null,
      section('How did last week feel?', seg([['easy', 'Too easy'], ['right', 'About right'], ['hard', 'Too hard']], st.weekFeel?.[lastMon] || null, v => set(x => { x.weekFeel = { ...(x.weekFeel || {}), [lastMon]: v }; }), 'how the week felt')),
      section('One small goal for this week', chips(GOAL_CHOICES, nowGoal ? [nowGoal.id] : [], v => set(x => { x.goals = [...(x.goals || []).filter(g => g.mon !== mon), { mon, id: v, text: GOAL_CHOICES.find(c => c[0] === v)[1] }].slice(-60); }), { multi: false }),
        h('div', { class: 'foot' }, 'A goal about how you train, not how fast: those last longer.')),
      isOn('ifthen') ? section('Your backup for a bad day', chips(BACKUPS, ifthen ? [ifthen.id] : [], v => set(x => { x.ifthen = [...(x.ifthen || []).filter(g => g.mon !== mon), { mon, id: v, text: BACKUPS.find(b => b[0] === v)[1] }].slice(-60); }), { multi: false }),
        h('div', { class: 'foot' }, 'It shows on Today when a run is still not done late in the day.')) : null,
      props.length ? section('This week\u2019s plan', list(...props.map(p => row({ title: p.text, meta: p.why,
        right: p.apply ? (acc[p.id] ? h('span', { class: 'badge good' }, acc[p.id] === 'yes' ? 'Done' : 'Kept') : h('span', { class: 'prop-btns' },
          h('button', { class: 'btn small', type: 'button', onclick: () => set(x => { p.apply(x); logChange(x, `${p.text}: ${p.why}`); x.ui = { ...(x.ui || {}), accepted: { ...(x.ui?.accepted || {}), [mon]: { ...(x.ui?.accepted?.[mon] || {}), [p.id]: 'yes' } } }; }) }, 'Accept'),
          h('button', { class: 'btn small secondary', type: 'button', onclick: () => set(x => { x.ui = { ...(x.ui || {}), accepted: { ...(x.ui?.accepted || {}), [mon]: { ...(x.ui?.accepted?.[mon] || {}), [p.id]: 'no' } } }; }) }, 'Keep original'))) : null }))),
        h('div', { class: 'foot' }, 'Nothing changes unless you accept it.')) : section('This week\u2019s plan', h('div', { class: 'card small' }, 'No changes suggested. The plan carries on as written.')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => { update(x => { x.ui = { ...(x.ui || {}), reviewDone: mon }; }); s.close(); toast('Week reviewed'); } }, 'Done')));
  }, { tall: true });
}

// ---- skip with a reason ----
export function skipSheet(id) {
  const f = findSession(get().plan, id);
  if (!f) return;
  sheet('Skip this run?', s => h('div', {},
    h('p', { class: 'small muted' }, 'One tap. It changes what the app suggests next.'),
    list(
      row({ left: tile('plan', 'blue'), title: 'Busy', meta: 'The plan carries on as normal.', onclick: () => { s.close(); markSession(id, { skipped: true, skipReason: 'busy' }); } }),
      row({ left: tile('moon', 'indigo'), title: 'Tired', meta: 'No pain, just low on energy. Monday\u2019s review eases the week if it keeps happening.', onclick: () => { s.close(); markSession(id, { skipped: true, skipReason: 'tired' }); } }),
      row({ left: tile('x', 'orange'), title: 'Injured or in pain', meta: 'Opens the pain log: show where it hurts, then choose rest days.', onclick: () => { s.close(); painSheet({ date: f.session.date, minRest: 1, source: 'skip' }); } }),
      row({ left: tile('heart', 'red'), title: 'Ill', meta: 'Pauses the next few days and keeps your streak.', onclick: () => { s.close(); illSheet(f.session.date); } }),
      row({ left: tile('minus', 'gray'), title: 'Didn\u2019t feel like it', meta: 'That\u2019s allowed. Don\u2019t double up tomorrow to make up for it.', onclick: () => { s.close(); markSession(id, { skipped: true, skipReason: 'meh' }); } }))));
}

// ---- if-then backup on Today ----
export function backupRow(st, today = ymd(), now = new Date()) {
  if (!isOn('ifthen') || now.getHours() < 17) return null;
  const it = (st.ifthen || []).find(g => g.mon === mondayOf(today));
  const se = allSessions(st.plan).find(s => s.date === today && !s.noRun && !s.done && !s.skipped);
  if (!it || !se) return null;
  return row({ left: tile('sync', 'teal'), title: 'Your backup plan', meta: it.text, onclick: it.id === 'short' ? () => { update(x => { const s = findSession(x.plan, se.id)?.session; if (s) { scaleSession(s, 20 / s.mins); logChange(x, `${se.title} shortened to 20 min (backup plan)`); } }); toast('Shortened to 20 min easy'); } : null });
}

// ---- busy and travel weeks ----
export function busyWeek(n, on = true) {
  update(x => {
    const w = x.plan.weeks.find(q => q.n === n);
    if (!w) return;
    const today = ymd();
    for (const s of w.sessions) if (s.date >= today && !s.done) { if (on) { if (!s.noRun && s.type !== 'tt' && s.type !== 'race') scaleSession(s, 0.65); } else restoreSession(s); }
    w.busy = on || undefined;
    logChange(x, on ? `Week ${n}: busy week, runs shortened to about two thirds` : `Week ${n}: back to the full plan`);
  });
  toast(on ? 'Busy week: same runs, about two thirds as long' : 'Back to the full week');
}
export function travelWeek(n, on = true) {
  update(x => {
    const w = x.plan.weeks.find(q => q.n === n);
    if (!w) return;
    const today = ymd();
    let kept = 0;
    for (const s of w.sessions) {
      if (s.date < today || s.done || s.noRun) continue;
      if (on) {
        s.orig = s.orig || { mins: s.mins, title: s.title, parts: JSON.parse(JSON.stringify(s.parts)), hardMins: s.hardMins, type: s.type };
        if (kept < 3) { s.type = 'easy'; s.mins = 30; s.title = 'Any easy run 30 min'; s.parts = [{ label: 'Easy', mins: 30, pace: 'E' }]; s.hardMins = 0; kept++; }
        else { s.skipped = 'travel'; }
      } else { if (s.orig?.type) s.type = s.orig.type; restoreSession(s); if (s.skipped === 'travel') s.skipped = false; }
    }
    w.travel = on || undefined;
    logChange(x, on ? `Week ${n}: travel week, any 3 easy runs` : `Week ${n}: back from travel`);
  });
  toast(on ? 'Travel week: any three easy runs, any day' : 'Back to the full week');
}

export function weekModesSheet() {
  const st = get(), wk = weekOf(st.plan, ymd());
  if (!wk) return;
  sheet('This week', s => h('div', {},
    list(
      isOn('busy') ? row({ left: tile('timer', 'orange'), title: wk.busy ? 'Undo busy week' : 'Busy week', meta: 'Exams or a hectic week: keep every run, about two thirds as long. Keeping the habit matters more than the minutes.', onclick: () => { s.close(); busyWeek(wk.n, !wk.busy); } }) : null,
      isOn('modes') ? row({ left: tile('map', 'teal'), title: wk.travel ? 'Undo travel week' : 'Travel week', meta: 'Away from home: any three easy runs of about 30 min, no hard sessions.', onclick: () => { s.close(); travelWeek(wk.n, !wk.travel); } }) : null,
      isOn('modes') ? h('div', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Treadmill paces'), h('div', { class: 'meta' }, 'Show paces as km/h too, for a gym treadmill. Set the incline to 1%.')),
        h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Treadmill paces', checked: !!st.prefs?.treadmill, onchange: e => update(x => { x.prefs = { ...(x.prefs || {}), treadmill: e.target.checked }; }) })) : null)));
}
export const kmh = secPerKm => (3600 / secPerKm).toFixed(1) + ' km/h';

// ---- the change log ----
export function changesSection(st) {
  if (!isOn('changelog') || !st.plan?.changes?.length) return null;
  return section('Changes to the plan', list(...[...st.plan.changes].reverse().slice(0, 8).map(c => row({ title: c.text, meta: fmtDate(c.date, { day: true, year: true }) }))),
    st.plan.changes.length > 8 ? h('div', { class: 'foot' }, `${st.plan.changes.length - 8} older changes not shown.`) : null);
}

// ---- other sport ----
export const SPORTS = [['pe', 'PE', 0.9], ['football', 'Football', 1.1], ['cycling', 'Cycling', 0.7], ['swim', 'Swimming', 0.6], ['gym', 'Gym', 0.8], ['robotics', 'Robotics day', 0.25], ['walk', 'Long walk', 0.4], ['other', 'Other', 0.8]];
export const crossPoints = (sport, mins, rpe) => Math.round(mins * rpeWeight(rpe) * (SPORTS.find(x => x[0] === sport)?.[2] ?? 0.8));
export function crossSheet() {
  const f = { sport: 'pe', mins: 60, rpe: 5, date: ymd() };
  sheet('Other sport', s => {
    const out = h('div', { class: 'small muted' });
    const upd = () => { out.textContent = `About ${crossPoints(f.sport, f.mins, f.rpe)} effort points. Football is heavier on the legs than cycling at the same effort, so it counts more.`; };
    upd();
    const recent = (get().cross || []).slice(-5).reverse();
    return h('div', {},
      chips(SPORTS.map(x => [x[0], x[1]]), [f.sport], v => { f.sport = v; upd(); }, { multi: false }),
      h('div', { class: 'list', style: { marginTop: '10px' } },
        h('div', { class: 'row stack pick' }, h('div', { class: 'title' }, 'Minutes'),
          h('div', { class: 'wheel-group' }, wheel({ values: Array.from({ length: 48 }, (_, i) => (i + 1) * 5), value: f.mins, visible: 3, label: 'minutes', onchange: v => { f.mins = v; upd(); } }), h('span', { class: 'wsep unit' }, 'min'))),
        h('div', { class: 'row stack pick' }, h('div', { class: 'title' }, 'How hard, 1 to 10'),
          rpeDial(f.rpe, v => { f.rpe = v; upd(); }, { onchange: v => { f.rpe = v; upd(); } })),
        inputRow('Day', h('input', { type: 'date', value: f.date, onchange: e => { f.date = e.target.value || ymd(); } }))),
      out,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => {
        if (!f.mins) return;
        update(x => { x.cross = [...(x.cross || []), { id: uuid(), date: f.date, sport: f.sport, mins: f.mins, rpe: f.rpe, pts: crossPoints(f.sport, f.mins, f.rpe) }].slice(-400); });
        s.close(); toast('Added to your effort');
      } }, 'Add')),
      recent.length ? section('Recent', list(...recent.map(c => row({ title: `${SPORTS.find(x => x[0] === c.sport)?.[1] || c.sport} · ${c.mins} min`, meta: fmtDate(c.date, { day: true }), val: `${c.pts} pts`, onclick: () => { update(x => { x.cross = x.cross.filter(q => q.id !== c.id); }); s.refresh(); toast('Removed'); } }))), h('div', { class: 'foot' }, 'Tap one to remove it.')) : null);
  });
}

export { DAY_NAMES, parseYmd, daysBetween, icon };
