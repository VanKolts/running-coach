import { get, update } from '../store.js';
import { h, icon, md, toast, row, list, tile, sheet, seg } from '../ui.js';
import { ask, QUICK, promptForCopy, buildContext, listModels, pickModel } from '../ai.js';
import { isOn } from '../features.js';
import { askData } from './lab.js';
import { openRun, exportForAI } from './common.js';
import { learnPart } from './learn.js';
import { aiPreviewSheet } from './extras.js';
import { allSessions, weekOf } from '../plan.js';
import { ymd, addDays, daysBetween, parseYmd } from '../util.js';

let busy = null;        // AbortController while waiting for the coach
let prefill = '';       // a question picked on Today when there is no key yet
let draft = '';         // what's typed, kept across redraws
let connectStep = 0;    // the Connect card's step (0, 1, 2)
let showConnect = false; // the full Connect card when there is already a chat
const opened = new Set(); // answers whose "More detail" is open

const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const quick = label => QUICK.find(q => q.label === label);

// Keeps the docked message box above the on-screen keyboard (the tab bar is hidden behind it).
let kbWired = false;
function wireKeyboard() {
  const vv = window.visualViewport;
  if (kbWired || !vv) return;
  kbWired = true;
  let raf = 0;
  const fit = () => {
    raf = 0;
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    const open = kb > 80 && document.activeElement?.id === 'coach-input';
    document.documentElement.classList.toggle('kb-open', open);
    document.documentElement.style.setProperty('--kb', open ? kb + 'px' : '0px');
  };
  const later = () => { if (!raf) raf = requestAnimationFrame(fit); };
  vv.addEventListener('resize', later);
  vv.addEventListener('scroll', later);
  document.addEventListener('focusin', later);
  document.addEventListener('focusout', () => setTimeout(later, 50));
}

// Today's "Ask the coach" rows hand a question over here and open the tab.
let handed = null;
// Questions the phone answers from the log on its own (lab.js askData).
const TRY = ['How far this month?', 'My fastest 5K', 'Longest run this year', 'My last run', 'How did I sleep this week?'];
export function askCoach(text, label) { handed = { text, label }; location.hash = '#coach'; }

export function render(root, params = []) {
  const st = get();
  if (handed) { const q = handed; handed = null; if (st.ai.key) setTimeout(() => send(q.text, q.label), 0); else prefill = q.text; }
  // #coach/q2 asks quick question 2 straight away (the chips on Today use this).
  const part = params[0] === 'learn' ? 'learn' : 'ask';
  const q = /^q(\d+)$/.exec(params[0] || '');
  if (q && QUICK[+q[1]]) { history.replaceState(null, '', '#coach'); if (st.ai.key) setTimeout(() => send(QUICK[+q[1]].text, QUICK[+q[1]].label), 0); else prefill = QUICK[+q[1]].text; }
  root.append(h('div', { class: 'nav' }, h('div', {}, h('h1', {}, 'Coach'), h('div', { class: 'sub' }, part === 'learn' ? 'How training works, in plain words' : st.ai.key ? 'Reads your plan, runs and health' : 'Ask about your training')),
    h('div', { class: 'nav-actions' }, part === 'ask' ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'More: new chat, copy as a prompt, export', onclick: moreSheet }, icon('more')) : null)));
  root.append(h('div', { class: 'coach-switch' }, seg([['ask', 'Ask'], ['learn', 'Learn']], part, v => { location.hash = v === 'ask' ? '#coach' : '#coach/learn'; }, 'coach section')));
  if (part === 'learn') return learnPart(root);

  wireKeyboard();
  const box = h('div', { class: 'coach-chat' });
  if (!st.ai.key) box.append(st.chat.length && !showConnect
    ? h('button', { class: 'connect-slim', type: 'button', onclick: () => { showConnect = true; update(() => {}); } }, h('span', {}, h('b', {}, 'Connect the coach'), ' for full answers. Free, about 2 minutes.'), icon('chev', 'chev'))
    : connectCard());
  else if (!st.chat.length && !busy) box.append(emptyState(st));

  const msgs = h('div', { class: 'msgs', 'aria-live': 'polite' });
  const lastModel = st.chat.map(m => m.role).lastIndexOf('model');
  st.chat.forEach((m, i) => msgs.append(bubble(m, i, i === lastModel && !busy)));
  if (busy) msgs.append(h('div', { class: 'msg model typing', 'aria-label': 'Coach is writing' }, h('span'), h('span'), h('span')));
  // Without a key, keep the questions the phone can answer in reach after each answer.
  if (!busy && !st.ai.key && isOn('ask') && st.chat.at(-1)?.local) {
    const asked = new Set(st.chat.filter(m => m.role === 'user').map(m => m.text));
    const left = TRY.filter(q => !asked.has(q));
    if (left.length) msgs.append(h('div', { class: 'try-chips after' }, ...left.map(q => h('button', { class: 'chip', type: 'button', onclick: () => send(q) }, q))));
  }
  box.append(msgs);
  root.append(box);

  // The message box sits at the bottom, above the tab bar, like any chat app.
  const ta = h('textarea', { id: 'coach-input', rows: 1, enterkeyhint: 'send', placeholder: 'Ask the coach', 'aria-label': 'Message the coach',
    oninput: () => { draft = ta.value; grow(); },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } } });
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 132) + 'px'; };
  if (prefill) { draft = prefill; prefill = ''; }
  ta.value = draft;
  const go = () => { const t = ta.value.trim(); if (t) { draft = ''; ta.value = ''; send(t); } };
  root.append(h('div', { class: 'composer dock' }, ta,
    busy ? h('button', { class: 'icon-btn send', type: 'button', 'aria-label': 'Stop', onclick: () => busy?.abort() }, icon('x'))
      : h('button', { class: 'icon-btn send', type: 'button', 'aria-label': 'Send', onclick: go }, icon('send'))));
  if (draft) requestAnimationFrame(grow);
  if (st.chat.length || busy) requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
}

