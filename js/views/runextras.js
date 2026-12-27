// Extra parts of the run summary, each behind its own switch: the pace-coloured map
// and splits strip, ghosts on a saved route, the effort check, mood, run by feel,
// a kind word after a hard day, the log line and a card from the running deck.

import { get, update } from '../store.js';
import { h, row, list, section, seg, chips, toast, icon } from '../ui.js';
import { isOn } from '../features.js';
import { rpeMismatch } from '../guards.js';
import { ghostPack } from '../insights.js';
import { hrZones, zoneSeconds, zoneOf } from '../science.js';
import { findSession, HARD_TYPES } from '../plan.js';
import { matchRoute, runsOn, metres } from '../routes.js';
import { cardFor } from '../deck.js';
import { ghostExtras } from './ideas.js';
import { fmtDate, fmtTime, fmtPace, daysBetween, mean } from '../util.js';

const setRun = (id, fn) => update(x => { const r = x.runs.find(q => q.id === id); if (r) fn(r); });

/** The parts of the run summary that sit after "How it went". */
export function runExtras(r, st, sheetApi) {
  const out = [];
  const session = r.sessionId ? findSession(st.plan, r.sessionId)?.session : null;
  const z0 = hrZones(st.profile);
  const hrHard = z0 && r.avgHR && zoneOf(r.avgHR, z0) >= 4;
  const hard = r.kind === 'race' || r.kind === 'time trial' || (session && HARD_TYPES.has(session.type)) || hrHard;
  const refresh = () => sheetApi?.refresh?.();

  // The effort check: your rating far from what heart rate says.
  if (isOn('mismatch')) {
    const m = rpeMismatch(r, st.profile);
    if (m) out.push(section(m.harder ? 'Felt harder than your heart rate says' : 'Felt easier than your heart rate says', h('div', { class: 'card' },
      h('p', { class: 'small', style: { marginTop: 0 } }, `You rated it ${r.rpe}/10; heart rate says about ${m.est}. ${m.harder ? 'Why, do you think?' : 'A good sign, or a heart-rate reading that was off.'}`),
      m.harder ? chips([['tired', 'Tired'], ['heat', 'Hot or humid'], ['hills', 'Hilly'], ['hr', 'Heart rate looked wrong'], ['ill', 'Coming down with something']], r.why ? [r.why] : [], v => { setRun(r.id, q => { q.why = v; }); toast(v === 'ill' || v === 'tired' ? 'Noted: tomorrow\u2019s readiness takes it into account' : 'Noted'); }, { multi: false }) : null)));
  }

  // Mood after the run.
  if (isOn('mood') && daysBetween(r.date, new Date().toISOString().slice(0, 10)) <= 3) out.push(section('Mood, compared with before the run', seg([['worse', 'Worse'], ['same', 'Same'], ['better', 'Better']], r.mood || null, v => setRun(r.id, q => { q.mood = v; }), 'mood after the run')));

  // Run by feel: guess the zone, then see what heart rate says.
  const z = hrZones(st.profile);
  const zs = z ? zoneSeconds(r.samples, z) : null;
  if (isOn('feel') && z && (zs || r.avgHR) && !hard) {
    const actual = zs ? zs.indexOf(Math.max(...zs)) + 1 : zoneOf(r.avgHR, z);
    if (!r.feelGuess) out.push(section('Run by feel: which zone were you in?', h('div', { class: 'card' },
      h('p', { class: 'small', style: { marginTop: 0 } }, 'Before you look at the heart-rate chart: which zone did most of this run feel like?'),
      seg([[1, 'Z1'], [2, 'Z2'], [3, 'Z3'], [4, 'Z4'], [5, 'Z5']], null, v => { setRun(r.id, q => { q.feelGuess = v; q.feelActual = actual; }); refresh(); }, 'your guess'))));
    else {
      const all = get().runs.filter(q => q.feelGuess && q.feelActual);
      const hits = all.filter(q => q.feelGuess === q.feelActual).length;
      out.push(section('Run by feel', h('div', { class: 'card small' }, `You said zone ${r.feelGuess}; heart rate says zone ${r.feelActual} for most of it. ${r.feelGuess === r.feelActual ? 'Spot on.' : Math.abs(r.feelGuess - r.feelActual) === 1 ? 'One zone out: close.' : 'Two or more zones out: worth paying attention to how easy feels.'} Overall: ${hits} of ${all.length} exactly right.`)));
    }
  }

  // A kind word after a run that went badly.
  if (isOn('kindness') && (r.rpe >= 8 && !hard || session?.partial)) out.push(h('div', { class: 'card kind-card' }, h('p', { style: { margin: 0 } },
    session?.partial ? 'Cut short? That happens to every runner. Turning up counted, and one run changes nothing about your fitness.' : 'A tough one. Bad days are part of training, not a sign it isn\u2019t working: tired legs, a short night or a warm day all do this. Be as kind to yourself as you would to a friend.')));

  // Ghosts on a saved route (hard runs only, so easy days aren't races).
  if (isOn('ghosts') && hard && r.route?.length > 5) {
    const rt = matchRoute(r, st.routes);
    if (rt) {
      // Ghosts need times along the way: runs logged by hand on this route can't race.
      const g = ghostPack(r, runsOn(st, rt).filter(x => x.samples?.some(p => p.d != null) || x.splits?.length));
      if (g) out.push(section(`Against your ghosts on ${rt.name}`, h('div', { class: 'card' },
        h('table', { class: 't ghost-t' }, h('thead', {}, h('tr', {}, h('th', {}, 'km'), h('th', { class: 'n' }, 'You'), ...g.ghosts.map(x => h('th', { class: 'n' }, x.name)))),
          h('tbody', {}, ...g.rows.map(rw => h('tr', {}, h('td', {}, rw.km), h('td', { class: 'n' }, fmtTime(rw.t)), ...rw.gaps.map(d => h('td', { class: 'n ' + (d == null ? '' : d <= 0 ? 'ahead' : 'behind') }, d == null ? '–' : (d <= 0 ? '−' : '+') + fmtTime(Math.abs(d)))))),
            h('tr', { class: 'fin' }, h('td', {}, 'End'), h('td', { class: 'n' }, fmtTime(r.duration)), ...g.finish.map(d => h('td', { class: 'n ' + (d <= 0 ? 'ahead' : 'behind') }, (d <= 0 ? '−' : '+') + fmtTime(Math.abs(d))))))),
        h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, 'Minus: ahead of that ghost at each km. Last time, your typical run and your best here.'),
        ...ghostExtras(r, rt, g, st))));
    }
  }

  // Splits strip: one block per km, shaded by pace.
  if (isOn('pacemap') && r.splits?.length >= 2) {
    const secs = r.splits.map(sp => sp.sec / (sp.km || 1)), mn = Math.min(...secs), mx = Math.max(...secs);
    out.push(h('div', { class: 'splits-strip', role: 'img', 'aria-label': 'km splits, darker is faster' }, ...r.splits.map((sp, i) => {
      const k = mx > mn ? (mx - secs[i]) / (mx - mn) : 0.5;
      return h('i', { style: { flex: String(sp.km || 1), background: `color-mix(in srgb, var(--navy) ${Math.round(25 + 75 * k)}%, var(--z1))` }, title: `km ${i + 1}: ${fmtTime(secs[i])}/km` });
    })));
  }

  // The log line, for a running log in Obsidian.
  if (isOn('logline')) {
    const line = logLine(r, st, session);
    out.push(section('Log line', h('div', { class: 'card' }, h('p', { class: 'logline' }, line),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn small secondary', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(line); toast('Copied'); } catch { toast('Couldn\u2019t copy'); } } }, icon('copy'), 'Copy')))));
  }

  // One card from the running deck, matched to the session.
  if (isOn('anki')) {
    const c = cardFor(session?.type || (r.kind === 'time trial' ? 'tt' : r.kind === 'race' ? 'race' : hrHard ? 'interval' : r.duration >= 70 * 60 ? 'long' : 'easy'), r.date.split('-').reduce((a, x) => a + +x, 0));
    const back = h('p', { class: 'small', hidden: true, style: { margin: '6px 0 0' } }, c[1]);
    out.push(section('Something to know', h('div', { class: 'card deck-card' }, h('b', {}, c[0]), back,
      h('button', { class: 'btn plain small', type: 'button', onclick: e => { back.hidden = false; e.currentTarget.remove(); } }, 'Show the answer'))));
  }
  return out;
}

/** A Kipchoge-style line: everything about the run in one sentence of facts. */
export function logLine(r, st = get(), session = null) {
  const pace = r.distance ? fmtPace(r.duration / (r.distance / 1000)) : null;
  const sleep = st.metrics.find(m => m.kind === 'sleep' && m.date === r.date)?.value;
  const ck = st.checkins.find(c => c.date === r.date);
  const parts = [
    fmtDate(r.date, { day: true, year: true }),
    session ? session.title : r.kind && r.kind !== 'run' ? r.kind : 'Run',
    r.distance ? `${(r.distance / 1000).toFixed(2)} km in ${fmtTime(r.duration)} (${pace})` : fmtTime(r.duration),
    r.avgHR ? `HR ${r.avgHR}${r.maxHR ? '/' + r.maxHR : ''}` : null,
    r.rpe ? `felt ${r.rpe}/10` : null,
    sleep ? `slept ${Math.floor(sleep)} h ${String(Math.round(sleep % 1 * 60)).padStart(2, '0')}` : null,
    ck?.legs ? `legs ${ck.legs}/5` : null,
    r.mood ? `mood ${r.mood}` : null,
    r.why ? `harder because: ${r.why}` : null,
    r.notes ? `“${r.notes}”` : null,
  ];
  return '- ' + parts.filter(Boolean).join(' · ');
}

/** The route drawn in colour by pace: each stretch shaded by its km split. */
export function paceRoute(r) {
  if (!r.route?.length || !r.splits?.length || !isOn('pacemap')) return null;
  const route = r.route, cum = [0];
  for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + metres(route[i - 1], route[i]));
  const total = cum[cum.length - 1] || 1, scale = (r.distance || total) / total;
  const secs = r.splits.map(sp => sp.sec / (sp.km || 1)), mn = Math.min(...secs), mx = Math.max(...secs);
  const lats = route.map(p => p[0]), lons = route.map(p => p[1]);
  const la0 = Math.min(...lats), la1 = Math.max(...lats), lo0 = Math.min(...lons), lo1 = Math.max(...lons);
  const k = Math.cos((la0 + la1) / 2 * Math.PI / 180);
  const S = 300 / Math.max((lo1 - lo0) * k || 1e-4, (la1 - la0) || 1e-4);
  const X = p => (10 + (p[1] - lo0) * k * S).toFixed(1), Y = p => (10 + (la1 - p[0]) * S).toFixed(1);
  const W = ((lo1 - lo0) * k * S + 20).toFixed(0), H = ((la1 - la0) * S + 20).toFixed(0);
  let segs = '';
  for (let i = 1; i < route.length; i++) {
    const km = Math.min(secs.length - 1, Math.floor(cum[i] * scale / 1000));
    const f = mx > mn ? (mx - secs[km]) / (mx - mn) : 0.5;
    const col = f > 0.66 ? 'var(--accent)' : f > 0.33 ? 'var(--z4)' : 'var(--z2)';
    segs += `<path d="M${X(route[i - 1])},${Y(route[i - 1])}L${X(route[i])},${Y(route[i])}" stroke="${col}" stroke-width="4" stroke-linecap="round" fill="none"/>`;
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'route coloured by pace: orange fastest, pale slowest');
  svg.style.maxHeight = '260px';
  svg.innerHTML = segs;
  return h('div', { class: 'card', style: { padding: '8px', marginTop: '12px' } }, svg,
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--accent)' } }), 'fastest km'), h('span', {}, h('i', { style: { background: 'var(--z4)' } }), 'middle'), h('span', {}, h('i', { style: { background: 'var(--z2)' } }), 'slowest')));
}

/** The process cue for the route this session will likely be on, if one is set. */
export function cueFor(st) {
  if (!isOn('cues')) return null;
  const withCue = (st.routes || []).filter(rt => rt.cue);
  if (!withCue.length) return null;
  const counts = withCue.map(rt => ({ rt, n: runsOn(st, rt).length })).sort((a, b) => b.n - a.n);
  return counts[0].rt;
}

export { mean };
