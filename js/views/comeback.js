// Easing back in, on screen: the card on Today, the page behind it, and your own
// controls: move a time trial later, swap a hard run for an easy one, or keep it hard.
// The rule itself is in ../comeback.js.

import { get, update } from '../store.js';
import { h, row, list, section, sheet, toast, tile } from '../ui.js';
import { isOn } from '../features.js';
import { haptic } from '../native.js';
import { findSession, planSessions, HARD_TYPES } from '../plan.js';
import { comeback, testWeeks, moveTest, swapForEasy } from '../comeback.js';
import { undoLighter } from './lighter.js';
import { logChange } from './safety.js';
import { nigglePage } from './pain.js';
import { rebuildSheet } from './today.js';
import { ymd, fmtDate, addDays, daysBetween } from '../util.js';

const day = d => fmtDate(d, { day: true });
export const easing = (st = get(), today = ymd()) => (isOn('comeback', st) ? comeback(st, today) : null);
const openNote = o => o.kind === 'injured' ? 'Counted as if it were gone today. It moves on each day it still hurts.' : 'Counted from the last day you\u2019ve set aside.';

/** The Today card: what is off the plan, and until when. */
export function comebackCard(st, today = ymd()) {
  const c = easing(st, today);
  if (!c) return null;
  if (!c.active && !planSessions(st.plan).some(s => s.eased && !s.done && s.date >= today)) return null;
  const title = c.kind === 'red' ? 'Easy or rest today' : c.active ? `Easy runs only until ${fmtDate(c.easyUntil)}` : 'Building back up';
  const meta = c.kind === 'red' ? 'Your readiness is red, so today\u2019s hard work is off.' : c.active ? `After ${c.label}. Hard runs, sprints and strides are out of the plan. Tap for the dates.` : `After ${c.label}: time trials wait until ${fmtDate(c.testFrom)}.`;
  return list(row({ left: tile('sync', 'blue'), title, meta, onclick: comebackSheet }));
}

export function comebackSheet() {
  sheet('Easing back in', s => {
    const st = get(), today = ymd(), c = easing(st, today);
    if (!c) return h('p', { class: 'muted' }, 'Nothing to ease back from. The plan is as written.');
    const changed = planSessions(st.plan).filter(q => q.eased && !q.done && q.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    const nig = c.niggleId && st.niggles.find(n => n.id === c.niggleId && !n.resolved);
    const long = Math.max(0, ...c.list.map(o => o.days || 0));
    return h('div', {},
      h('p', { class: 'lead' }, `After ${c.label}, easy running comes first and speed comes last.`),
      list(
        c.easyUntil >= today ? row({ left: tile('run', 'green'), title: `Until ${day(c.easyUntil)}`, meta: `Easy runs only: no hard sessions or sprints.${c.stridesFrom <= c.easyUntil && c.stridesFrom > today ? ` Strides are back from ${fmtDate(c.stridesFrom)}.` : ' No strides either.'}` }) : null,
        row({ left: tile('bolt', 'orange'), title: `From ${day(c.easyUntil >= today ? addDays(c.easyUntil, 1) : today)}`, meta: c.kind === 'injured' ? 'Hard sessions again, if every easy run was pain-free.' : 'Hard sessions again, if the easy runs felt normal.' }),
        c.testFrom > today ? row({ left: tile('trophy', 'purple'), title: `From ${day(c.testFrom)}`, meta: 'Time trials and tune-up races, after some normal training.' }) : null),
      c.list.length > 1 ? section('Why, and until when', list(...c.list.map(o => row({ title: `After ${o.label}`, meta: o.easyUntil >= today ? `Easy only until ${fmtDate(o.easyUntil)}` : `Easy part done. Shorter runs or tests until ${fmtDate(o.testFrom)}` })))) : null,
      c.open ? h('p', { class: 'small muted' }, openNote(c)) : null,
      nig ? h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => { s.close(); nigglePage(nig.id); } }, `Update ${c.label}, or mark it gone`)) : null,
      changed.length ? section('Changed in your plan', list(...changed.slice(0, 12).map(q => row({ title: `${fmtDate(q.date, { day: true })}: ${q.title}`, meta: easedText(q) }))),
        h('div', { class: 'foot' }, 'If you mark it gone, undo the rest or put a run back, these change back by themselves.')) : null,
      c.kind === 'injured' ? section('Before you run hard again', h('div', { class: 'card small' }, h('ul', { style: { margin: 0, paddingLeft: '20px' } },
        h('li', {}, 'You can walk fast for 30 minutes with no pain.'),
        h('li', {}, 'Any soreness after an easy run is gone within a day.'),
        h('li', {}, 'Stop and step back if it is sharp, gets worse as you run, swells, or lasts over 48 hours.')))) : null,
      long >= 15 && !st.plan.custom ? section('A longer break', h('p', { class: 'small' }, 'After two weeks or more it is worth rebuilding the plan from what you can do now.'),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn secondary block', type: 'button', onclick: () => { s.close(); rebuildSheet(); } }, 'Rebuild from this week'))) : null,
      h('p', { class: 'small muted' }, 'The checks are from NHS return-to-running leaflets (',
        h('a', { href: 'https://www.ouh.nhs.uk/media/tinj0s3i/86729running.pdf', target: '_blank', rel: 'noopener noreferrer' }, 'Oxford'), ', ',
        h('a', { href: 'https://www.berkshirehealthcare.nhs.uk/media/2jmpfnad/return-to-running-bh1165q-feb-2026.pdf', target: '_blank', rel: 'noopener noreferrer' }, 'Berkshire'),
        '). They say easy first and intensity last, but give no exact number of days for a short break: the dates are this app\u2019s own rule, longer the longer you were off. A physio\u2019s advice comes first.'));
  }, { tall: true });
}

