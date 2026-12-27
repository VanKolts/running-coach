// The AI coach: Google's Gemini API, called straight from the browser with the
// runner's own free-tier key. The key stays in this browser's storage and is
// sent only to Google, in a header (never in the URL).
//
// The coach has no memory between calls, so every request carries a compact
// summary of the runner's data (buildContext).

import { painAdvice, KINDS, WHENS, SIGNS } from './pain.js';
import { get, metricSeries } from './store.js';
import { RULEBOOK } from './rulebook.js';
import { paces, hrZones, vdotFromRace, intensitySplit, efficiencyFactor, readiness, PACE_NAMES } from './science.js';
import { GOALS, weekOf, SESSION_INFO } from './plan.js';
import { ymd, fmtPace, fmtTime, fmtDate, daysBetween, mean, round } from './util.js';
import { zoneCheck, pacingAnalysis, projection, raceGoals, easyTooHard, history, runCountAdvice, weekStreak } from './analysis.js';
import { effortVerdict } from './effort.js';
import { spikeFor, spikeLabel } from './science.js';
import { loadGuard, boneFlags, recoveryTimer } from './guards.js';
import { comeback } from './comeback.js';

// Parts of the summary the runner can leave out (You → What the AI sees).
export const AI_PARTS = [['health', 'Sleep, resting HR, HRV and VO2max', /^(Resting HR|HRV|Sleep|Apple VO2max)/], ['checkins', 'Check-ins (sleep, legs, stress, notes)', /^Recent check-ins/], ['niggles', 'Niggles', /^(Open niggles|Bone pain)/], ['notes', 'Your notes', /^Runner's notes/], ['changes', 'Plan changes', /^Plan changes/]];

const API = 'https://generativelanguage.googleapis.com/v1beta';

export async function listModels(key) {
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  if (!r.ok) throw new Error(await errorText(r));
  const j = await r.json();
  return (j.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }))
    .filter(m => /gemini/i.test(m.id) && !/image|tts|embedding|audio|live/i.test(m.id));
}

// Prefer a Flash model: these are the ones on the free tier.
export function pickModel(models) {
  const flash = models.filter(m => /flash/i.test(m.id) && !/preview|exp/i.test(m.id));
  const pool = flash.length ? flash : models;
  return pool.sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }))[0]?.id || '';
}

async function errorText(r) {
  let msg = `Error ${r.status}`;
  try { const j = await r.json(); msg = j.error?.message || msg; } catch {}
  if (r.status === 429) msg = 'The free tier limit is used up for now. Try again in a minute, or tomorrow if it is the daily limit.';
  if (r.status === 400 && /API key/i.test(msg)) msg = 'Google says the API key is not valid. Check it under You → AI coach.';
  if (r.status === 403) msg = 'Google refused the key (403). Make sure the Generative Language API is enabled for it.';
  return msg;
}

// The rulebook (js/rulebook.js) is the coach's knowledge base; these lines only
// add how the app's data summary is laid out.
export const SYSTEM = RULEBOOK + `

## Extra rules for this app
- Never give calorie numbers, weight targets or diet plans; talk about food only as fuel (enough carbohydrate, eating after runs). If eating sounds restricted, mention the RED-S signs and a GP.
- Pain at one spot on a bone that hurts to press or hop on: no running until it is checked. Never suggest running through it.
- Load guardrails are a guide, not a prediction: say "raises the risk", never "you will get injured".
- Respect what the runner chose: accepted or kept plan changes in "Plan changes" stand unless something new comes up.

## How to lay out every answer (the app shows it as a card)
- First line: one short sentence that answers the question directly, in bold (**like this**). If you need to ask something back (where it hurts, how it felt), ask it here.
- Then 2 to 4 bullet points ("- "), each one fact or one thing to do, quoting the runner's own numbers with their units (28 min, 152 bpm, 6:15/km, 281 effort points).
- Then, only if it adds something, a line that says exactly "More:" followed by one or two short paragraphs of detail.
- Last line: "Next: " and two short follow-up questions the runner might ask, separated by " | ", each under 40 characters.
- Plain words, British spelling. No headings, no tables, no emoji.

## How the data summary below is laid out
Lines start with a label (Goal, Level, Fitness (VDOT), HR zones, Readiness, This week, Runs in the last 4 weeks, Intensity split, Efficiency factor, Resting HR, HRV, Apple VO2max, Sleep hours, Open niggles, Recent check-ins, Runner's notes, App analyses). A label that is missing means the app has no data for it: say so if the answer needs it.`;