// ---------- empty chat: what it reads, and three questions that fit today ----------
function emptyState(st) {
  const now = nowQuestions(st);
  return h('div', { class: 'coach-empty' },
    h('div', { class: 'card coach-hello' },
      h('h2', {}, 'What\u2019s on your mind?'),
      h('p', {}, 'I read your plan, runs and health data, follow a rulebook of training research and quote your numbers.'),
      h('div', { class: 'reads' }, ...reads(st).map(r => h('span', {}, r))),
      h('p', { class: 'small muted' }, 'Where the rules don\u2019t cover you, it says it\u2019s estimating. Not a doctor.')),
    h('div', { class: 'section' }, h('h2', {}, 'For right now'),
      list(...now.map(x => row({ left: tile(x.icon, x.tone), title: x.label, meta: x.why, onclick: () => send(x.text, x.label) })),
        h('button', { class: 'row more-q', type: 'button', onclick: questionsSheet }, 'More questions'))));
}

/** What the coach has to go on, for the chips and the "from" line under an answer. */
function reads(st, today = ymd()) {
  const out = [];
  const wk = st.plan && weekOf(st.plan, today);
  if (st.plan) out.push(wk ? `Plan week ${wk.n}` : 'Your plan');
  const recent = st.runs.filter(r => daysBetween(r.date, today) >= 0 && daysBetween(r.date, today) < 28).length;
  out.push(recent ? `${recent} run${recent === 1 ? '' : 's'} in 4 weeks` : `${st.runs.length} run${st.runs.length === 1 ? '' : 's'}`);
  const has = k => st.metrics.some(m => m.kind === k && daysBetween(m.date, today) < 14);
  if (has('rhr')) out.push('Resting heart rate');
  if (has('sleep')) out.push('Sleep');
  if (st.checkins?.some(c => daysBetween(c.date, today) < 14)) out.push('Check-ins');
  return out;
}