/** What a changed session was, and why, in one line. */
export function easedText(s) {
  const e = s.eased;
  if (!e) return s.keep ? 'Kept hard: your choice.' : null;
  if (e.kind === 'test') return `Moved from ${fmtDate(e.day)}, so you have some normal training first.`;
  if (e.before.type === 'tt') return `Was ${e.before.title}. ${e.movedTo ? `It moved to ${fmtDate(e.movedTo)}.` : e.next ? `Too soon after ${e.why}: your next one is on ${fmtDate(e.next)}.` : `Too soon after ${e.why}.`}`;
  if (e.shorter) return `Was ${e.before.title}: shorter ${e.kind === 'cap' ? `because ${e.why}` : `while you build back after ${e.why}`}.`;
  return `Was ${e.before.title}. Easing back after ${e.why}.`;
}

/** Your own choices for a run: [label, icon, action]. `done` closes the sheet it sits in. */
export function runChoices(s, done = () => {}) {
  if (s.done || s.noRun || s.runId || s.type === 'race' || s.date < ymd()) return [];
  const out = [];
  if (s.type === 'tt' && !s.tuneUp) out.push(['Move it later', 'plan', () => { done(); testSheet(s.id); }]);
  if (HARD_TYPES.has(s.type) && !s.light && !s.skipped) out.push(['Swap for an easy run', 'moon', () => { done(); swapEasy(s.id); }]);
  if (s.light?.why === 'swap') out.push([`Back to ${s.orig?.title || 'the hard run'}`, 'sync', () => { done(); update(x => { const f = findSession(x.plan, s.id); if (f) undoLighter(x, f.session); }); toast('Back to the full run'); }]);
  if (s.eased && s.eased.kind !== 'injured' && s.eased.kind !== 'test' && !s.skipped) out.push(['Keep it as planned', 'bolt', () => { done(); setKeep(s.id, true); }]);
  if (s.keep) out.push(['Follow the advice again', 'sync', () => { done(); setKeep(s.id, false); }]);
  return out;
}

function setKeep(id, on) {
  let title = '';
  update(x => { const f = findSession(x.plan, id); if (!f) return; if (on) f.session.keep = true; else delete f.session.keep; title = f.session.eased?.before.title || f.session.title; logChange(x, on ? `${fmtDate(f.session.date)}: kept ${title} as planned` : `${fmtDate(f.session.date)}: following the advice again`); });
  toast(on ? `${title} is back. Stop if it doesn\u2019t feel right.` : 'Following the advice again');
}

export function swapEasy(id) {
  let was = '', now = '';
  update(x => { const f = findSession(x.plan, id); if (!f) return; was = f.session.title; swapForEasy(f.session); now = f.session.title; logChange(x, `${fmtDate(f.session.date, { day: true })}: ${was} swapped for ${now}`); });
  if (!now) return;
  haptic('success');
  toast(`${now} instead of ${was}`, { action: 'Undo', onAction: () => update(x => { const f = findSession(x.plan, id); if (f) undoLighter(x, f.session); }) });
}

/** Pick a later week for a time trial. */
export function testSheet(id) {
  sheet('Move the time trial', s => {
    const st = get(), today = ymd(), f = findSession(st.plan, id);
    if (!f) return h('p', { class: 'muted' }, 'This time trial is no longer in the plan.');
    const c = easing(st, today), from = [addDays(f.week.monday, 7), c?.testFrom || ''].sort().pop();
    const opts = testWeeks(st.plan, from, { except: id }).slice(0, 8);
    const others = planSessions(st.plan).filter(q => q.type === 'tt' && q.id !== id && !q.done && !q.skipped);
    const near = d => others.find(q => Math.abs(daysBetween(q.date, d)) < 21);
    return h('div', {},
      h('p', { class: 'lead' }, `It\u2019s on ${day(f.session.date)}. Pick a later week: the app puts it on that week\u2019s best day.`),
      opts.length ? list(...opts.map(o => row({ title: day(o.date), meta: `Week ${o.week.n} \u00b7 in place of ${o.session.title}${o.week.recovery ? ' \u00b7 a lighter week' : ''}${near(o.date) ? ` \u00b7 close to your trial on ${fmtDate(near(o.date).date)}` : ''}`, onclick: () => {
        const snap = JSON.stringify(st.plan.weeks); let to = null;
        update(x => { to = moveTest(x.plan, id, o.week.monday, today); if (to) logChange(x, `Time trial moved from ${fmtDate(f.session.date)} to ${fmtDate(to)}`); });
        s.close(); haptic('success');
        toast(to ? `Time trial moved to ${day(to)}` : 'That week has changed. Try again.', to ? { action: 'Undo', onAction: () => update(x => { x.plan.weeks = JSON.parse(snap); }) } : {});
      } }))) : h('div', { class: 'card small' }, 'No later week has room: the rest are too close to your race, or already have a time trial.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn secondary block', type: 'button', onclick: () => { s.close(); swapEasy(id); } }, 'Do an easy run instead')));
  });
}

/** After logging pain or illness: what the plan now does, in one sentence. */
export function easingLine(st = get(), today = ymd()) {
  const c = easing(st, today);
  return c?.active ? `Easy runs only until ${fmtDate(c.easyUntil)}; time trials wait until ${fmtDate(c.testFrom)}.` : null;
}