export function buildContext(state = get(), today = ymd()) {
  const L = [];
  const p = state.profile || {};
  const g = state.goal;
  L.push(`Today: ${today}.`);
  if (g) {
    const G = GOALS[g.type];
    L.push(`Goal: ${G.label}${g.date ? ` on ${g.date} (${daysBetween(today, g.date)} days away)` : ''}${g.targetSec ? `, target ${fmtTime(g.targetSec)}${G.distance ? ` (${fmtPace(g.targetSec / (G.distance / 1000))})` : ''}` : ''}.`);
  }
  L.push(`Level: ${p.level || 'unknown'}.${p.age ? ` Age ${p.age}.` : ''}`);
  if (p.vdot) {
    const pc = paces(p.vdot);
    L.push(`Fitness (VDOT): ${round(p.vdot, 1)}${p.vdotFrom ? ` from ${p.vdotFrom}` : ''}. Paces: easy ${fmtPace(pc.E[0])}–${fmtPace(pc.E[1])}, tempo ${fmtPace(pc.T)}, interval ${fmtPace(pc.I)}, reps ${fmtPace(pc.R)}, half marathon ${fmtPace(pc.HM)}.`);
  }
  const z = hrZones(p);
  if (z) L.push(`HR zones: ${z.map(x => `Z${x.z} ${x.lo}–${x.hi}`).join(', ')} (rest ${p.restHR}, max ${p.maxHR}).`);
  const rd = readiness(state, today);
  L.push(`Readiness: ${rd.level}${rd.reasons.length ? ' (' + rd.reasons.join('; ') + ')' : ''}.`);

  const wk = weekOf(state.plan, today);
  if (wk) {
    L.push(`This week (plan week ${wk.n}, ${wk.phase}${wk.recovery ? ', recovery week' : ''}):`);
    for (const s of wk.sessions) L.push(`- ${fmtDate(s.date, { day: true })}: ${s.title}${s.done ? ' [done]' : s.partial ? ' [partly done: run well short of the planned time]' : s.skipped === 'ill' ? ' [paused: ill]' : s.skipped === 'injured' ? ' [skipped: resting an injury]' : s.skipped ? ' [skipped]' : s.date < today ? ' [missed]' : ''}${s.eased && s.eased.kind !== 'test' ? ` [changed by the app from ${s.eased.before.title}]` : ''}`);
    const next = state.plan.weeks.find(w => w.n === wk.n + 1);
    if (next) L.push(`Next week: ${next.sessions.filter(s => !s.noRun).map(s => s.title).join('; ')}.`);
  }
  const recent = state.runs.filter(r => daysBetween(r.date, today) <= 28 && r.date <= today);
  if (recent.length) {
    L.push(`Runs in the last 4 weeks (${recent.length}):`);
    for (const r of recent.slice(0, 16)) {
      const pace = r.distance ? r.duration / (r.distance / 1000) : null;
      L.push(`- ${r.date}: ${r.distance ? (r.distance / 1000).toFixed(2) + ' km' : ''} in ${fmtTime(r.duration)}${pace ? ` (${fmtPace(pace)})` : ''}${r.avgHR ? `, avg HR ${r.avgHR}` : ''}${r.maxHR ? `, max ${r.maxHR}` : ''}${r.rpe ? `, effort ${r.rpe}/10` : ''}${r.kind && r.kind !== 'run' ? `, ${r.kind}` : ''}${r.notes ? `. Note: ${r.notes.slice(0, 120)}` : ''}${r.splits?.length && r.splits.length <= 12 ? `. Splits: ${r.splits.map(s => fmtTime(s.sec / (s.km || 1))).join(', ')}` : ''}`);
    }
    const split = intensitySplit(recent, z);
    if (split) L.push(`Intensity split (by time, last 4 weeks): ${Math.round(split.easy * 100)}% easy, ${Math.round(split.moderate * 100)}% moderate, ${Math.round(split.hard * 100)}% hard.`);
  } else L.push('No runs logged in the last 4 weeks.');
  const older = state.runs.filter(r => daysBetween(r.date, today) > 28);
  if (older.length) {
    const best = older.filter(r => r.distance >= 4900 && r.distance <= 5200).sort((a, b) => a.duration - b.duration)[0];
    L.push(`Earlier history: ${older.length} runs since ${older[older.length - 1].date}.${best ? ` Best older 5K: ${fmtTime(best.duration)} on ${best.date}.` : ''}`);
  }
  const ef = recent.filter(r => r.avgHR && r.distance).map(efficiencyFactor);
  if (ef.length >= 2) L.push(`Efficiency factor on recent runs: ${round(mean(ef), 2)} m/min per bpm.`);
  for (const [kind, label] of [['rhr', 'Resting HR'], ['hrv', 'HRV'], ['vo2', 'Apple VO2max'], ['sleep', 'Sleep hours']]) {
    const s = metricSeries(kind).filter(m => daysBetween(m.date, today) <= 60);
    if (s.length) L.push(`${label}: latest ${s[s.length - 1].value} (${s[s.length - 1].date}), 60-day average ${round(mean(s.map(m => m.value)), 1)}.`);
  }
  const ev = effortVerdict(state, today);
  L.push(`Effort points (the app's load measure: minutes weighted by HR zone 1/1.5/2.5/4/6, averaged with the runner's 1-10 rating): last 7 days ${ev.last7}${ev.base ? `, usual week ${ev.base} (steady range ${ev.lo}-${ev.hi}), verdict "${ev.level}"` : ', baseline still building'}${ev.cur?.planned ? `; this plan week ${ev.cur.pts} of ${ev.cur.planned} planned` : ''}.`);
  const sk = weekStreak(state, today);
  if (sk.weeks || sk.best) L.push(`Weekly streak: ${sk.weeks} week(s) (best ${sk.best}); weeks with illness or a niggle are paused, not broken.`);
  const open = state.niggles.filter(n => !n.resolved);
  const lab = (xs, ks) => (ks || []).map(k => xs.find(x => x[0] === k)?.[1].toLowerCase() || k).join(', ');
  if (open.length) L.push(`Open niggles: ${open.map(n => `${n.where}${n.part ? ` (${n.part.toLowerCase()})` : ''}: pain ${n.pain}/10 since ${n.date}${n.kinds?.length ? `, feels ${lab(KINDS, n.kinds)}` : ''}${n.whens?.length ? `, hurts: ${lab(WHENS, n.whens)}` : ''}${n.signs?.length ? `, signs: ${lab(SIGNS, n.signs)}` : ''}${n.log?.length > 1 ? `, pain by day ${n.log.slice(-7).map(e => `${e.date.slice(5)} ${e.pain}`).join(' ')}` : ''}; app advice: ${painAdvice(n).title}`).join('; ')}.`);
  const ck = [...state.checkins].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  if (ck.length) L.push(`Recent check-ins: ${ck.map(c => `${c.date} sleep ${c.sleep}/5, legs ${c.legs}/5, stress ${c.stress}/5${c.note ? ` (${c.note})` : ''}`).join('; ')}.`);
  if (p.notes) L.push(`Runner's notes: ${p.notes.slice(0, 600)}`);
  const safe = f => { try { return f(); } catch { return null; } };
  const lg = safe(() => loadGuard(state, today));
  if (lg) L.push(`Load guardrails (effort points): last 7 days ${lg.w0}, the 7 before ${lg.w1}, usual week ${lg.base ?? 'unknown'}; ${lg.km.toFixed(1)} km in 7 days (soft ceiling about 48 km for this teenage runner)${lg.lines.length ? '. Flags: ' + lg.lines.map(x => x.text.replace(/\.$/, '')).join('. ') : '; no flags'}.`);
  const bf = safe(() => boneFlags(state, today));
  if (bf?.length) L.push(`Bone pain: ${bf.map(n => `${n.where} since ${n.date}${n.worse ? ', worse while running' : ''}`).join('; ')}. The app has told the runner not to run and to get it checked; do not suggest running through it.`);
  if (state.illness?.date && daysBetween(state.illness.date, today) <= 14) L.push(`Illness: neck check on ${state.illness.date} said "${state.illness.level}"${state.illness.days ? ` (${state.illness.days} days off)` : ''}.`);
  const cb = state.prefs?.off?.comeback ? null : safe(() => comeback(state, today));
  if (cb) L.push(`Easing back in after ${cb.label}: the app keeps running easy only until ${cb.easyUntil} (no hard sessions, sprints or strides) and no time trial or tune-up race before ${cb.testFrom}. Give the same dates and do not suggest anything harder before them.`);
  const rt = today === ymd() ? safe(() => recoveryTimer(state)) : null;
  if (rt?.at) L.push(`Recovery: ${rt.hours} h after the ${rt.run.date} run; ready for the next hard session from about ${fmtDate(ymd(rt.at), { day: true })} ${String(rt.at.getHours()).padStart(2, '0')}:${String(rt.at.getMinutes()).padStart(2, '0')}.`);
  const cx = (state.cross || []).filter(c => daysBetween(c.date, today) < 14);
  if (cx.length) L.push(`Other sport, last 2 weeks: ${cx.map(c => `${c.date} ${c.sport} ${c.mins} min`).join('; ')}.`);
  const ch = (state.plan?.changes || []).slice(-5);
  if (ch.length) L.push(`Plan changes (latest): ${ch.map(c => `${c.date}: ${c.text}`).join('; ')}.`);
  if (state.goals?.length) { const gl = state.goals[state.goals.length - 1], it = (state.ifthen || []).find(x => x.mon === gl.mon); L.push(`The runner's own goal for the week of ${gl.mon}: ${gl.text}${it ? ` (backup plan: ${it.text})` : ''}.`); }
  L.push(...analyses(state, today));
  const off = state.prefs?.aiOmit || {};
  return L.filter(l => !AI_PARTS.some(([k, , re]) => off[k] && re.test(l))).join('\n');
}