/** Three questions picked from the day: a run just done, a niggle, a long run coming, missed runs, the week's end. */
export function nowQuestions(st, today = ymd()) {
  const out = [];
  const add = x => { if (out.length < 3 && !out.some(y => y.label === x.label)) out.push(x); };
  const sessions = allSessions(st.plan).filter(s => !s.noRun);
  const last = [...st.runs].sort((a, b) => (b.start || b.date).localeCompare(a.start || a.date))[0];
  if (last && daysBetween(last.date, today) >= 0 && daysBetween(last.date, today) <= 1) add({ label: 'How did my last run go?', why: `${((last.distance || 0) / 1000).toFixed(1)} km, ${daysBetween(last.date, today) ? 'yesterday' : 'today'}`, icon: 'run', tone: 'blue',
    text: 'Analyse my latest run: pacing, heart rate against my zones, how it felt, and one thing to change next time.' });
  if (st.niggles?.some(n => !n.resolved)) add({ label: 'Sore: run or rest?', why: 'A niggle is open', icon: 'heart', tone: 'red', text: quick('Sore: run or rest?').text });
  const long = sessions.find(s => /^long/.test(s.type || '') && !s.done && !s.skipped && s.date >= today && daysBetween(today, s.date) <= 3);
  if (long) {
    const n = daysBetween(today, long.date), day = n === 0 ? 'today' : n === 1 ? 'tomorrow' : DAY_FULL[parseYmd(long.date).getDay()];
    add({ label: `How should ${n === 0 ? 'today\u2019s' : n === 1 ? 'tomorrow\u2019s' : day + '\u2019s'} long run feel?`, why: `${long.title}, ${n === 0 ? 'today' : 'in ' + n + ' day' + (n === 1 ? '' : 's')}`, icon: 'timer', tone: 'indigo',
      text: `Explain my long run ${n <= 1 ? day : 'on ' + day}: how to pace it with my zones, what to eat and drink, and how it should feel.` });
  }
  const missed = sessions.filter(s => s.date < today && daysBetween(s.date, today) <= 7 && !s.done && !s.runId && !['ill', 'injured'].includes(s.skipped)).length;
  if (missed) add({ label: 'I missed some runs', why: `${missed} missed in the last 7 days`, icon: 'minus', tone: 'orange', text: quick('I missed some runs').text });
  const dow = parseYmd(today).getDay(), wk = st.plan && weekOf(st.plan, today);
  if (wk && (dow === 0 || dow === 1 || dow === 6)) add({ label: 'Review my week', why: dow === 1 ? 'Last week just finished' : `Week ${wk.n} ends on Sunday`, icon: 'check', tone: 'green', text: quick('Review my week').text });
  const todays = sessions.find(s => s.date === today && !s.done);
  if (todays) add({ label: 'Explain today\u2019s session', why: todays.title, icon: 'plan', tone: 'blue', text: quick("Explain today's session").text });
  const withHR = st.runs.filter(r => r.avgHR).length;
  add({ label: 'Am I improving?', why: withHR ? `${withHR} run${withHR === 1 ? '' : 's'} with heart rate so far` : 'From your runs so far', icon: 'gauge', tone: 'green', text: quick('Am I improving?').text });
  add({ label: 'Review my week', why: wk ? `Week ${wk.n} of ${st.plan.weeks.length}` : 'Your last 7 days', icon: 'check', tone: 'green', text: quick('Review my week').text });
  return out;
}

function questionsSheet() {
  const since = MONTH_FULL[parseYmd(addDays(ymd(), -90)).getMonth()];
  const groups = [
    ['Your week', ['Review my week', 'I missed some runs', 'Should I run more often?']],
    ['A run', ["Explain today's session", 'Analyse my last hard run', 'Was it a bad day?']],
    ['How you feel', ['Sore: run or rest?', 'Am I improving?']],
  ];
  const local = isOn('ask') ? [`Fastest 5K since ${since}`, 'Longest run this year', 'How many runs this year?'] : [];
  sheet('Questions', s => h('div', {},
    ...groups.map(([g, qs]) => h('div', { class: 'section' }, h('h2', {}, g), list(...qs.map(label => row({ title: label, onclick: () => { s.close(); send(quick(label).text, label); } }))))),
    local.length ? h('div', { class: 'section' }, h('h2', {}, 'From your log, answered on the phone'), list(...local.map(t => row({ left: tile('bolt', 'blue'), title: t, onclick: () => { s.close(); send(t); } })))) : null));
}

