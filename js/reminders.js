// Run reminders. A notification on the phone at the time you plan to run.
//
// prefs.remind: { mode: 'time' | 'pick' | 'off', time: 'HH:MM', days: { 0–6: 'HH:MM' | 'none' } }
//   time: every run day at a set time: that weekday's own time (days, Sunday = 0) or
//         else `time`; change it for one day on Today
//   pick: no set time; on Today you pick a time for that day's run
// reminders[date]: a time for that day only, or 'none' for no reminder that day.
//
// A time less than 15 minutes away gets no reminder: you'd be getting ready already.

import { checkupReminder } from './guards.js';
import { allSessions } from './plan.js';
import { ymd, addDays, parseYmd, daysBetween } from './util.js';
import { native, call } from './native.js';

export const SOON_MIN = 15;
export const remindPrefs = st => ({ mode: 'pick', time: null, ...(st.prefs?.remind || {}) });

/** When the reminder for this date is ('HH:MM'), or null for none. */
export function reminderTime(st, date) {
  const p = remindPrefs(st);
  if (p.mode === 'off') return null;
  const one = st.reminders?.[date];
  if (one === 'none') return null;
  if (one) return one;
  if (p.mode !== 'time') return null;
  const wd = p.days?.[parseYmd(date).getDay()];
  return wd === 'none' ? null : wd || p.time;
}

export const atOf = (date, hhmm) => { const d = parseYmd(date); const [h, m] = hhmm.split(':').map(Number); d.setHours(h, m, 0, 0); return d; };
/** Minutes from now until that time on that date (negative if gone). */
export const minutesUntil = (date, hhmm, now = new Date()) => (atOf(date, hhmm) - now) / 60000;

/** The reminders for the next 7 days' runs that aren't done, skipped or too close. */
export function reminderList(st, now = new Date()) {
  if (!st.plan || remindPrefs(st).mode === 'off') return [];
  const today = ymd(now), end = addDays(today, 6);
  return allSessions(st.plan)
    .filter(s => s.date >= today && s.date <= end && !s.noRun && !s.done && !s.skipped)
    .map(s => {
      const t = reminderTime(st, s.date);
      if (!t || minutesUntil(s.date, t, now) < SOON_MIN) return null;
      const mins = s.mins && !/\bmin\b/.test(s.title) ? ` · ${s.mins} min` : '';
      return { id: 'r' + s.date.replaceAll('-', ''), at: +atOf(s.date, t), title: 'Time for your run', body: `${s.title}${mins}. Open Run Coach for the details.` };
    })
    .filter(Boolean)
    // one a day, even on a day with two runs
    .filter((r, i, a) => a.findIndex(q => q.id === r.id) === i);
}

let timer = null, last = '';
export function syncReminders(st) {
  if (!native) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    // The phone keeps the first 14, so the monthly one goes in front.
    const list = [...checkupReminder(st), ...reminderList(st)];
    const key = JSON.stringify(list);
    if (key === last) return;
    last = key;
    call('notify.runs', { list }).catch(() => { last = ''; });
  }, 1500);
}

/** The weekdays (Sunday = 0) your plan has runs on, over the next two weeks, Monday first. */
export function runWeekdays(st, today = ymd()) {
  if (!st.plan) return [];
  const end = addDays(today, 13);
  const set = new Set(allSessions(st.plan).filter(s => !s.noRun && s.date >= today && s.date <= end).map(s => parseYmd(s.date).getDay()));
  return [1, 2, 3, 4, 5, 6, 0].filter(d => set.has(d));
}
