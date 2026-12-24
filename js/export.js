// "Export for an AI": all your running and health data as one Markdown file that a
// chat assistant (Claude, for example) can read and reason about.
//
// Markdown with compact tables reads well for both people and language models, and
// is far shorter than the JSON backup: no per-second samples or ids. The AI key, the
// coach chat and anything about other apps are left out.

import { hrZones, paces, PACE_NAMES } from './science.js';
import { GOALS, SESSION_INFO, phaseName } from './plan.js';
import { runEffort, weeklyEffort, RPE_WORDS } from './effort.js';
import { ymd, fmtTime, fmtPace, mondayOf, addDays } from './util.js';
import { errorLogLines } from './labcore.js';

const cell = v => (v == null || v === '' ? '' : String(v).replace(/\|/g, '/').replace(/\n/g, ' '));
const table = (head, rows) => rows.length
  ? [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map(r => `| ${r.map(cell).join(' | ')} |`)].join('\n')
  : '_None._';

export function exportMarkdown(st, today = ymd()) {
  const p = st.profile || {}, z = hrZones(p), out = [];
  out.push(`# Run Coach data, exported ${today}`, '',
    'How to read this: distances in km, times as h:mm:ss or m:ss, paces per km, heart rate in beats per minute.',
    '"Effort points" are the app\'s own load measure: minutes weighted by intensity (zone 1 ×1, zone 2 ×1.5, zone 3 ×2.5, zone 4 ×4, zone 5 ×6),',
    'averaged with the runner\'s own 1–10 rating when there is one. An easy 30 minutes is about 45 points.', '');

  // Profile
  out.push('## Runner', '');
  const prof = [
    ['Age', p.age], ['Weight (kg)', p.weight], ['Level', p.level], ['Resting HR', p.restHR], ['Max HR', p.maxHR],
    ['Fitness (VDOT)', p.vdot ? `${p.vdot.toFixed(1)}${p.vdotFrom ? ` (from ${p.vdotFrom})` : ''}` : null],
    ['Notes', p.notes],
  ].filter(([, v]) => v != null && v !== '');
  out.push(...prof.map(([k, v]) => `- ${k}: ${v}`));
  if (z) out.push(`- Heart-rate zones: ${z.map((x, i) => `Z${i + 1} ${x.lo}–${x.hi}`).join(', ')}`);
  if (p.vdot) { const q = paces(p.vdot); out.push(`- Training paces: easy ${fmtPace(Math.min(...q.E), false)}–${fmtPace(Math.max(...q.E), false)}, ${['T', 'I', 'R'].map(k => `${PACE_NAMES[k].toLowerCase()} ${fmtPace(q[k], false)}`).join(', ')}`); }
  const G = st.goal && GOALS[st.goal.type];
  if (G) out.push(`- Goal: ${G.label}${st.goal.date ? ` on ${st.goal.date}` : ''}${st.goal.targetSec ? `, target ${fmtTime(st.goal.targetSec)}` : ''}`);
  out.push('');

  // Plan
  const P = st.plan;
  if (P) {
    out.push('## Training plan', '', `${P.custom ? `"${P.custom.name}", the runner's own plan` : 'Built by the app'}: ${P.weeks.length} weeks, ${P.start} to ${P.end}.`, '');
    out.push(table(['Week', 'Monday', 'Phase', 'Planned min', 'Sessions (✓ done, ✗ missed, – skipped)'],
      P.weeks.map(w => [w.n, w.monday, phaseName(w), Math.round(w.mins),
        w.sessions.map(s => `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(s.date + 'T12:00').getDay()]} ${s.title}${s.done ? ' ✓' : s.skipped ? ' –' : s.date < today && !s.noRun ? ' ✗' : ''}`).join('; ')])), '');
  }

  // Runs
  const findS = id => { for (const w of P?.weeks || []) for (const s of w.sessions) if (s.id === id) return s; return null; };
  const runs = [...st.runs].sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date));
  out.push(`## Runs (${runs.length}, newest first)`, '');
  out.push(table(['Date', 'Kind', 'km', 'Time', 'Pace', 'Avg HR', 'Max HR', 'Effort pts', 'Felt (1–10)', 'Planned session', 'Notes'],
    runs.map(r => [r.date, r.kind || 'run', r.distance ? (r.distance / 1000).toFixed(2) : '', fmtTime(r.duration),
      r.distance ? fmtPace(r.duration / (r.distance / 1000), false) : '', r.avgHR ? Math.round(r.avgHR) : '', r.maxHR ? Math.round(r.maxHR) : '',
      runEffort(r, p).pts, r.rpe ? `${r.rpe} (${RPE_WORDS[r.rpe].toLowerCase()})` : '', r.sessionId ? findS(r.sessionId)?.title || '' : '', r.notes || ''])), '');

  // Weeks
  const first = runs.length ? runs[runs.length - 1].date : today;
  const nWeeks = Math.min(104, Math.max(1, Math.round((new Date(mondayOf(today)) - new Date(mondayOf(first))) / 6048e5) + 1));
  const weeks = weeklyEffort(st, nWeeks, today);
  out.push('## Weeks', '');
  out.push(table(['Week of', 'Runs', 'km', 'Minutes', 'Effort pts', 'Planned pts'],
    weeks.map(w => { const rs = st.runs.filter(r => r.date >= w.mon && r.date <= addDays(w.mon, 6)); return [w.mon, rs.length, (rs.reduce((a, r) => a + (r.distance || 0), 0) / 1000).toFixed(1), Math.round(rs.reduce((a, r) => a + r.duration, 0) / 60), w.pts, w.planned ?? '']; })), '');

  // Daily health
  const byDay = new Map();
  for (const m of st.metrics) { if (!byDay.has(m.date)) byDay.set(m.date, {}); byDay.get(m.date)[m.kind] = m.value; }
  const days = [...byDay.keys()].sort().reverse().slice(0, 365);
  out.push(`## Daily health (last ${days.length} days with data, newest first)`, '', 'Sleep is hours asleep, dated by the morning the runner woke up. HRV is SDNN in ms. VO2max is the Apple Watch estimate.', '');
  out.push(table(['Date', 'Resting HR', 'HRV', 'Sleep h', 'VO2max', 'Weight kg'], days.map(d => { const v = byDay.get(d); return [d, v.rhr, v.hrv, v.sleep, v.vo2, v.weight]; })), '');

  // Check-ins and niggles
  if (st.checkins.length) {
    out.push('## Daily check-ins', '');
    out.push(table(['Date', 'Sleep (1 poor–5 great)', 'Legs (1 fresh–5 sore)', 'Stress (1 low–5 high)', 'Note'], [...st.checkins].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 120).map(c => [c.date, c.sleep, c.legs, c.stress, c.note])), '');
  }
  if (st.niggles.length) {
    out.push('## Niggles (pain reports)', '');
    out.push(table(['Since', 'Where', 'Pain /10', 'Resolved', 'Note'], st.niggles.map(n => [n.date, n.where, n.pain, n.resolved || 'open', n.note])), '');
  }
  if (st.shoes.length) out.push('## Shoes', '', ...st.shoes.map(s => `- ${s.name}: from ${s.added}${s.retired ? `, retired ${s.retired}` : ''}`), '');
  if (st.race?.debrief && Object.values(st.race.debrief).some(Boolean)) out.push('## Race debrief', '', ...Object.entries(st.race.debrief).filter(([, v]) => v).map(([k, v]) => `- ${{ well: 'Went well', hurt: 'Got hard', next: 'Next time' }[k] || k}: ${v}`), '');
  if (st.lab?.done?.length) out.push('## Self-experiments', '', ...st.lab.done.map(x => `- ${x.id}, ${x.start} to ${x.end}: ${x.d != null ? `A minus B = ${x.d.toFixed(2)} rating points against heart rate (${x.sure}, ${x.n.join('+')} runs)` : 'not enough runs'}`), '');
  out.push(...errorLogLines());
  return out.join('\n');
}
