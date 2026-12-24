// Pure helpers for the Lab features (no page access, so they can be tested):
// the error log, check-in words and the long-run fuel plan.

import { isOn } from './features.js';

// ---------------- the error log ----------------
// Only the message and where in the app's code it happened: never data or the URL hash.
const ERR_KEY = 'rc-errors';
export const errors = () => { try { return JSON.parse(localStorage.getItem(ERR_KEY) || '[]'); } catch { return []; } };
export function installErrorLog() {
  const keep = (msg, where) => {
    if (!isOn('crash')) return;
    try {
      const xs = errors();
      const m = String(msg || 'Unknown error').slice(0, 200), w = String(where || '').replace(/^.*\/(js\/)/, '$1').slice(0, 80);
      const same = xs.find(x => x.m === m && x.w === w);
      if (same) { same.n = (same.n || 1) + 1; same.at = new Date().toISOString(); } else xs.push({ m, w, at: new Date().toISOString(), n: 1 });
      localStorage.setItem(ERR_KEY, JSON.stringify(xs.slice(-30)));
    } catch {}
  };
  window.addEventListener('error', e => keep(e.message, e.filename ? `${e.filename}:${e.lineno}` : ''));
  window.addEventListener('unhandledrejection', e => keep(e.reason?.message || e.reason, (e.reason?.stack || '').split('\n')[1]?.trim()));
}
export function errorLogLines() {
  const xs = errors();
  return xs.length ? ['## Errors the app caught', '', ...xs.map(x => `- ${x.at.slice(0, 16).replace('T', ' ')} ×${x.n}: ${x.m}${x.w ? ` (${x.w})` : ''}`), ''] : [];
}
// ---------------- say how it went ----------------
/** Words to check-in fields: "legs heavy, calf tight, slept badly, stressed". */
export function parseFeel(text) {
  const t = ` ${text.toLowerCase()} `, out = {};
  if (/slept (badly|terribly|awful)|bad night|no sleep|barely slept|tired/.test(t)) out.sleep = 2; else if (/slept (well|great)|good night|great sleep/.test(t)) out.sleep = 4;
  if (/legs? (are |feel )?(heavy|dead|sore|tired|wrecked)|doms|very sore/.test(t)) out.legs = 4; else if (/legs? (are |feel )?(fresh|good|fine|light)/.test(t)) out.legs = 2;
  if (/stress|exam|anxious|busy|overwhelmed/.test(t)) out.stress = 4; else if (/calm|relaxed|chilled/.test(t)) out.stress = 2;
  const part = t.match(/\b(left|right)?\s*(shin|calf|knee|ankle|achilles|heel|foot|hip|hamstring|quad|thigh|groin|back|arch)\b\s*(?:is |feels )?(tight|sore|hurts?|pain|aching|niggle|twinge|sharp)?/);
  if (part && (part[3] || /pain|hurt|sharp|tight|sore|niggle/.test(t))) { out.spot = true; out.where = `${part[1] ? part[1] + ' ' : ''}${part[2]}`; out.pain = /sharp|really hurts|bad pain|can'?t/.test(t) ? 6 : /tight|twinge|niggle/.test(t) ? 2 : 4; }
  if (/press(ing)? (on it )?hurts|hurts to (press|hop)|on the bone|bone/.test(t)) out.type = 'bone';
  if (/worse (when|while|as) i run|gets worse/.test(t)) out.worse = true;
  return out;
}

/** A fuel plan for a run of this many minutes. Carbohydrate only past about 75 minutes. */
export function fuelPlan(mins) {
  if (mins < 60) return ['Water before if you\u2019re thirsty; nothing needed during.'];
  if (mins < 75) return ['A small drink before. Water during only if it\u2019s warm.'];
  const out = ['A carb-based meal 2–3 hours before (porridge, toast, banana).'];
  const gels = []; for (let t = 45; t < mins - 10; t += 35) gels.push(t);
  out.push(`Gels or sweets at ${gels.map(t => t + ' min').join(', ')}, each with a few mouthfuls of water.`);
  out.push('Water every 15–20 minutes, to thirst; more if it\u2019s warm.');
  out.push('Practise the same gels you\u2019ll use on race day.');
  return out;
}