// The app's own calculations, so the coach quotes them instead of guessing.
function analyses(state, today) {
  const A = [];
  const safe = f => { try { return f(); } catch { return null; } };
  const hi = safe(() => history(state.runs));
  if (hi) A.push(`- History: ${hi.total} runs since ${hi.first}; by year ${hi.years.map(y => `${y.year} ${y.runs} runs/${Math.round(y.km)} km`).join(', ')}; most consistent ${hi.best.n} runs in 6 weeks from ${hi.best.from}${hi.gaps.length ? `; last break ${Math.round(hi.gaps[hi.gaps.length - 1].days / 7)} weeks ending ${hi.gaps[hi.gaps.length - 1].to}` : ''}${hi.pb5 ? `; best 5K ${fmtTime(hi.pb5.duration)} on ${hi.pb5.date}` : ''}.`);
  const zc = safe(() => zoneCheck(state));
  if (zc) A.push(`- Zone check: highest HR seen ${zc.peak}, max in use ${zc.current || 'none'}, suggested max ${zc.suggestedMax}${zc.needsFix ? ' (zones look too low: ' + zc.issues.join(' ') + ')' : ' (fits the data)'}.`);
  const hard = state.runs.find(r => (r.kind === 'race' || r.kind === 'time trial' || (r.rpe || 0) >= 8) && r.splits?.length >= 3);
  const pa = hard && safe(() => pacingAnalysis(hard));
  if (pa) A.push(`- Pacing of the last hard run (${hard.date}): ${pa.even ? 'even' : pa.notes.join(' ')} Even pacing would have saved about ${pa.saveLo}–${pa.saveHi} s. ${pa.plan}`);
  const last = state.runs[0];
  const sp = last && safe(() => spikeFor(last, state.runs));
  const sl = sp && spikeLabel(sp.ratio);
  if (sl) A.push(`- Distance spike: the last run (${last.date}) was ${Math.round(sp.ratio * 100)}% longer than the 30-day longest (${sl.text}, ${sl.risk}).`);
  const eh = safe(() => easyTooHard(state, 28, today));
  if (eh) A.push(`- Easy runs: ${eh.over} of ${eh.total} planned easy runs in 4 weeks averaged above zone 2 (${eh.cut} bpm).`);
  const pr = safe(() => projection(state, { weeks: 104, today }));
  if (pr) {
    const at = w => pr.pts[w];
    A.push(`- 5K projection from VDOT ${round(pr.baseline.vdot, 1)} (${pr.baseline.date}): realistic ${[8, 26, 52, 104].map(w => at(w) && `${at(w).date} ${fmtTime(at(w).realistic.time)} (range ${fmtTime(at(w).realistic.lo)}–${fmtTime(at(w).realistic.hi)})`).filter(Boolean).join(', ')}; everything right ${[26, 52, 104].map(w => at(w) && `${at(w).date} ${fmtTime(at(w).best.time)}`).filter(Boolean).join(', ')}.${pr.adherence != null ? ` Planned runs done in 6 weeks: ${Math.round(pr.adherence * 100)}%.` : ''}`);
    for (const t of pr.tests.slice(-3)) A.push(`- Test ${t.run.date}: worth a ${fmtTime(t.equiv)} 5K, curve expected ${fmtTime(t.expected)}, ${t.status}.`);
  }
  const rg = safe(() => raceGoals(state, today));
  if (rg) A.push(`- Race goals: A ${fmtTime(rg.A)}, B ${fmtTime(rg.B)}, C ${fmtTime(rg.C)}; racing today about ${fmtTime(rg.now)}${rg.checkpoints.length ? `; time-trial checkpoints for ${fmtTime(rg.target)}: ${rg.checkpoints.map(c => `${c.date} ${fmtTime(c.fiveK)}`).join(', ')}` : ''}.`);
  const rc = safe(() => runCountAdvice(state, today));
  if (rc) A.push(`- Runs per week: ${rc.action}. ${rc.why}`);
  return A.length ? ['App analyses (computed by the app; quote these, do not recompute):', ...A] : [];
}

