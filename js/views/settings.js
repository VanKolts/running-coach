import { get, update, reset } from '../store.js';
import { h, row, section, list, seg, inputRow, toast, confirmSheet, emptyState, tile, sheet } from '../ui.js';
import { shoesSection } from './progress.js';
import { hrZones, vdotFromRace, paces, estimateMaxHR } from '../science.js';
import { listModels, pickModel } from '../ai.js';
import { downloadBackup, importSheet, exportForAI, routeSheet, routeSvg } from './common.js';
import { runsOn } from '../routes.js';
import { applyTheme } from '../theme.js';
import { native, call, syncWatch } from '../native.js';
import { refreshProfile } from '../fromhealth.js';
import { syncHealth } from './common.js';
import { startOnboarding } from './onboarding.js';
import { ymd, fmtDate, fmtTime, fmtPace, parseTime } from '../util.js';
import { FEATURES, isOn, setOn } from '../features.js';
import { energySheet } from './safety.js';
import { ankiText } from '../deck.js';
import { fuelSheet, errorSheet, aiPreviewSheet, TONES, errors } from './extras.js';
import { buildContext } from '../ai.js';
import { native as nat, shareFile } from '../native.js';

let models = null;

export function render(root) {
  const st = get();
  const p = st.profile || {};
  root.append(h('div', { class: 'nav' }, h('div', {}, h('a', { class: 'btn plain', href: '#today', style: { padding: 0, minHeight: 'auto' } }, '‹ Today'), h('h1', {}, 'You'))));
  if (!st.profile) {
    root.append(emptyState({ title: 'Nothing to set yet', text: 'Settings fill in once you have answered the plan questions.', actions: [['Set up your profile', () => startOnboarding()], ['Load a backup', () => importSheet()]] }));
  }
  // The things people come here for, first.
  if (st.profile) {
    const shoes = st.shoes.filter(x => !x.retired);
    root.append(section('', list(
      row({ left: tile('book', 'indigo'), title: 'Handbook', meta: 'How training works, in short reads', onclick: () => { location.hash = '#learn'; } }),
      row({ left: tile('map', 'green'), title: 'Routes', meta: st.routes?.length ? st.routes.map(x => x.name).join(', ') : 'Save one from a run\u2019s summary', onclick: () => routesSheet() }),
      row({ left: tile('shoe', 'teal'), title: 'Shoes', meta: shoes.length ? shoes.map(x => x.name).join(', ') : 'Track the kilometres on each pair', onclick: () => sheet('Shoes', () => { const el = h('div'); shoesSection(el, get()); return el; }) }),
      row({ left: tile('star', 'orange'), title: 'New features', meta: `${FEATURES.filter(f => isOn(f[0], st)).length} of ${FEATURES.length} on · try them, switch off any you don\u2019t want`, onclick: featuresSheet }),
      isOn('energy', st) ? row({ left: tile('heart', 'pink'), title: 'Energy check', meta: (st.energy || []).length ? `Last done ${fmtDate(st.energy[st.energy.length - 1].date, { year: true })}` : 'Five private questions, once a month', onclick: energySheet }) : null,
      isOn('anki', st) ? row({ left: tile('book', 'teal'), title: 'Running Anki deck', meta: '40 cards on training science, as a file Anki imports', onclick: () => { const t = ankiText(), name = 'run-coach-deck.txt'; if (nat) { shareFile(name, 'text/plain', t).catch(() => {}); return; } const a = h('a', { href: URL.createObjectURL(new Blob([t], { type: 'text/plain' })), download: name }); document.body.append(a); a.click(); a.remove(); } }) : null,
      isOn('fuel', st) ? row({ left: tile('cloud', 'teal'), title: 'Fuel and kit', meta: 'Long-run fuel plan, sweat rate, gut log', onclick: fuelSheet }) : null,
      isOn('crash', st) && errors().length ? row({ left: tile('x', 'gray'), title: 'Error log', meta: `${errors().length} caught, kept on this phone`, onclick: errorSheet }) : null,
      row({ left: tile('doc', 'blue'), title: 'Export for an AI', meta: 'All your runs and health data as one text file for Claude or another assistant', onclick: exportForAI }),
      row({ left: tile('import', 'gray'), title: native ? 'Save a backup' : 'Export backup', meta: st.profile?.lastBackup ? `Last saved ${fmtDate(st.profile.lastBackup, { year: true })}` : 'Your data lives only on this ' + (native ? 'iPhone' : 'device'), onclick: downloadBackup }))));
  }

  // iPhone app: Apple Health and the Watch.
  if (native) {
    const sy = st.sync || {};
    root.append(section('Apple Health and Watch', list(
      row({ left: tile('heart', 'red'), title: 'Read from Apple Health', meta: sy.health ? `Last read ${fmtDate(sy.health.slice(0, 10), { day: true })} at ${new Date(sy.health).toTimeString().slice(0, 5)}` : 'Not read yet', onclick: () => syncHealth() }),
      h('div', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Send coming runs to the Watch'), h('div', { class: 'meta' }, 'The next 7 days appear in the Workout app with pace and heart-rate alerts.')),
        h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'Send coming runs to the Watch', checked: sy.watch !== false, onchange: e => {
          const on = e.target.checked;
          update(x => { x.sync = { ...(x.sync || {}), watch: on }; });
          if (on) { syncWatch(get()); toast('Coming runs sent to the Watch'); } else call('watch.clear').then(() => toast('Removed from the Watch'), () => {});
        } })),
      row({ left: tile('bell', 'red'), title: 'Notifications', meta: 'When a Watch run is ticked off', onclick: async () => { const ok = await call('notify.authorize').catch(() => false); update(x => { x.ui = { ...(x.ui || {}), notifyAsked: true }; }); toast(ok ? 'Notifications are on' : 'Turn them on in the iPhone Settings app → Notifications → Run Coach'); } })),
      h('div', { class: 'foot' }, 'Read-only. Change access in the Settings app → Health → Data Access & Devices.')));
  }

  const set = (k, parse = v => v) => e => { const v = parse(e.target.value); update(x => { x.profile = x.profile || {}; x.profile[k] = v; }); };
  const num = v => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : null; };
  // In the app, age, weight and heart rates follow Apple Health. Typing a value makes it
  // yours (Health stops updating it); clearing the box hands it back to Health.
  const fromHealth = k => native && st.sync?.health && !p.manual?.[k];
  const setHk = (k, extra) => e => { const v = num(e.target.value); update(x => { x.profile[k] = v; x.profile.manual = { ...(x.profile.manual || {}), [k]: v != null }; extra?.(x); if (v == null) refreshProfile(x, x.health || {}); }); };
  const hint = (k, web) => fromHealth(k) ? 'From Apple Health, kept up to date' : native && p.manual?.[k] ? 'Set by you. Clear it to use Apple Health again.' : web;

  if (st.profile) {
    root.append(section('You', list(
      inputRow('Age', h('input', { type: 'number', value: p.age || '', onchange: setHk('age') }), native ? hint('age') : null),
      inputRow('Weight', h('input', { type: 'number', step: '0.1', value: p.weight || '', placeholder: 'kg', onchange: setHk('weight') }), native ? hint('weight') : null),
      inputRow('Level', h('select', { onchange: set('level') }, ...[['new', 'New to running'], ['returning', 'Coming back'], ['regular', 'Running regularly']].map(([v, t]) => h('option', { value: v, selected: p.level === v }, t))))),
      section('About me (the coach reads this)', h('div', { class: 'list' }, h('div', { class: 'row stack' }, h('textarea', { rows: 4, 'aria-label': 'about me', placeholder: 'e.g. walk 9 km a day, run alone, cold air makes my chest tight, adjustable dumbbells, no injuries', onchange: set('notes') }, p.notes || '')))),
    ));

    // Heart rate
    const z = hrZones(p);
    const zl = h('div', { class: 'foot' }, z ? 'Zones: ' + z.map((x, i) => `Z${i + 1} ${i === 0 && x.lo === 0 ? '<' + (x.hi + 1) : `${x.lo}–${x.hi}`}`).join(' · ') : 'Add resting and max heart rate to get zones.');
    root.append(section('Heart rate', list(
      inputRow('Resting', h('input', { type: 'number', value: p.restHR || '', placeholder: 'bpm', onchange: setHk('restHR') }), hint('restHR', 'Health → Heart → Resting Heart Rate')),
      inputRow('Maximum', h('input', { type: 'number', value: p.maxHR || '', placeholder: 'bpm', onchange: setHk('maxHR', x => { x.profile.maxEstimated = false; }) }), p.maxEstimated ? `Estimated from age (${estimateMaxHR(p.age || 30)}). Replace with your real peak.` : fromHealth('maxHR') ? 'Highest in a run this year, from Apple Health' : hint('maxHR', 'Highest seen in a hard effort')),
      h('div', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Zones from')), seg([['hrr', 'Heart-rate reserve'], ['manual', 'By hand']], p.zonesMode || 'hrr', v => update(x => { x.profile.zonesMode = v; if (v === 'manual' && !x.profile.manualZones && z) x.profile.manualZones = z.slice(1).map(q => q.lo); }), 'zone method')),
      p.zonesMode === 'manual' ? h('div', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Zone 2–5 start at'), h('div', { class: 'meta' }, 'Four numbers, low to high')),
        ...[0, 1, 2, 3].map(i => h('input', { type: 'number', 'aria-label': `zone ${i + 2} starts at`, style: { width: '62px' }, value: p.manualZones?.[i] || '', onchange: e => update(x => { const m = [...(x.profile.manualZones || [0, 0, 0, 0])]; m[i] = +e.target.value; x.profile.manualZones = m; }) }))) : null),
      zl, h('div', { class: 'foot' }, h('a', { href: '#progress/health' }, 'Check your zones against your runs'))));

    // Paces
    let pd = '5000', pt = '';
    root.append(section('Paces', list(
      row({ title: 'Current fitness (VDOT)', meta: p.vdotFrom ? `From ${p.vdotFrom}` : 'Not set: enter a recent all-out time below', val: p.vdot ? p.vdot.toFixed(1) : '–' }),
      p.vdot ? row({ title: 'Easy / threshold / interval', val: (() => { const q = paces(p.vdot); return `${fmtPace(q.E[1], false)}–${fmtPace(q.E[0], false)} / ${fmtPace(q.T, false)} / ${fmtPace(q.I, false)}`; })() }) : null,
      h('div', { class: 'row' }, h('div', { class: 'main' }, h('div', { class: 'title' }, 'Set from a time')),
        h('select', { 'aria-label': 'distance', onchange: e => { pd = e.target.value; } }, ...[['1609', 'Mile'], ['3000', '3K'], ['5000', '5K'], ['10000', '10K'], ['21097.5', 'Half'], ['42195', 'Marathon']].map(([v, t]) => h('option', { value: v, selected: v === pd }, t))),
        h('input', { type: 'text', placeholder: '24:50', 'aria-label': 'time', style: { width: '84px' }, oninput: e => { pt = e.target.value; } }),
        h('button', { class: 'btn small', type: 'button', onclick: () => {
          const t = parseTime(pt);
          if (!t) { toast('Enter a time like 24:50'); return; }
          const v = vdotFromRace(+pd, t);
          update(x => { x.profile.vdot = v; x.profile.vdotDate = ymd(); x.profile.vdotFrom = `${fmtTime(t)} entered on ${fmtDate(ymd(), { year: true })}`; });
          toast(`VDOT ${v.toFixed(1)}`);
        } }, 'Set')))));

    // Strength
    root.append(section('Strength', list(
      inputRow('Equipment', h('select', { onchange: set('equipment') }, h('option', { value: 'none', selected: p.equipment === 'none' }, 'None'), h('option', { value: 'dumbbells', selected: p.equipment !== 'none' }, 'Dumbbells'))),
      inputRow('Dumbbell step', h('input', { type: 'number', step: '0.5', value: p.dumbbellStep || 2, onchange: set('dumbbellStep', num) }), 'kg'),
      inputRow('Soft ground for hops', h('input', { type: 'checkbox', checked: p.softGround !== false, style: { width: '24px', height: '24px' }, onchange: e => update(x => { x.profile.softGround = e.target.checked; }) }), 'Grass or carpet. Hops are left out otherwise.'))));

    root.append(section('Plan', list(
      st.plan ? row({ title: 'Runs on', val: st.plan.input.runDays.map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ') }) : null,
      row({ title: st.plan ? 'Make a new plan' : 'Make a plan', meta: 'Goal, date, days and strength', onclick: () => startOnboarding({ planOnly: true }) }))));
  }

  // AI
  const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', value: st.ai.key, placeholder: 'Paste your Gemini API key', 'aria-label': 'Gemini API key', style: { textAlign: 'left', width: '100%' } });
  const status = h('div', { class: 'foot' }, st.ai.key ? `Model: ${st.ai.model || 'none picked'}` : 'Free key from aistudio.google.com/apikey. It stays on this device, is sent only to Google, and is left out of backups.');
  const connect = async () => {
    const k = key.value.trim();
    if (!k) { update(x => { x.ai = { key: '', model: '' }; }); models = null; return; }
    status.textContent = 'Checking the key…';
    try {
      models = await listModels(k);
      const m = st.ai.model && models.some(x => x.id === st.ai.model) ? st.ai.model : pickModel(models);
      update(x => { x.ai = { key: k, model: m }; });
      toast('Coach connected');
    } catch (e) { status.textContent = e.message; }
  };
  root.append(section('AI coach (Google Gemini)', h('div', { class: 'list' },
    h('div', { class: 'row stack' }, key),
    models?.length ? inputRow('Model', h('select', { onchange: e => update(x => { x.ai.model = e.target.value; }) }, ...models.map(m => h('option', { value: m.id, selected: m.id === st.ai.model }, m.label + (/flash/i.test(m.id) ? '' : ' (may not be free)'))))) : null),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'button', onclick: connect }, st.ai.key ? 'Save and reload models' : 'Connect'),
      st.ai.key ? h('button', { class: 'btn secondary', type: 'button', onclick: () => { update(x => { x.ai = { key: '', model: '' }; }); models = null; } }, 'Remove key') : null),
    isOn('aiprev', st) ? row({ left: tile('info', 'indigo'), title: 'What the AI sees', meta: 'The exact summary sent with each question, with switches', onclick: () => aiPreviewSheet(buildContext) }) : null,
    isOn('tone', st) ? h('div', { class: 'row stack' }, h('div', { class: 'title' }, 'Coach tone'), seg(TONES, st.prefs?.tone || 'calm', v => update(x => { x.prefs.tone = v; }), 'coach tone')) : null,
    status));

  // What to wear: the only outside request besides the AI coach.
  root.append(section('Weather', h('div', { class: 'list' }, h('div', { class: 'row' },
    h('div', { class: 'main' }, h('div', { class: 'title' }, 'What to wear on Today'), h('div', { class: 'meta' }, 'Asks Open-Meteo for the forecast and air quality for central London. No location or account is sent.')),
    h('input', { type: 'checkbox', role: 'switch', 'aria-label': 'What to wear on Today', checked: st.prefs?.weather !== false, onchange: e => { const on = e.target.checked; update(x => { x.prefs = { ...(x.prefs || {}), weather: on }; }); if (!on) { localStorage.removeItem('rc-wx'); localStorage.removeItem('rc-aq'); } } })))));

  // Appearance: kept on this device only, outside the data and backups.
  const theme = localStorage.getItem('rc-theme') || 'system';
  root.append(section('Appearance', h('div', { class: 'list' }, h('div', { class: 'row' },
    seg([['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], theme, v => {
      if (v === 'system') localStorage.removeItem('rc-theme'); else localStorage.setItem('rc-theme', v);
      applyTheme();
    }, 'appearance')))));

  // Data
  root.append(section('Your data', list(
    row({ title: native ? 'Load a backup or add files' : 'Import runs or a backup', onclick: importSheet }),
    row({ title: native ? 'Delete everything in this app' : 'Delete everything on this device', cls: 'danger-row', onclick: () => confirmSheet('Delete all data?', native ? 'This removes your plan, runs, chat and AI key from Run Coach. Nothing in Apple Health is touched, and runs come back with the next sync.' : 'This removes your plan, runs, health data, chat and AI key from this browser. It cannot be undone unless you have a backup.', 'Delete everything', () => { reset(); location.hash = '#today'; toast('All data deleted'); }, true) })),
    h('div', { class: 'foot' }, `${st.runs.length} runs · ${st.metrics.length} health values · stored only on this ${native ? 'iPhone' : 'device'}.`)));

  root.append(section('About', h('div', { class: 'card small' },
    h('p', { style: { margin: 0 } }, 'Not medical advice. Stop and see a doctor for chest pain, fainting or pain that changes how you run.'))));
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
