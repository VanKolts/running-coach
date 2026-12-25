// Run reminders: the sheet on Today for one day's reminder, and the setting in You.

import { get, update } from '../store.js';
import { h, section, list, seg, sheet, toast } from '../ui.js';
import { wheel, wheelGroup } from '../motion.js';
import { call } from '../native.js';
import { usualHour } from '../fromhealth.js';
import { parseYmd } from '../util.js';
import { remindPrefs, reminderTime, minutesUntil, SOON_MIN } from '../reminders.js';

const HOURS = Array.from({ length: 19 }, (_, i) => i + 5);          // 05–23
const MINS = Array.from({ length: 12 }, (_, i) => i * 5);
const two = n => String(n).padStart(2, '0');

/** Hour and minute wheels. onchange('HH:MM'). */
function timeWheels(hhmm, onchange) {
  let [H, M] = hhmm.split(':').map(Number);
  M = Math.round(M / 5) * 5 % 60;
  const out = () => onchange(`${two(H)}:${two(M)}`);
  return wheelGroup([
    wheel({ values: HOURS, value: H, format: two, label: 'hour', onchange: v => { H = v; out(); } }),
    h('span', { class: 'wsep' }, ':'),
    wheel({ values: MINS, value: M, format: two, label: 'minute', onchange: v => { M = v; out(); } }),
  ], 'Time');
}

/** A sensible first guess: your usual run hour on that weekday, or an hour from now. */
function guess(st, date) {
  const runs = st.runs || [];
  const hr = runs.length ? usualHour(runs, parseYmd(date).getDay()) : null;
  if (hr != null && hr !== 7) return `${two(hr)}:00`;
  const d = new Date(Date.now() + 3600e3);
  return `${two(d.getHours())}:${two(Math.ceil(d.getMinutes() / 5) * 5 % 60)}`;
}

async function allowed() {
  const ok = await call('notify.authorize').catch(() => false);
  update(x => { x.ui = { ...(x.ui || {}), notifyAsked: true }; });
  if (!ok) toast('Turn on notifications in the Settings app → Notifications → Run Coach');
  return ok;
}

/** Pick (or clear) the reminder for one day's run. */
export function reminderSheet(date, title) {
  const st = get();
  const had = reminderTime(st, date);
  let pick = had || guess(st, date);
  sheet('Remind me', s => {
    const note = h('p', { class: 'small muted', style: { textAlign: 'center', margin: '10px 0 0' } });
    const say = () => {
      const m = minutesUntil(date, pick);
      note.textContent = m < 0 ? 'That time has gone.' : m < SOON_MIN ? `That's under ${SOON_MIN} minutes away, so there'd be no reminder. Just get ready.` : `A notification at ${pick}: "${title}".`;
    };
    say();
    const set = async () => {
      const m = minutesUntil(date, pick);
      if (m < SOON_MIN) { s.close(); toast(m < 0 ? 'That time has gone' : 'That soon, no reminder needed. Have a good run!'); return; }
      if (!(await allowed())) return;
      update(x => { x.reminders = { ...(x.reminders || {}), [date]: pick }; });
      s.close();
      toast(`Reminder set for ${pick}`);
    };
    return h('div', {},
      timeWheels(pick, v => { pick = v; say(); }),
      note,
      h('div', { class: 'actions', style: { marginTop: '14px' } },
        h('button', { class: 'btn', type: 'button', onclick: set }, 'Remind me'),
        had ? h('button', { class: 'btn secondary', type: 'button', onclick: () => {
          update(x => { x.reminders = { ...(x.reminders || {}), [date]: 'none' }; });
          s.close(); toast('No reminder today');
        } }, 'No reminder') : null));
  });
}

/** The setting: a usual time every run day, pick each day, or off. */
export function reminderSettingsSheet() {
  sheet('Run reminders', s => {
    const box = h('div');
    const draw = () => {
      const p = remindPrefs(get());
      const time = p.time || '17:30';
      box.replaceChildren(
        seg([['time', 'Usual time'], ['pick', 'Pick each day'], ['off', 'Off']], p.mode, async v => {
          if (v !== 'off' && !(await allowed())) return;
          update(x => { x.prefs = { ...(x.prefs || {}), remind: { ...remindPrefs(x), mode: v, time: remindPrefs(x).time || time } }; });
          draw();
        }, 'reminder kind'),
        p.mode === 'time' ? section('Every run day at', list(h('div', { class: 'row stack' }, timeWheels(time, v => {
          update(x => { x.prefs = { ...(x.prefs || {}), remind: { ...remindPrefs(x), time: v } }; });
        })))) : null,
        h('p', { class: 'small muted', style: { margin: '12px 4px 0' } },
          p.mode === 'time' ? 'You get a notification at this time on each run day. To change one day, tap the bell on Today.'
          : p.mode === 'pick' ? 'No set time. On Today, tap the bell on your run and choose when to be reminded.'
          : 'No run reminders.',
          p.mode !== 'off' ? ` A time less than ${SOON_MIN} minutes away gets no reminder. Done or skipped runs don't either.` : ''));
    };
    draw();
    return box;
  });
}

export const reminderLabel = st => {
  const p = remindPrefs(st);
  return p.mode === 'off' ? 'Off' : p.mode === 'time' ? `Run days at ${p.time || '17:30'}` : 'Pick each day';
};