// history: [{role:'user'|'model', text}], ending on the user's message.
export async function ask(history, { key, model, signal } = {}) {
  const st = get();
  key = key || st.ai.key; model = model || st.ai.model;
  if (!key) throw new Error('Add your free Gemini API key under You → AI coach first.');
  if (!model) throw new Error('Pick a model under You → AI coach first.');
  const context = buildContext(st);
  const contents = history.slice(-12).map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: m.text }] }));
  const r = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM + '\n\nThe runner\'s data:\n' + context }] },
      contents,
      generationConfig: { temperature: 0.4, maxOutputTokens: 8192 },
    }),
  });
  if (!r.ok) throw new Error(await errorText(r));
  const j = await r.json();
  const cand = j.candidates?.[0];
  const text = (cand?.content?.parts || []).map(p => p.text || '').join('').trim();
  if (!text) throw new Error(cand?.finishReason ? `No answer (${cand.finishReason}).` : 'No answer came back.');
  return text;
}

// The same question as a prompt to paste into any chat assistant (no key needed).
export function promptForCopy(question) {
  return `${SYSTEM}\n\nThe runner's data:\n${buildContext()}\n\nQuestion: ${question}`;
}

export const QUICK = [
  { label: 'Review my week', text: 'Review my last week of training against the plan. What went well, what to watch, and anything to change next week?' },
  { label: "Explain today's session", text: "Explain today's planned session: why it's in my plan, exactly how to run it with my zones and paces, and what to do if I feel bad." },
  { label: 'I missed some runs', text: 'I missed some runs recently. How should I adjust the next week or two without doing too much too soon?' },
  { label: 'Am I improving?', text: 'Looking at my data, am I getting fitter? Point to the specific numbers.' },
  { label: 'Analyse my last hard run', text: 'Analyse my last hard run or time trial: pacing from the splits, heart rate, and what to change next time.' },
  { label: 'Was it a bad day?', text: 'My last run felt worse than an earlier similar one. Compare them: was it pacing, hills, fatigue or fitness?' },
  { label: 'Sore: run or rest?', text: 'I am sore today. Should I run, swap the session or rest? Ask me where it hurts if you need to.' },
  { label: 'Should I run more often?', text: 'Should I add a run per week, keep it as it is, or cut back? Use my data.' },
];

export { SESSION_INFO, PACE_NAMES, vdotFromRace };
