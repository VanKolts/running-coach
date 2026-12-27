import { get, update, reset } from '../store.js';
import { h, row, section, list, seg, inputRow, toast, confirmSheet, emptyState, tile, sheet, icon } from '../ui.js';
import { shoesSection } from './progress.js';
import { hrZones, vdotFromRace, paces, estimateMaxHR } from '../science.js';
import { listModels, pickModel } from '../ai.js';
import { downloadBackup, importSheet, exportForAI, routeSheet, routeSvg } from './common.js';
import { runsOn } from '../routes.js';
import { applyTheme } from '../theme.js';
import { wheel, wheelGroup } from '../motion.js';
import { native, call, syncWatch } from '../native.js';
import { refreshProfile } from '../fromhealth.js';
import { reminderSettingsSheet, reminderLabel } from './reminders.js';
import { syncHealth } from './common.js';
import { startOnboarding } from './onboarding.js';
import { ymd, fmtDate, fmtTime, fmtPace, parseTime, daysBetween } from '../util.js';
import { GOALS } from '../plan.js';
import { fitnessEstimate, addEffort, effortLabel, effortDate } from '../fitness.js';
import { FEATURES, isOn, setOn } from '../features.js';
import { energySheet } from './safety.js';
import { ankiText } from '../deck.js';
import { fuelSheet, errorSheet, aiPreviewSheet, TONES, errors } from './extras.js';
import { coachNoteSettings, bubbleSheet, clearPhotos } from './ideas.js';
import { buildContext } from '../ai.js';
import { native as nat, shareFile } from '../native.js';

let models = null;

const DAYS3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LEVELS = [['new', 'New to running'], ['returning', 'Coming back'], ['regular', 'Running regularly']];
const num = v => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : null; };
const where = native ? 'iPhone' : 'device';
// Run days in week order, Monday first.
const weekOrder = ds => [...ds].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

// In the app, age, weight and heart rates follow Apple Health. Typing a value makes it
// yours (Health stops updating it); clearing the box hands it back to Health.
const fromHealth = (st, k) => native && st.sync?.health && !st.profile.manual?.[k];
const setHk = (k, extra) => e => { const v = num(e.target.value); update(x => { x.profile[k] = v; x.profile.manual = { ...(x.profile.manual || {}), [k]: v != null }; extra?.(x); if (v == null) refreshProfile(x, x.health || {}); }); };
const hint = (st, k, web) => fromHealth(st, k) ? 'From Apple Health, kept up to date' : native && st.profile.manual?.[k] ? 'Set by you. Clear it to use Apple Health again.' : web;
// A spinning wheel for a profile number (age, weight, heart rates). Saving waits until the
// wheel stops. In the app, a value set here is yours; "Use Apple Health" hands it back.
function profWheel(st, k, { min, max, step = 1, unit, label, fallback, extra, after }) {
  const p = st.profile;
  const save = v => { update(x => { x.profile[k] = v; x.profile.manual = { ...(x.profile.manual || {}), [k]: v != null }; extra?.(x); if (v == null) refreshProfile(x, x.health || {}); }); after?.(); };
  const values = []; for (let x = min; x <= max + 1e-9; x += step) values.push(+x.toFixed(1));
  const w = wheel({ values, value: p[k] ?? fallback, label, visible: 3, format: v => step < 1 ? v.toFixed(1) : String(v), onsettle: v => { if (v !== get().profile[k]) save(v); } });
  const back = native && st.sync?.health && p.manual?.[k] ? h('button', { class: 'btn plain small', type: 'button', onclick: () => save(null) }, 'Use Apple Health') : null;
  return h('div', { class: 'prof-wheel' }, wheelGroup([w, unit ? h('span', { class: 'wsep unit' }, unit) : null], label), back);
}
const setP = (k, parse = v => v) => e => { const v = parse(e.target.value); update(x => { x.profile = x.profile || {}; x.profile[k] = v; }); };

function backupDue(st) {
  if (!st.runs.length) return false;
  const last = st.profile?.lastBackup;
  return !last || daysBetween(last, ymd()) > (native ? 30 : 14);
}

