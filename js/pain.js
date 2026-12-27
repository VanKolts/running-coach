// One pain log for the whole app: where it hurts on the body model, what it feels like,
// and what to do about it. Every place that asks about pain (the check-in, the run
// review, skipping a run, a lighter run, the niggles list) uses these, so a niggle
// logged anywhere looks the same everywhere. Pure functions, tested in scripts/test.mjs.

// Spots on one leg, drawn with the outside of the leg on the right (a right leg); the
// view flips them for a left leg. x, y are in the drawing's 200 × 470 box.
export const FRONT = [
  ['groin', 'Groin', 62, 42], ['hip', 'Hip', 158, 40], ['quad', 'Front of thigh', 104, 120], ['itb', 'Outside of thigh', 160, 152],
  ['knee', 'Knee', 106, 228], ['shin', 'Shin', 108, 302], ['ankle', 'Ankle', 104, 402], ['foot', 'Foot', 108, 446],
];
export const BACK = [
  ['glute', 'Buttock', 114, 44], ['ham', 'Back of thigh', 104, 132], ['bknee', 'Back of knee', 104, 226],
  ['calf', 'Calf', 106, 296], ['achilles', 'Achilles', 102, 392], ['heel', 'Heel', 102, 448],
];
// Off the leg: no side.
export const ELSEWHERE = [['back', 'Lower back'], ['side', 'Stomach or side'], ['other', 'Somewhere else']];
// Which part, for the spots where it matters.
export const PARTS = {
  knee: ['Kneecap', 'Just below the kneecap', 'Inside', 'Outside'], shin: ['Front, on the bone', 'Inside edge', 'Outside, the muscle'],
  ankle: ['Front', 'Inside bump', 'Outside bump'], foot: ['Top', 'Arch', 'Ball', 'Toes'], calf: ['Upper, the bulge', 'Lower', 'Inside', 'Outside'],
  achilles: ['Low, at the heel', 'Middle', 'High, near the calf'], heel: ['Back of the heel', 'Under the heel'], hip: ['Front', 'Side', 'Back'],
};
export const KINDS = [['tight', 'Tight or stiff'], ['ache', 'Dull ache'], ['sharp', 'Sharp'], ['burn', 'Burning']];
export const WHENS = [['morning', 'First steps in the morning'], ['start', 'Start of a run'], ['worse', 'Gets worse as I run'], ['after', 'After running'], ['walk', 'Walking or stairs'], ['rest', 'At rest']];
export const SIGNS = [['bone', 'Pressing one spot on the bone hurts'], ['swollen', 'Swollen'], ['limp', 'Limping']];

const SPOTS = [...FRONT, ...BACK];
export const spotLabel = k => SPOTS.find(s => s[0] === k)?.[1] || ELSEWHERE.find(s => s[0] === k)?.[1] || '';
export const spotView = k => (BACK.some(s => s[0] === k) ? 'back' : 'front');

/** The name a niggle goes by: "left Achilles", "lower back". */
export function placeName(side, spot) {
  const l = spotLabel(spot);
  if (!l) return '';
  if (ELSEWHERE.some(s => s[0] === spot)) return l.toLowerCase();
  return `${side} ${l === 'Achilles' ? l : l.toLowerCase()}`;
}

// Words people type → a spot. "left calf", "achilles", "right hamstring".
const WORDS = [[/achilles/, 'achilles'], [/heel/, 'heel'], [/arch|toe|ball of|foot/, 'foot'], [/ankle/, 'ankle'], [/shin/, 'shin'], [/calf|calves/, 'calf'],
  [/back of (the )?knee/, 'bknee'], [/knee/, 'knee'], [/hamstring|back of (the )?thigh/, 'ham'], [/it ?band|outside of (the )?thigh/, 'itb'], [/quad|thigh/, 'quad'],
  [/groin/, 'groin'], [/glute|buttock|bum/, 'glute'], [/hip/, 'hip'], [/lower back|back/, 'back'], [/stitch|stomach|side/, 'side']];