function moreSheet() {
  const st = get();
  sheet('Coach', s => list(
    st.chat.length ? row({ left: tile('plus', 'orange'), title: 'New chat', meta: 'Clears this conversation', onclick: () => { s.close(); opened.clear(); update(x => { x.chat = []; }); } }) : null,
    row({ left: tile('copy', 'blue'), title: 'Copy as a prompt', meta: 'Your question with your data, for any AI chat', onclick: () => { s.close(); copyPrompt(); } }),
    row({ left: tile('doc', 'blue'), title: 'Export for an AI', meta: 'All your runs and health data as one file', onclick: () => { s.close(); exportForAI(); } }),
    isOn('aiprev') ? row({ left: tile('info', 'indigo'), title: 'What the AI sees', meta: 'The summary sent with each question, with switches', onclick: () => { s.close(); aiPreviewSheet(buildContext); } }) : null,
    row({ left: tile('gear', 'gray'), title: 'Coach settings', meta: 'Gemini key, model and coach tone, under You', onclick: () => { s.close(); location.hash = '#settings'; } })));
}

function copyPrompt() {
  const q = draft.trim() || 'Review my training and tell me what to change.';
  navigator.clipboard.writeText(promptForCopy(q)).then(() => toast('Prompt with your data copied. Paste it into any AI chat.'), () => toast('Copy failed'));
}

// ---------- no key yet: three steps in one card ----------
function connectCard() {
  const steps = ['Open Google AI Studio and sign in', 'Press Create API key and copy it', 'Paste it here'];
  const card = h('div', { class: 'connect-card' });
  const draw = () => {
    const keyIn = h('input', { id: 'coach-key', type: 'password', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', placeholder: 'Paste your key', 'aria-label': 'Gemini API key',
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); connect(); } } });
    const status = h('div', { class: 'cc-status', role: 'status' });
    const connect = async () => {
      const k = keyIn.value.trim();
      if (!k) { status.textContent = 'Paste the key first.'; return; }
      status.textContent = 'Checking the key\u2026';
      try {
        const models = await listModels(k);
        const m = pickModel(models);
        connectStep = 0;
        update(x => { x.ai = { ...x.ai, key: k, model: m }; });
        toast('Coach connected');
      } catch (e) { status.textContent = e.message; }
    };
    card.replaceChildren(...[
      h('div', { class: 'cc-kicker' }, 'About 2 minutes \u00b7 free'),
      h('h2', {}, 'Connect the coach'),
      h('ol', { class: 'cc-steps' }, ...steps.map((t, i) => h('li', { class: i < connectStep ? 'done' : i === connectStep ? 'now' : '' }, h('span', { 'aria-hidden': 'true' }, i < connectStep ? icon('check') : String(i + 1)), h('b', {}, t)))),
      connectStep === 0 ? h('a', { class: 'btn block light', href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener', onclick: () => setTimeout(() => { connectStep = 1; draw(); }, 400) }, 'Open Google AI Studio')
        : connectStep === 1 ? h('button', { class: 'btn block light', type: 'button', onclick: () => { connectStep = 2; draw(); requestAnimationFrame(() => card.querySelector('input')?.focus()); } }, 'I\u2019ve copied it')
          : h('div', { class: 'cc-key' }, keyIn, h('button', { class: 'btn light', type: 'button', onclick: connect }, 'Connect')),
      status,
      h('p', { class: 'cc-note' }, 'The key stays on this phone and goes only to Google.'),
      connectStep ? h('button', { class: 'link-btn cc-back', type: 'button', onclick: () => { connectStep = Math.max(0, connectStep - 1); draw(); } }, 'Back a step') : null].filter(Boolean));
  };
  draw();
  return h('div', { class: 'coach-empty' }, card,
    isOn('ask') && get().runs.length ? h('div', { class: 'card try-card' },
      h('div', { class: 'tc-head' }, h('b', {}, 'Ask your log now'), h('span', {}, 'Answered on the phone, no key needed')),
      h('div', { class: 'try-chips' }, ...TRY.map(q => h('button', { class: 'chip', type: 'button', onclick: () => send(q) }, q)))) : null,
    h('div', { class: 'card small' }, 'No key yet? ',
      h('button', { class: 'link-btn inline', type: 'button', onclick: copyPrompt }, 'Copy as a prompt'), ' for any AI chat.'));
}

