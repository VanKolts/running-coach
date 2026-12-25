// Run reminders. A notification on the phone at the time you plan to run.
//
// prefs.remind: { mode: 'time' | 'pick' | 'off', time: 'HH:MM' }
//   time: every run day at your usual time (change it for one day on Today)
//   pick: no set time; on Today you pick a time for that day's run
// reminders[date]: a time for that day only, or 'none' for no reminder that day.
//
// A time less than 15 minutes away gets no reminder: you'd be getting ready already.

import { allSessions } from './plan.js';
import { ymd, addDays, parseYmd } from './util.js';
import { native, call } from './native.js';

export const SOON_MIN = 15;
export const remindPrefs = st => ({ mode: 'pick', time: null, ...(st.prefs?.remind || {}) });

/** When the reminder for this date is ('HH:MM'), or null for none. */
export function reminderTime(st, date) {
  const p = remindPrefs(st);
  if (p.mode === 'off') return null;
  const one = st.reminders?.[date];
  if (one === 'none') return null;
  return one || (p.mode === 'time' ? p.time : null);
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
    const list = reminderList(st);
    const key = JSON.stringify(list);
    if (key === last) return;
    last = key;
    call('notify.runs', { list }).catch(() => { last = ''; });
  }, 1500);
}