/** A typed place ("left shin") as { side, spot }, or null. */
export function placeFromText(text = '') {
  const t = String(text).toLowerCase();
  const w = WORDS.find(([re]) => re.test(t));
  if (!w) return null;
  return { side: /\bright\b/.test(t) ? 'right' : 'left', spot: w[1], sideKnown: /\b(left|right)\b/.test(t) };
}

/** What to do about a pain: red (don't run), amber (rest or easy only) or green
 *  (an easy run is fine), with the reasons and a suggested number of rest days. */
export function painAdvice(p = {}) {
  const pain = +p.pain || 0, kinds = p.kinds || [], whens = p.whens || [], signs = [...(p.signs || [])];
  if (p.type === 'bone' && !signs.includes('bone')) signs.push('bone');
  if (p.worse && !whens.includes('worse')) whens.push('worse');
  const why = [];
  if (signs.includes('bone')) why.push('Pain on one spot of the bone: no running until it is checked');
  if (signs.includes('limp')) why.push('Limping means the leg is protecting something');
  if (signs.includes('swollen')) why.push('Swelling: rest it and keep it moving gently');
  if (whens.includes('worse')) why.push('It gets worse as you run, so running is making it worse');
  if (whens.includes('rest')) why.push('It hurts even at rest');
  if (pain >= 5) why.push(`Pain ${pain}/10 is too much to run through`);
  const red = why.length > 0;
  const amber = !red && (pain >= 3 || kinds.includes('sharp'));
  if (amber) why.push(kinds.includes('sharp') ? 'Sharp pain is a warning, even when it is mild' : `Pain ${pain}/10: rest a day or two, or keep runs short and easy`);
  if (!red && !amber) why.push('Mild and tight: an easy run is fine if it eases as you warm up', 'Stop if it gets worse while you run');
  const level = red ? 'red' : amber ? 'amber' : 'green';
  return {
    level, why: why.slice(0, 3),
    title: red ? (signs.includes('bone') ? 'Stop running, get it checked' : 'Don\u2019t run on it') : amber ? 'Rest it, or easy only' : 'An easy run is OK',
    days: red ? 3 : amber ? 2 : 0,
  };
}

/** Puts a new report on a niggle (or makes one): the newest pain and details win,
 *  and each day keeps one line in its log. Returns the niggle. */
export function recordPain(niggles, rep, today, makeId) {
  let n = rep.id ? niggles.find(q => q.id === rep.id) : null;
  if (!n) { n = { id: makeId(), date: today, resolved: false, log: [] }; niggles.push(n); }
  if (!n.log) n.log = n.pain != null ? [{ date: n.date, pain: n.pain, source: 'old' }] : [];
  for (const k of ['side', 'spot', 'part']) if (rep[k] !== undefined) n[k] = rep[k];
  n.where = rep.where || placeName(n.side, n.spot) || n.where || 'somewhere';
  n.pain = +rep.pain || 0;
  n.kinds = rep.kinds || []; n.whens = rep.whens || []; n.signs = rep.signs || [];
  n.type = n.signs.includes('bone') ? 'bone' : 'muscle';
  n.worse = n.whens.includes('worse');
  if (rep.note) n.note = rep.note;
  n.log = n.log.filter(e => e.date !== today).concat({ date: today, pain: n.pain, source: rep.source || '' });
  n.resolved = false;
  return n;
}

/** Marks the plan's sessions from `from` for `days` days as resting for niggle `id`
 *  (the sessions themselves, inside update()). An illness pause and done sessions stay
 *  as they are. Returns the ids changed. */
export function restSessions(plan, from, days, id) {
  const ids = [];
  if (!plan || days < 1) return ids;
  const d0 = new Date(from + 'T12:00'); d0.setDate(d0.getDate() + days - 1);
  const to = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
  for (const w of plan.weeks) for (const se of w.sessions) {
    if (se.done || se.date < from || se.date > to) continue;
    if (se.skipped && se.skipped !== true && se.skipped !== 'injured') continue;
    se.skipped = 'injured'; se.skipReason = 'injured'; se.niggleId = id; ids.push(se.id);
  }
  return ids;
}