export function render(root) {
  const st = get();
  const p = st.profile || {};
  root.append(h('div', { class: 'nav' }, h('div', {}, h('a', { class: 'btn plain back-link', href: '#today', onclick: e => { if (history.length > 1) { e.preventDefault(); history.back(); } } }, '‹ Back'), h('h1', {}, 'You'))));
  if (!st.profile) {
    root.append(emptyState({ title: 'Nothing to set yet', text: 'Settings fill in once you have answered the plan questions.', actions: [['Set up your profile', () => startOnboarding()], ['Load a backup', () => importSheet()]] }));
    root.append(appearance(), section('About', h('p', { class: 'foot' }, 'Not medical advice. Stop and see a doctor for chest pain, fainting or pain that changes how you run.')));
    return;
  }

  // 1. A backup, only while one is due.
  if (backupDue(st)) root.append(h('div', { class: 'card ask-card you-backup' },
    h('div', { class: 'ask-top' }, tile('import', 'orange'), h('div', {}, h('b', {}, 'Back up your data'),
      h('p', {}, `${p.lastBackup ? `Last saved ${fmtDate(p.lastBackup, { year: true })}.` : 'Never saved.'} Everything lives only on this ${where}: a backup keeps it if the ${where} is lost.`))),
    h('button', { class: 'btn block', type: 'button', onclick: downloadBackup }, 'Save a backup')));

  // 2. Who you are: the goal, then the facts the plan is built on.
  const g = st.goal, G = g && GOALS[g.type];
  const left = g?.date && g.date >= ymd() ? daysBetween(ymd(), g.date) : null;
  const facts = [LEVELS.find(l => l[0] === p.level)?.[1], st.plan ? `${st.plan.input.runDays.length} runs a week` : null, st.plan?.input.strength ? `Strength ${st.plan.input.strengthDays?.length === 1 ? 'once' : st.plan.input.strengthDays?.length === 2 ? 'twice' : (st.plan.input.strengthDays?.length || 0) + ' times'}` : null].filter(Boolean);
  root.append(h('button', { class: 'card you-goal', type: 'button', onclick: aboutSheet, 'aria-label': `${G?.label || 'Your goal'}. Edit about you.` },
    h('div', { class: 'yg-top' }, h('span', { class: 'yg-badge', 'aria-hidden': 'true' }, icon('run')),
      h('span', { class: 'yg-text' }, h('b', {}, G?.label || 'No goal yet'), h('span', {}, g?.date ? `${fmtDate(g.date, { day: true })}${left != null ? ` · ${left} day${left === 1 ? '' : 's'} to go` : ''}` : st.plan ? `Plan of ${st.plan.weeks.length} weeks` : 'Make a plan to set one')),
      icon('chev', 'chev')),
    facts.length ? h('div', { class: 'yg-facts' }, ...facts.map(f => h('span', {}, f))) : null));

  // 3. Everything else: one row each, its value on the right, its form in a sheet.
  const z = hrZones(p);
  const q = p.vdot ? paces(p.vdot) : null;
  const shoes = st.shoes.filter(x => !x.retired);
  const inp = st.plan?.input;
  root.append(section('Training', list(
    row({ left: tile('heart', 'red'), title: 'Heart rate', meta: p.restHR || p.maxHR ? [p.restHR ? `Resting ${p.restHR}` : null, p.maxHR ? `max ${p.maxHR}` : null].filter(Boolean).join(' · ') : 'Add resting and maximum', val: z ? `Z2 ${z[1].lo}–${z[1].hi}` : 'Not set', onclick: hrSheet }),
    row({ left: tile('gauge', 'blue'), title: 'Paces', meta: p.vdot ? `Fitness ${p.vdot.toFixed(1)}, from all your runs` : 'From your runs once there are a few', val: q ? `Easy ${fmtPace(q.E[1], false)}–${fmtPace(q.E[0], false)}` : 'Not set', onclick: pacesSheet }),
    row({ left: tile('plan', 'navy'), title: 'Plan', meta: inp ? `Long run on ${DAYS_FULL[inp.longDay ?? 0]}` : 'Goal, date, days and strength', val: inp ? weekOrder(inp.runDays).map(d => DAYS3[d]).join(' ') : 'None', onclick: planSheet }),
    row({ left: tile('bolt', 'indigo'), title: 'Strength', meta: p.softGround === false ? 'Hops left out' : 'Hops on grass or carpet', val: p.equipment === 'none' ? 'No equipment' : 'Dumbbells', onclick: strengthSheet }))));

  root.append(section('Running kit', list(
    row({ left: tile('shoe', 'teal'), title: 'Shoes', meta: shoes.length ? shoes.map(x => x.name).join(', ') : 'Track the kilometres on each pair', val: shoes.length ? `${shoes.length} pair${shoes.length === 1 ? '' : 's'}` : '', onclick: () => sheet('Shoes', () => { const el = h('div'); shoesSection(el, get()); return el; }) }),
    row({ left: tile('map', 'green'), title: 'Routes', meta: st.routes?.length ? st.routes.map(x => x.name).join(', ') : 'Save one from a run\u2019s summary', val: st.routes?.length ? `${st.routes.length} saved` : '', onclick: routesSheet }),
    isOn('fuel', st) ? row({ left: tile('cloud', 'teal'), title: 'Fuel and kit', meta: 'Long-run fuel plan, sweat rate, gut log', onclick: fuelSheet }) : null)));

  // iPhone app: Apple Health and the Watch.
  if (native) {
    const sy = st.sync || {};
    root.append(section('Apple Health and Watch', list(
      row({ left: tile('heart', 'red'), title: 'Read Apple Health now', meta: 'Runs, heart rate and sleep', val: sy.health ? `${fmtDate(sy.health.slice(0, 10))} ${new Date(sy.health).toTimeString().slice(0, 5)}` : 'Not yet', onclick: () => syncHealth() }),
      h('div', { class: 'row' }, tile('run', 'green'), h('div', { class: 'main' }, h('div', { class: 'title' }, 'Send runs to the Watch'), h('div', { class: 'meta' }, 'The next 7 days in the Workout app, with pace and heart-rate alerts')),
        h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Send coming runs to the Watch', checked: sy.watch !== false, onchange: e => {
          const on = e.target.checked;
          update(x => { x.sync = { ...(x.sync || {}), watch: on }; });
          if (on) { syncWatch(get()); toast('Coming runs sent to the Watch'); } else call('watch.clear').then(() => toast('Removed from the Watch'), () => {});
        } })),
      h('div', { class: 'row' }, tile('dumbbell', 'orange'), h('div', { class: 'main' }, h('div', { class: 'title' }, 'Save strength to Apple Health'), h('div', { class: 'meta' }, 'Sessions done with the strength player show in the Fitness app')),
        h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Save strength sessions to Apple Health', checked: st.prefs?.healthWrite !== false, onchange: e => {
          const on = e.target.checked;
          update(x => { x.prefs = { ...(x.prefs || {}), healthWrite: on }; });
          toast(on ? 'Strength sessions will be saved to Apple Health' : 'Strength sessions stay in Run Coach only');
        } })),
      h('div', { class: 'row' }, tile('gauge', 'green'), h('div', { class: 'main' }, h('div', { class: 'title' }, 'Send effort to Fitness'), h('div', { class: 'meta' }, 'How hard each run felt goes in its Effort box in the Fitness app')),
        h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Send run effort to the Fitness app', checked: st.prefs?.healthEffort !== false, onchange: e => {
          const on = e.target.checked;
          update(x => { x.prefs = { ...(x.prefs || {}), healthEffort: on }; });
          toast(on ? 'Run efforts will show in Fitness' : 'Run efforts stay in Run Coach only');
        } })),
      row({ left: tile('progress', 'blue'), title: 'Workout data check', meta: 'Lab: what Health holds for your last runs, by app', onclick: () => dataCheckSheet() }),
      row({ left: tile('bell', 'orange'), title: 'Run reminders', meta: 'A notification at the time you plan to run', val: reminderLabel(st), onclick: () => reminderSettingsSheet() }),
      row({ left: tile('bell', 'red'), title: 'Notifications', meta: 'Reminders, and a summary after each run', onclick: async () => { const ok = await call('notify.authorize').catch(() => false); update(x => { x.ui = { ...(x.ui || {}), notifyAsked: true }; }); toast(ok ? 'Notifications are on' : 'Turn them on in the iPhone Settings app → Notifications → Run Coach'); } })),
      h('div', { class: 'foot' }, 'Runs you start from the Watch are recorded by the Workout app, so they are in Fitness already, and strength days have a Start button there too. Run Coach only writes strength sessions and run efforts; change access in the Settings app → Health → Data Access & Devices.')));
  }

  const toneName = (TONES.find(t => t[0] === (st.prefs?.tone || 'calm')) || TONES[0])[1];
  root.append(section('Coach', list(
    row({ left: tile('coach', 'indigo'), title: 'AI coach', meta: st.ai.key ? `Google Gemini${st.ai.model ? ' · ' + st.ai.model.replace(/^models\//, '') : ''}` : 'Free, about 2 minutes', val: st.ai.key ? 'Connected' : 'Not connected', cls: st.ai.key ? 'val-good' : 'val-warn', onclick: coachSheet }),
    isOn('tone', st) ? row({ left: tile('coach', 'indigo'), title: 'Coach tone', val: toneName, onclick: toneSheet }) : null,
    isOn('coachnote', st) ? row({ left: tile('doc', 'indigo'), title: 'Coach note after runs', val: st.prefs?.noteBy === 'ai' && st.ai.key ? 'AI coach' : 'On the phone', onclick: () => coachNoteSettings() }) : null,
    // What to wear: the only outside request besides the AI coach.
    h('div', { class: 'row' }, tile('cloud', 'blue'), h('div', { class: 'main' }, h('div', { class: 'title' }, 'Weather'), h('div', { class: 'meta' }, 'What to wear on Today. Asks Open-Meteo for central London only: no location or account is sent.')),
      h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Weather on Today', checked: st.prefs?.weather !== false, onchange: e => { const on = e.target.checked; update(x => { x.prefs = { ...(x.prefs || {}), weather: on }; }); if (!on) { localStorage.removeItem('rc-wx'); localStorage.removeItem('rc-aq'); } } })))));

  // Safety: what the app does about the dark, where you live, and the monthly questions.
  const pref = (k, label, meta, ic, tone) => h('div', { class: 'row' }, tile(ic, tone), h('div', { class: 'main' }, h('div', { class: 'title' }, label), h('div', { class: 'meta' }, meta)),
    h('input', { type: 'checkbox', role: 'switch', 'aria-label': label, checked: st.prefs?.[k] !== false, onchange: e => { const on = e.target.checked; update(x => { x.prefs = { ...(x.prefs || {}), [k]: on }; }); } }));
  root.append(section('Safety', list(
    pref('darkTips', 'Reminder when it\u2019s dark', 'On Today: take care and take your phone', 'moon', 'indigo'),
    isOn('routefor', st) && st.routes?.length ? pref('darkRoutes', 'Routes for the dark', 'After sunset, suggest routes you have already run in the dark', 'map', 'teal') : null,
    isOn('bubble', st) ? row({ left: tile('pin', 'red'), title: 'Home bubble', meta: 'Cut where you live out of shared routes', val: st.prefs?.bubble?.r && st.prefs.bubble.lat ? `${st.prefs.bubble.r} m` : 'Off', onclick: bubbleSheet }) : null,
    isOn('energy', st) ? row({ left: tile('heart', 'pink'), title: 'Monthly check-up', meta: 'Five private questions, on the 1st of each month', val: (st.energy || []).length ? `Last ${fmtDate(st.energy[st.energy.length - 1].date)}` : '', onclick: energySheet }) : null)));

  root.append(section('App', list(
    row({ left: tile('star', 'orange'), title: 'New features', meta: 'Switch off any you don\u2019t want', val: `${FEATURES.filter(f => isOn(f[0], st)).length} of ${FEATURES.length} on`, onclick: featuresSheet }))),
    appearance());

  // Your data, with deleting everything last.
  root.append(section('Your data', list(
    row({ left: tile('import', 'gray'), title: native ? 'Save a backup' : 'Export backup', meta: p.lastBackup ? `Last saved ${fmtDate(p.lastBackup, { year: true })}` : 'Never saved', onclick: downloadBackup }),
    row({ left: tile('import', 'gray'), title: native ? 'Load a backup or add files' : 'Import runs or a backup', onclick: importSheet }),
    isOn('crash', st) && errors().length ? row({ left: tile('x', 'gray'), title: 'Error log', meta: `${errors().length} caught, kept on this ${where}. Nothing is sent anywhere.`, onclick: errorSheet }) : null,
    row({ left: tile('x', 'red'), title: native ? 'Delete everything in this app' : 'Delete everything on this device', cls: 'danger-row', onclick: deleteSheet })),
    h('div', { class: 'foot' }, `${st.runs.length} runs and ${st.metrics.length} health readings, stored only on this ${where}. Not medical advice: stop and see a doctor for chest pain, fainting or pain that changes how you run.`)));
}

// Appearance stays one tap: kept on this device only, outside the data and backups.
function appearance() {
  const theme = localStorage.getItem('rc-theme') || 'system';
  return section('Appearance', seg([['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], theme, v => {
    if (v === 'system') localStorage.removeItem('rc-theme'); else localStorage.setItem('rc-theme', v);
    applyTheme();
  }, 'appearance'));
}

function aboutSheet() {
  sheet('About you', s => {
    const st = get(), p = st.profile;
    return h('div', {},
      h('p', { class: 'small muted' }, 'The plan and the coach use these.'),
      list(
        inputRow('Age', profWheel(st, 'age', { min: 10, max: 90, label: 'age', unit: 'years', fallback: 17 }), native ? hint(st, 'age') : 'For heart-rate estimates'),
        inputRow('Weight', profWheel(st, 'weight', { min: 30, max: 150, step: 0.5, label: 'weight', unit: 'kg', fallback: 60 }), native ? hint(st, 'weight') : 'For strength starting weights'),
        inputRow('Level', h('select', { onchange: setP('level') }, ...LEVELS.map(([v, t]) => h('option', { value: v, selected: p.level === v }, t))))),
      section('About me (the coach reads this)', h('div', { class: 'list' }, h('div', { class: 'row stack' }, h('textarea', { rows: 4, 'aria-label': 'About me', placeholder: 'e.g. walk 9 km a day, run alone, cold air makes my chest tight, adjustable dumbbells, no injuries', onchange: setP('notes') }, p.notes || '')))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn secondary block', type: 'button', onclick: () => { s.close(); startOnboarding({ planOnly: true }); } }, st.plan ? 'Change goal or make a new plan' : 'Make a plan')));
  });
}

function hrSheet() {
  sheet('Heart rate', s => {
    const st = get(), p = st.profile, z = hrZones(p);
    const redo = fn => e => { fn(e); s.refresh(); };
    return h('div', {},
      h('p', { class: 'small muted' }, p.zonesMode === 'apple' ? 'The same zones as the Fitness app, read from Apple Health.' : p.zonesMode === 'manual' ? 'Zones set by hand.' : 'Zones from heart-rate reserve: your resting and maximum heart rate.'),
      list(
        inputRow('Resting', profWheel(st, 'restHR', { min: 30, max: 110, label: 'resting heart rate', unit: 'bpm', fallback: 60, after: () => s.refresh() }), hint(st, 'restHR', 'Health → Heart → Resting Heart Rate')),
        inputRow('Maximum', profWheel(st, 'maxHR', { min: 140, max: 230, label: 'maximum heart rate', unit: 'bpm', fallback: 200, extra: x => { x.profile.maxEstimated = false; }, after: () => s.refresh() }), p.maxEstimated ? `Estimated from age (${estimateMaxHR(p.age || 30)}). Replace with your real peak.` : fromHealth(st, 'maxHR') ? 'Highest in a run this year, from Apple Health' : hint(st, 'maxHR', 'Highest seen in a hard effort'))),
      section('Zones from', seg([...(p.appleZones ? [['apple', 'Apple Fitness']] : []), ['hrr', p.appleZones ? 'Resting and max' : 'Heart-rate reserve'], ['manual', 'By hand']], p.zonesMode || 'hrr', v => { update(x => { x.profile.zonesMode = v; if (v === 'manual' && !x.profile.manualZones && z) x.profile.manualZones = z.slice(1).map(q => q.lo); }); s.refresh(); }, 'zone method')),
      p.zonesMode === 'manual' ? list(h('div', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Zone 2–5 start at'), h('div', { class: 'meta' }, 'Four numbers, low to high')),
        ...[0, 1, 2, 3].map(i => h('input', { type: 'number', 'aria-label': `Zone ${i + 2} starts at`, style: { width: '62px' }, value: p.manualZones?.[i] || '', onchange: e => { update(x => { const m = [...(x.profile.manualZones || [0, 0, 0, 0])]; m[i] = +e.target.value; x.profile.manualZones = m; }); s.refresh(); } })))) : null,
      z ? section('Your zones', list(...z.map((x, i) => row({ title: `Zone ${i + 1}${i === 1 ? ' (easy)' : ''}`, val: i === 0 && x.lo === 0 ? `under ${x.hi + 1}` : `${x.lo}–${x.hi}` })))) : h('p', { class: 'muted' }, 'Add resting and maximum heart rate to get zones.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn secondary block', type: 'button', onclick: () => { s.close(); location.hash = '#progress/health'; } }, 'Check zones against my runs')));
  });
}

function pacesSheet() {
  let pd = '5000', pt = '';
  sheet('Paces', s => {
    const st = get(), p = st.profile, q = p.vdot ? paces(p.vdot) : null;
    const est = fitnessEstimate(st);
    const sp = p.vdotSpread && est ? ` ± ${p.vdotSpread.toFixed(1)}` : '';
    return h('div', {},
      h('p', { class: 'small muted' }, est ? `From ${est.summary}, newest counting most.${est.rough ? ' Heart rate alone gives a rough figure: one all-out 5K sharpens it a lot.' : ''}`
        : p.vdotFrom ? `From ${p.vdotFrom}.` : p.vdot ? 'From your runs.' : 'Not set yet: run a few runs with heart rate, or enter a recent all-out time.'),
      q ? list(
        row({ title: 'Fitness (VDOT)', val: p.vdot.toFixed(1) + sp }),
        row({ title: 'Easy', meta: 'per km', val: `${fmtPace(q.E[1], false)}–${fmtPace(q.E[0], false)}` }),
        row({ title: 'Threshold', meta: 'per km', val: fmtPace(q.T, false) }),
        row({ title: 'Interval', meta: 'per km', val: fmtPace(q.I, false) })) : null,
      est ? section('What it comes from', list(
        ...est.efforts.slice(0, 6).map(e => row({ title: effortLabel(e), meta: `${effortDate(e)}${e.kind === 'hard run' ? ' · counts less: not quite all-out' : ''}`, val: e.v.toFixed(1) })),
        est.hr ? row({ title: `Heart rate on ${est.hr.n} steady runs`, meta: est.calibrated ? 'Pace against heart rate, matched to your all-out efforts' : 'Pace against heart rate. Counts less until a race or time trial matches it to you', val: est.hr.v.toFixed(1) }) : null),
        h('p', { class: 'foot' }, 'Every race, time trial and hard run of the last 6 months counts, plus how your heart rate responds to pace on steady runs. Newer runs count more, so the figure follows your fitness as it changes.')) : null,
      section('Add a race or time trial', list(h('div', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Distance and time')),
        h('select', { 'aria-label': 'Distance', onchange: e => { pd = e.target.value; } }, ...[['1609', 'Mile'], ['3000', '3K'], ['5000', '5K'], ['10000', '10K'], ['21097.5', 'Half'], ['42195', 'Marathon']].map(([v, t]) => h('option', { value: v, selected: v === pd }, t))),
        h('input', { type: 'text', inputmode: 'numeric', placeholder: '24:50', 'aria-label': 'Time', style: { width: '84px' }, value: pt, oninput: e => { pt = e.target.value; } }))),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => {
          const t = parseTime(pt);
          if (!t) { toast('Enter a time like 24:50'); return; }
          const old = get().profile.vdot;
          update(x => { addEffort(x, { date: ymd(), distance: +pd, sec: t }); });
          const v = get().profile.vdot;
          pt = ''; s.refresh(); toast(old ? `Added. Fitness ${old.toFixed(1)} → ${v.toFixed(1)}` : `Added. Fitness ${v.toFixed(1)}`);
        } }, 'Add it')),
        h('p', { class: 'foot' }, 'For a race or time trial that isn\u2019t in your runs. Ones logged from your Watch count already.')));
  });
}

function planSheet() {
  sheet('Plan', s => {
    const st = get(), inp = st.plan?.input;
    return h('div', {},
      inp ? list(
        row({ title: 'Runs on', val: weekOrder(inp.runDays).map(d => DAYS3[d]).join(', ') }),
        row({ title: 'Long run', val: DAYS_FULL[inp.longDay ?? 0] }),
        inp.strength ? row({ title: 'Strength', val: weekOrder(inp.strengthDays || []).map(d => DAYS3[d]).join(', ') || 'None' }) : null) : h('p', { class: 'muted' }, 'No plan yet.'),
      h('p', { class: 'small muted' }, 'A new plan keeps your runs and history. To move one run, open it on Plan.'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn block', type: 'button', onclick: () => { s.close(); startOnboarding({ planOnly: true }); } }, st.plan ? 'Make a new plan' : 'Make a plan')));
  });
}

function strengthSheet() {
  sheet('Strength', s => {
    const p = get().profile;
    return h('div', {},
      list(
        inputRow('Equipment', h('select', { onchange: e => { setP('equipment')(e); s.refresh(); } }, h('option', { value: 'none', selected: p.equipment === 'none' }, 'None'), h('option', { value: 'dumbbells', selected: p.equipment !== 'none' }, 'Dumbbells'))),
        p.equipment !== 'none' ? inputRow('Dumbbell step', h('input', { type: 'number', step: '0.5', value: p.dumbbellStep || 2, onchange: setP('dumbbellStep', num) }), 'kg between weights') : null,
        inputRow('Soft ground for hops', h('input', { type: 'checkbox', role: 'switch', checked: p.softGround !== false, onchange: e => update(x => { x.profile.softGround = e.target.checked; }) }), 'Grass or carpet. Hops are left out otherwise.')),
      h('p', { class: 'small muted' }, 'Starting weights and which exercises you get come from these.'));
  });
}

function coachSheet() {
  sheet('AI coach', s => {
    const st = get();
    const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', value: st.ai.key, placeholder: 'Paste your Gemini API key', 'aria-label': 'Gemini API key', style: { textAlign: 'left', width: '100%' } });
    const status = h('p', { class: 'small muted' }, st.ai.key ? `Connected${st.ai.model ? `, model ${st.ai.model.replace(/^models\//, '')}` : ''}. The key stays on this ${where}, is sent only to Google and is left out of backups.` : `A free key from aistudio.google.com/apikey. It stays on this ${where}, is sent only to Google and is left out of backups.`);
    const connect = async () => {
      const k = key.value.trim();
      if (!k) { update(x => { x.ai = { key: '', model: '' }; }); models = null; s.refresh(); return; }
      status.textContent = 'Checking the key…';
      try {
        models = await listModels(k);
        const m = st.ai.model && models.some(x => x.id === st.ai.model) ? st.ai.model : pickModel(models);
        update(x => { x.ai = { key: k, model: m }; });
        toast('Coach connected'); s.refresh();
      } catch (e) { status.textContent = e.message; }
    };
    return h('div', {},
      status,
      h('div', { class: 'list' }, h('div', { class: 'row stack' }, key),
        models?.length && st.ai.key ? inputRow('Model', h('select', { onchange: e => update(x => { x.ai.model = e.target.value; }) }, ...models.map(m => h('option', { value: m.id, selected: m.id === st.ai.model }, m.label + (/flash/i.test(m.id) ? '' : ' (may not be free)'))))) : null),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onclick: connect }, st.ai.key ? 'Save and reload models' : 'Connect'),
        st.ai.key ? h('button', { class: 'btn secondary', type: 'button', onclick: () => { update(x => { x.ai = { key: '', model: '' }; }); models = null; s.refresh(); toast('Key removed'); } }, 'Remove key') : null));
  });
}

function toneSheet() {
  sheet('Coach tone', s => {
    const cur = get().prefs?.tone || 'calm';
    return h('div', {}, h('p', { class: 'small muted' }, 'How the coach and Today\u2019s readiness line talk to you.'),
      list(...TONES.map(([v, label]) => row({ title: label, right: v === cur ? icon('check') : null, onclick: () => { update(x => { x.prefs = { ...(x.prefs || {}), tone: v }; }); s.refresh(); } }))));
  });
}

function deleteSheet() {
  sheet('Delete everything?', s => h('div', {},
    h('p', {}, native ? 'This removes your plan, runs, chat and AI key from Run Coach. Nothing in Apple Health is touched, and runs come back with the next sync.' : 'This removes your plan, runs, health readings, chat and AI key from this browser.'),
    h('p', { class: 'small muted' }, 'It can\u2019t be undone. A backup lets you load it all back later.'),
    h('div', { class: 'btn-row stack' },
      h('button', { class: 'btn block', type: 'button', onclick: () => { downloadBackup(); } }, 'Save a backup first'),
      h('button', { class: 'btn danger block', type: 'button', onclick: () => { s.close(); reset(); clearPhotos(); location.hash = '#today'; toast('All data deleted'); } }, 'Delete everything'))));
}

function routesSheet() {
  sheet('Routes', () => {
    const st = get();
    if (!st.routes?.length) return h('p', { class: 'muted' }, 'No routes yet. Open a run with a map, then \u201cSave this route\u201d. Later runs on it are recognised.');
    return list(...st.routes.map(rt => row({ left: h('div', { class: 'route-thumb' }, routeSvg(rt.pts, { thumb: true })), title: rt.name,
      meta: `${(rt.m / 1000).toFixed(1)} km · ${runsOn(st, rt).length} runs`, onclick: () => routeSheet(rt.id) })));
  });
}

// Every new feature with its own switch, grouped by area.
function featuresSheet() {
  sheet('New features', () => {
    const st = get();
    const areas = [...new Set(FEATURES.map(f => f[1]))];
    return h('div', {},
      h('p', { class: 'small muted' }, 'Everything here is new. Try them for a while, then switch off the ones you don\u2019t want. Turning one off hides it; nothing is deleted.'),
      ...areas.map(a => section(a, h('div', { class: 'list' }, ...FEATURES.filter(f => f[1] === a).map(([id, , name, desc]) => h('div', { class: 'row' },
        h('div', { class: 'main' }, h('div', { class: 'title' }, name), h('div', { class: 'meta' }, desc)),
        h('input', { type: 'checkbox', role: 'switch', 'aria-label': name, checked: isOn(id, st), onchange: e => setOn(id, e.target.checked) })))))));
  }, { tall: true });
}

// Lab: for the last few runs, which app recorded each and which kinds of data Apple Health
// holds for it. Compares a Run Coach test run (Watch → Test run) with Workout-app runs.
function dataCheckSheet() {
  sheet('Workout data check', s => {
    const box = h('div', {}, h('p', { class: 'muted' }, 'Reading Apple Health…'));
    call('health.inspect').then(r => {
      const runs = r?.runs || [];
      if (!runs.length) { box.replaceChildren(h('p', { class: 'muted' }, 'No runs in Apple Health yet.')); return; }
      const yes = n => n > 0 ? `✓ ${n}` : '✗';
      box.replaceChildren(
        h('p', { class: 'small muted' }, 'For each run: linked = saved with the workout, during = recorded while it ran (any app). ✗ = none.'),
        ...runs.map(w => section(`${w.test ? 'Test run · ' : ''}${w.source} · ${fmtDate(ymd(new Date(w.start)))} ${new Date(w.start).toTimeString().slice(0, 5)}`, list(
          row({ title: 'Distance and time', val: `${w.distance ? (w.distance / 1000).toFixed(2) + ' km · ' : ''}${fmtTime(w.duration)}` }),
          ...w.types.map(t => row({ title: t.name, val: `linked ${yes(t.linked)} · during ${yes(t.during)}` })),
          row({ title: 'GPS route', val: w.routes ? '✓' : '✗' }),
          row({ title: 'Splits (segments)', val: yes(w.segments) }),
          row({ title: 'Markers · laps', val: `${yes(w.markers)} · ${yes(w.laps)}` }),
          row({ title: 'Activities', val: String(w.activities) }),
          row({ title: 'Extras saved', meta: w.metadata.length ? w.metadata.join(', ') : 'none' })))));
    }, e => box.replaceChildren(h('p', { class: 'muted' }, 'Couldn\u2019t read Apple Health: ' + (e?.message || e))));
    return box;
  }, { tall: true });
}