// ---------- messages ----------
function bubble(m, i, last) {
  if (m.role === 'user') return h('div', { class: 'msg user' }, m.text);
  if (m.local || (m.big && m.role === 'model')) return instantCard(m);
  if (m.error) return h('div', { class: 'msg model error' }, h('p', {}, m.text), m.text !== 'Stopped.' ? h('button', { class: 'btn plain small', type: 'button', onclick: retry }, 'Try again') : null);
  const r = parseReply(m.text);
  const key = m.at || String(i);
  const card = h('div', { class: 'reply' });
  const body = h('div', { class: 'card reply-card' });
  if (r.verdict) body.append(numbers(h('p', { class: 'verdict' }, ...inlineNodes(r.verdict))));
  if (r.rest) body.append(numbers(md(r.rest)));
  if (r.detail) {
    const open = opened.has(key);
    const det = h('div', { class: 'reply-detail', hidden: !open }, numbers(md(r.detail)));
    const btn = h('button', { class: 'link-btn', type: 'button', 'aria-expanded': String(open), onclick: () => {
      const now = det.hidden; det.hidden = !now; btn.setAttribute('aria-expanded', String(now)); btn.textContent = now ? 'Less' : 'More detail';
      if (now) opened.add(key); else opened.delete(key);
    } }, open ? 'Less' : 'More detail');
    body.append(btn, det);
  }
  const run = m.runId && get().runs.find(x => x.id === m.runId);
  if (run) body.append(h('button', { class: 'btn plain small', type: 'button', onclick: () => openRun(run.id) }, 'Open the run'));
  body.append(h('div', { class: 'reply-foot' },
    h('span', { class: 'rf-based' }, 'Based on ' + (m.based || 'your data')),
    h('span', { class: 'reply-acts' },
      isOn('aiprev') ? h('button', { class: 'link-btn', type: 'button', onclick: () => aiPreviewSheet(buildContext) }, 'See the data') : null,
      h('button', { class: 'link-btn', type: 'button', 'aria-label': 'Copy this answer', onclick: () => navigator.clipboard.writeText(m.text.replace(/\n\s*\**Next:[\s\S]*$/i, '').trim()).then(() => toast('Answer copied'), () => toast('Copy failed')) }, 'Copy'))));
  card.append(body);
  if (last && r.next.length) card.append(h('div', { class: 'follow' }, ...r.next.map(t => h('button', { class: 'chip', type: 'button', onclick: () => send(t) }, t))));
  return card;
}

function instantCard(m) {
  const run = m.runId && get().runs.find(x => x.id === m.runId);
  return h('div', { class: 'card instant' },
    h('div', { class: 'in-kicker' }, icon('bolt'), 'From your log, on this phone'),
    m.big ? h('div', { class: 'in-big' }, m.big) : null,
    h('div', { class: 'in-sub' }, m.big ? m.sub : m.text),
    m.note ? h('div', { class: 'in-note' }, m.note) : null,
    run ? h('button', { class: 'btn plain small', type: 'button', onclick: () => openRun(run.id) }, 'Open the run') : null);
}

/**
 * Splits a coach answer into the parts the card shows: the bold first line, the points,
 * the folded detail after "More:", and the follow-ups on the "Next:" line. Answers that
 * don't follow the layout still show in full.
 */
export function parseReply(text) {
  let t = String(text || '').replace(/\r/g, '').trim();
  let next = [];
  const nm = t.match(/(^|\n)[ \t]*\**Next:?\**[ \t]*([^\n]+)[ \t]*$/i);
  if (nm && nm[2].includes('?')) { next = nm[2].split('|').map(x => x.replace(/^[\s*-]+|[\s*]+$/g, '').trim()).filter(x => x && x.length <= 80).slice(0, 2); t = t.slice(0, nm.index).trim(); }
  let detail = '';
  const mm = t.match(/\n[ \t]*\**More:?\**[ \t]*(\n|$)/i) || t.match(/\n[ \t]*\**More:\**[ \t]+/i);
  if (mm) { detail = t.slice(mm.index + mm[0].length).trim(); t = t.slice(0, mm.index).trim(); }
  let verdict = '';
  const first = t.split('\n')[0];
  const boldLine = /^\s*\*\*[^*]+\*\*[.!?]?\s*$/.test(first);
  if (boldLine || (!/^\s*([-*•]|\d+\.)\s/.test(first) && ((first.length <= 220 && /\n\s*[-*•]\s/.test(t)) || (first.length <= 140 && /^[^\n]+\n\n\S/.test(t))))) {
    verdict = boldLine ? first.trim().replace(/^\*\*/, '').replace(/\*\*([.!?]?)$/, '$1') : first.trim();
    t = t.slice(first.length).trim();
  }
  return { verdict, rest: t, detail, next };
}

