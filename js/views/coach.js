import { get, update } from '../store.js';
import { h, icon, md, toast, section } from '../ui.js';
import { ask, QUICK, promptForCopy } from '../ai.js';
import { isOn } from '../features.js';
import { askData } from './lab.js';
import { openRun, exportForAI } from './common.js';
import { h as _h, row, list, tile, sheet, seg } from '../ui.js';
import { handbookList } from './learn.js';
import { aiPreviewSheet, WHY } from './extras.js';
import { buildContext } from '../ai.js';
import { ankiText } from '../deck.js';
import { native, shareFile } from '../native.js';

let busy = null; // AbortController while waiting
let prefill = ''; // a question picked on Today when there is no key yet

export function render(root, params = []) {
  const st = get();
  // #coach/q2 asks quick question 2 straight away (the chips on Today use this).
  const part = params[0] === 'learn' ? 'learn' : 'ask';
  const q = /^q(\d+)$/.exec(params[0] || '');
  if (q && QUICK[+q[1]]) { history.replaceState(null, '', '#coach'); if (st.ai.key) setTimeout(() => send(QUICK[+q[1]].text), 0); else prefill = QUICK[+q[1]].text; }
  root.append(h('div', { class: 'nav' }, h('div', {}, h('h1', {}, 'Coach'), h('div', { class: 'sub' }, part === 'learn' ? 'How training works, in plain words' : st.ai.key ? `Gemini · ${st.ai.model || 'no model picked'}` : 'Ask about your training')),
    part === 'ask' && st.chat.length ? h('div', { class: 'nav-actions' }, h('button', { class: 'btn plain', type: 'button', onclick: () => { update(x => { x.chat = []; }); } }, 'Clear')) : null));
  root.append(h('div', { style: { marginBottom: '14px' } }, seg([['ask', 'Ask'], ['learn', 'Learn']], part, v => { location.hash = v === 'ask' ? '#coach' : '#coach/learn'; }, 'coach section')));
  if (part === 'learn') return learnPart(root);

  const intro = h('div', { class: 'infobox' }, 'The coach reads your plan, runs, zones and health data, follows a built-in rulebook of training research, and quotes your numbers. It only estimates where the rules do not cover your case, and says so. It is not a doctor.');
  if (!st.ai.key) {
    root.append(intro, section('Connect the coach (free)', h('div', { class: 'card' }, md('1. Open **aistudio.google.com/apikey** and sign in with a Google account.\n2. Press **Create API key** and copy it.\n3. Paste it under **You → AI coach**.\n\nThe key stays on this device and is sent only to Google. Without a key you can still copy a ready-made prompt into any chat assistant, or use **You → Export for an AI** to hand Claude all your data as one file.'),
      h('a', { class: 'btn', href: '#settings', style: { marginTop: '10px' } }, 'Open You'))));
  } else if (!st.chat.length) root.append(intro);

  const msgs = h('div', { class: 'msgs', 'aria-live': 'polite' });
  for (const m of st.chat) msgs.append(bubble(m));
  if (busy) msgs.append(h('div', { class: 'msg model typing', 'aria-label': 'Coach is writing' }, h('span'), h('span'), h('span')));
  root.append(msgs);

  const quick = h('div', { class: 'chips', style: { margin: '12px 0' } }, ...QUICK.map(q => h('button', { class: 'chip', type: 'button', disabled: !!busy, onclick: () => send(q.text) }, q.label)));
  root.append(quick);

  const ta = h('textarea', { rows: 1, placeholder: isOn('ask') ? 'Ask, e.g. "fastest 5k since October"' : 'Ask about your training…', 'aria-label': 'Message', oninput: () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'; },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } } });
  if (prefill) { ta.value = prefill; prefill = ''; }
  const go = () => { const t = ta.value.trim(); if (t) { ta.value = ''; send(t); } };
  root.append(h('div', { class: 'composer' }, ta,
    busy ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Stop', onclick: () => busy?.abort() }, icon('x'))
      : h('button', { class: 'icon-btn send', type: 'button', 'aria-label': 'Send', onclick: go }, icon('send'))));
  root.append(h('div', { class: 'btn-row', style: { marginTop: '8px' } }, h('button', { class: 'btn plain small', type: 'button', onclick: () => {
    const q = ta.value.trim() || 'Review my training and tell me what to change.';
    navigator.clipboard.writeText(promptForCopy(q)).then(() => toast('Prompt with your data copied. Paste it into any AI chat.'), () => toast('Copy failed'));
  } }, icon('copy'), 'Copy as a prompt instead')));
  root.append(section('Your data and the AI', list(
    row({ left: tile('doc', 'blue'), title: 'Export for an AI', meta: 'All your runs and health data as one file for Claude or another assistant', onclick: exportForAI }),
    isOn('aiprev') ? row({ left: tile('info', 'indigo'), title: 'What the AI sees', meta: 'The exact summary sent with each question, with switches', onclick: () => aiPreviewSheet(buildContext) }) : null,
    row({ left: tile('gear', 'gray'), title: 'AI settings', meta: 'Your Gemini key, model and coach tone are under You', onclick: () => { location.hash = '#settings'; } }))));
  if (st.chat.length) requestAnimationFrame(() => msgs.lastElementChild?.scrollIntoView({ block: 'end', behavior: 'smooth' }));
}

function bubble(m) {
  const b = h('div', { class: 'msg ' + (m.role === 'model' ? 'model' : 'user') + (m.error ? ' error' : '') });
  if (m.role === 'model') b.append(md(m.text)); else b.textContent = m.text;
  if (m.runId) b.append(h('button', { class: 'btn plain small', type: 'button', onclick: () => openRun(m.runId) }, 'Open the run'));
  return b;
}

async function send(text) {
  if (busy) return;
  const st = get();
  // Plain questions about the log are answered on the phone, without the AI.
  const local = isOn('ask') ? askData(text, st) : null;
  if (local) {
    update(x => { x.chat.push({ role: 'user', text, at: new Date().toISOString() }); x.chat.push({ role: 'model', text: local.text + '\n\n*From your log, on this phone.*', runId: local.run?.id, at: new Date().toISOString() }); x.chat = x.chat.slice(-60); });
    return;
  }
  if (!st.ai.key) { toast('Add a Gemini key under You, or use "Copy as a prompt".'); return; }
  update(x => { x.chat = x.chat.filter(m => !m.error); x.chat.push({ role: 'user', text, at: new Date().toISOString() }); });
  busy = new AbortController();
  update(() => {}); // redraw with the typing dots
  try {
    const reply = await ask(get().chat.map(m => ({ role: m.role, text: m.text })), { signal: busy.signal });
    busy = null;
    update(x => { x.chat.push({ role: 'model', text: reply, at: new Date().toISOString() }); x.chat = x.chat.slice(-60); });
  } catch (e) {
    const aborted = e.name === 'AbortError';
    busy = null;
    update(x => { x.chat.push({ role: 'model', text: aborted ? 'Stopped.' : e.message, error: true, at: new Date().toISOString() }); });
  }
}

// Coach → Learn: the Handbook, the running deck and where the app's numbers come from.
function learnPart(root) {
  const extras = [
    isOn('anki') ? row({ left: tile('book', 'teal'), title: 'Running Anki deck', meta: '40 cards on training science, as a file Anki imports', onclick: () => { const t = ankiText(), name = 'run-coach-deck.txt'; if (native) { shareFile(name, 'text/plain', t).catch(() => {}); return; } const a = _h('a', { href: URL.createObjectURL(new Blob([t], { type: 'text/plain' })), download: name }); document.body.append(a); a.click(); a.remove(); } }) : null,
    isOn('askwhy') ? row({ left: tile('info', 'indigo'), title: 'Where the numbers come from', meta: 'Effort points, readiness, VDOT, efficiency, drift, race model, guardrails', onclick: () => sheet('Where the numbers come from', () => list(...Object.values(WHY).map(([t, d]) => _h('div', { class: 'row stack' }, _h('div', { class: 'title' }, t), _h('div', { class: 'meta' }, d))))) }) : null,
  ].filter(Boolean);
  if (extras.length) root.append(section('', list(...extras)));
  handbookList(root);
}