// Bold inside one line, as text nodes (never HTML from the answer).
function inlineNodes(s) {
  const out = [];
  for (const part of String(s).split(/(\*\*[^*]+\*\*)/g)) {
    if (!part) continue;
    out.push(/^\*\*[^*]+\*\*$/.test(part) ? h('b', {}, part.slice(2, -2)) : document.createTextNode(part));
  }
  return out;
}

// The runner's numbers stand out: times, paces, distances, heart rates, points.
const NUM = /(\d{1,2}:\d{2}(?::\d{2})?(?:\s?\/\s?km)?|\d+(?:\.\d+)?\s?(?:km\/h|km|min|bpm|ms|hours?|h|%|effort points|points|pts|\/km|s\/km|nights?|weeks?|days?|runs?))(?![\w])/g;
function numbers(el) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) {
    const s = n.nodeValue;
    NUM.lastIndex = 0;
    if (!NUM.test(s)) continue;
    NUM.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let at = 0, m;
    while ((m = NUM.exec(s))) {
      if (m.index > at) frag.append(s.slice(at, m.index));
      frag.append(h('span', { class: 'num' }, m[0]));
      at = m.index + m[0].length;
    }
    frag.append(s.slice(at));
    n.replaceWith(frag);
  }
  return el;
}

// A question that got an error (or was stopped) goes, with its error, when the next one is asked.
function dropFailed(chat) {
  const out = [];
  for (const m of chat) {
    if (m.error) { if (out.length && out[out.length - 1].role === 'user') out.pop(); continue; }
    out.push(m);
  }
  return out;
}

function retry() {
  const st = get();
  const i = st.chat.map(m => m.role).lastIndexOf('user');
  if (i < 0) return;
  const u = st.chat[i];
  update(x => { x.chat = dropFailed(x.chat); });
  send(u.ask || u.text, u.ask ? u.text : undefined);
}

async function send(text, label) {
  if (busy) return;
  const st = get();
  const at = () => new Date().toISOString();
  // Plain questions about the log are answered on the phone, without the AI.
  const local = isOn('ask') ? askData(text, st) : null;
  if (local) {
    update(x => { x.chat.push({ role: 'user', text: label || text, at: at() }); x.chat.push({ role: 'model', local: true, text: local.text, big: local.big || '', sub: local.sub || '', note: local.note || '', runId: local.run?.id, at: at() }); x.chat = x.chat.slice(-60); });
    return;
  }
  if (!st.ai.key) { draft = text; toast('Connect the coach first, or use Copy as a prompt under \u22ef.'); update(() => {}); return; }
  const based = reads(st).join(' · ');
  update(x => { x.chat = dropFailed(x.chat); x.chat.push({ role: 'user', text: label || text, ask: label ? text : undefined, at: at() }); });
  busy = new AbortController();
  update(() => {}); // redraw with the typing dots
  try {
    // The AI gets the whole question behind a short label ("Review my week" → the full prompt).
    // Answers made on the phone stay out of the AI's history.
    const hist = [];
    for (const m of get().chat) {
      if (m.local) { if (hist.length && hist[hist.length - 1].role === 'user') hist.pop(); continue; }
      if (m.error) continue;
      if (m.role === 'user' && hist.length && hist[hist.length - 1].role === 'user') hist.pop(); // an unanswered question
      hist.push({ role: m.role, text: m.ask || m.text });
    }
    const reply = await ask(hist, { signal: busy.signal });
    busy = null;
    update(x => { x.chat.push({ role: 'model', text: reply, based, at: at() }); x.chat = x.chat.slice(-60); });
  } catch (e) {
    const aborted = e.name === 'AbortError';
    busy = null;
    update(x => { x.chat.push({ role: 'model', text: aborted ? 'Stopped.' : e instanceof TypeError ? 'Couldn\u2019t reach Google. Check the connection and try again.' : e.message, error: true, at: at() }); });
  }
}
