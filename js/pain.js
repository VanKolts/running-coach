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
// (Old niggles keep the part words they were saved with, so only add to these.)
export const PARTS = {
  knee: ['Kneecap', 'Just below the kneecap', 'Above the kneecap', 'Inside', 'Outside'], shin: ['Front, on the bone', 'Inside edge', 'Outside, the muscle'],
  ankle: ['Front', 'Inside bump', 'Outside bump'], foot: ['Top', 'Arch', 'Ball', 'Toes', 'Outside edge'], calf: ['Upper, the bulge', 'Lower', 'Inside', 'Outside'],
  achilles: ['Low, at the heel', 'Middle', 'High, near the calf'], heel: ['Back of the heel', 'Under the heel', 'Sides of the heel'], hip: ['Front', 'Side', 'Back'],
  groin: ['Inner thigh muscle', 'Deep in the hip crease', 'Pubic bone, in the middle'], quad: ['Top, near the hip', 'Middle', 'Just above the knee'],
  itb: ['Upper, near the hip', 'Middle', 'Lower, just above the knee'], glute: ['Middle of the buttock', 'Sit bone, low down', 'Deep, near the spine'],
  ham: ['High, near the sit bone', 'Middle', 'Low, near the knee'], bknee: ['Middle', 'Inside', 'Outside', 'A lump or swelling'],
};

// What each spot on the leg covers, shown when it is tapped.
export const SPOT_HELP = {
  groin: 'Where the thigh meets the body at the front and inside: the inner-thigh muscles, the hip joint deep in the crease, and the pubic bone.',
  hip: 'The bony point on the outside of the hip, the front of the hip where it bends, and just behind it.',
  quad: 'The big muscle on the front of the thigh, from the hip down to just above the kneecap.',
  itb: 'The tough band down the outside of the thigh, from the hip to just past the knee.',
  knee: 'The kneecap, the tendons just above and below it, and the joint either side.',
  shin: 'The front of the lower leg: the shin bone, and the muscles along its inside and outside edges.',
  ankle: 'The ankle joint and the bony bump on either side.',
  foot: 'From the ankle to the toes: the top, the arch, the ball, the toes and the outside edge.',
  glute: 'The buttock muscles, down to the sit bone you sit on.',
  ham: 'The back of the thigh, from the sit bone down to the back of the knee.',
  bknee: 'The hollow at the back of the knee.',
  calf: 'The muscle at the back of the lower leg, from below the knee down to where it narrows.',
  achilles: 'The thick cord at the back of the ankle, from where the calf narrows down to the back of the heel bone, about 15 cm long. Pinch it gently between finger and thumb: if that is the sore spot, it is the Achilles.',
  heel: 'The heel bone itself: the back of it, its sides, and underneath where it takes your weight.',
  back: 'The lower back, above the buttocks.',
  side: 'A stitch, or pain in the stomach or side while running.',
};

// Common running injuries, by where they hurt. at: 'spot' or 'spot:part' (a PARTS word).
// clues: how it usually behaves (WHENS, KINDS or SIGNS keys), which make it more likely.
// check: don't run until a physio or GP has seen it. Never a diagnosis: the most likely
// names for where it hurts, so the runner knows what to ask about.
export const INJURIES = [
  { id: 'achilles-mid', name: 'Achilles tendinopathy', at: ['achilles:Middle', 'achilles:High, near the calf'], clues: ['morning', 'start', 'tight', 'ache'],
    what: 'The tendon is overloaded: stiff first thing and at the start of a run, often easing once warm, then sore again later.', help: 'A few days off or easy, no hills or fast running. Once it is calmer, slow calf raises, a few more each week, as long as the pain stays mild.' },
  { id: 'achilles-ins', name: 'Insertional Achilles tendinopathy', at: ['achilles:Low, at the heel', 'heel:Back of the heel'], clues: ['morning', 'start', 'ache'],
    what: 'Where the tendon joins the heel bone. Shoes that press on the back of the heel make it worse.', help: 'Calf raises on flat ground, not off a step, and no calf stretches that drop the heel. Avoid hills.' },
  { id: 'achilles-tear', name: 'Achilles tear', at: ['achilles'], clues: ['sharp', 'limp', 'swollen'], check: true,
    what: 'A sudden snap or kick in the back of the ankle, then a weak push-off.', help: 'Stop and get it seen the same day.' },
  { id: 'calf-strain', name: 'Calf strain', at: ['calf:Upper, the bulge', 'calf:Inside', 'calf:Outside', 'calf'], clues: ['sharp', 'worse'],
    what: 'A sudden pull in the calf during a run, often on faster bits or hills.', help: 'A few easy days, then calf raises and walking before running. Come back slowly.' },
  { id: 'soleus', name: 'Soleus strain (lower calf)', at: ['calf:Lower'], clues: ['tight', 'ache', 'worse'],
    what: 'The deeper calf muscle low down: tightness that builds over a run rather than a sudden pull.', help: 'Bent-knee calf raises. Ease off long runs until it is quiet.' },
  { id: 'dvt', name: 'Blood clot (rare)', at: ['calf'], clues: ['swollen', 'rest'], check: true,
    what: 'One calf swollen, warm and sore without a run to explain it.', help: 'Not a running injury. Get medical help the same day.' },
  { id: 'plantar', name: 'Plantar heel pain (plantar fasciitis)', at: ['heel:Under the heel', 'foot:Arch'], clues: ['morning', 'start', 'ache'],
    what: 'Under the heel or arch, worst on the first steps in the morning or after sitting.', help: 'Calf raises with the toes on a rolled towel, and supportive shoes. It settles slowly, over weeks.' },
  { id: 'heel-stress', name: 'Heel bone stress fracture', at: ['heel'], clues: ['bone', 'worse', 'walk'], check: true,
    what: 'Squeezing the sides of the heel hurts, and it gets worse with every run.', help: 'Don\u2019t run on it until it is checked.' },
  { id: 'sever', name: 'Sever\u2019s (heel growth plate)', at: ['heel:Back of the heel', 'heel:Sides of the heel'], clues: ['ache', 'after'],
    what: 'Growth-plate pain at the back of the heel. Mostly ages 8 to 14, so unlikely at 17.', help: 'Less running and jumping until it settles.' },
  { id: 'mtss', name: 'Shin splints (MTSS)', at: ['shin:Inside edge'], clues: ['start', 'ache', 'after'],
    what: 'Along the lower inside edge of the shin, over a long stretch, often easing as you warm up.', help: 'Cut how far you run for a while, run on softer ground, and build calf strength.' },
  { id: 'tibia-stress', name: 'Shin bone stress fracture', at: ['shin:Front, on the bone', 'shin:Inside edge'], clues: ['bone', 'worse', 'walk', 'rest'], check: true,
    what: 'One spot on the bone you can point to with a finger, sore to press and when you hop.', help: 'Don\u2019t run on it until it is checked. It needs weeks off running, not days.' },
  { id: 'compartment', name: 'Exertional compartment syndrome', at: ['shin:Outside, the muscle', 'calf'], clues: ['burn', 'worse'],
    what: 'Tight, burning pressure that builds at the same point in every run and fades within minutes of stopping. Sometimes the foot goes numb.', help: 'Get it checked if it keeps happening, or if the foot goes numb or floppy.' },
  { id: 'fibula-stress', name: 'Fibula stress fracture', at: ['shin:Outside, the muscle', 'ankle:Outside bump'], clues: ['bone', 'worse'], check: true,
    what: 'The thin bone on the outside of the lower leg, a few fingers above the ankle, sore in one spot.', help: 'Don\u2019t run on it until it is checked.' },
  { id: 'sprain', name: 'Ankle sprain', at: ['ankle:Outside bump', 'ankle'], clues: ['swollen', 'sharp', 'limp'],
    what: 'After rolling the ankle: pain and swelling around the outside bump.', help: 'Keep it moving gently, then balance work on one leg. Can\u2019t walk four steps, or the bone itself hurts: get it X-rayed.' },
  { id: 'peroneal', name: 'Peroneal tendinopathy', at: ['ankle:Outside bump', 'foot:Outside edge'], clues: ['ache', 'worse'],
    what: 'Tendons running behind the outside ankle bump to the outside of the foot. Cambered roads make it worse.', help: 'Run on flat ground, and add ankle strength work with a band.' },
  { id: 'tib-post', name: 'Tibialis posterior tendinopathy', at: ['ankle:Inside bump', 'foot:Arch'], clues: ['ache', 'worse'],
    what: 'Behind and below the inside ankle bump, along into the arch.', help: 'Calf raises squeezing a ball between the heels, and supportive shoes. Get it checked if the arch is flattening.' },
  { id: 'ext-tendon', name: 'Top-of-foot tendon pain', at: ['foot:Top', 'ankle:Front'], clues: ['ache', 'start'],
    what: 'Often from laces tied too tight over the top of the foot.', help: 'Loosen or re-lace the shoes to skip the sore spot.' },
  { id: 'meta-stress', name: 'Metatarsal stress fracture', at: ['foot:Top', 'foot:Ball', 'foot:Outside edge'], clues: ['bone', 'swollen', 'worse', 'walk'], check: true,
    what: 'One sore spot on a long bone of the foot, often with some swelling on top.', help: 'Don\u2019t run on it until it is checked.' },
  { id: 'navicular', name: 'Navicular stress fracture', at: ['foot:Top', 'foot:Arch', 'ankle:Front'], clues: ['bone', 'worse', 'ache'], check: true,
    what: 'A vague ache on the top inner part of the midfoot that keeps coming back. Easy to miss.', help: 'Get it checked: it needs proper rest to heal.' },
  { id: 'neuroma', name: 'Morton\u2019s neuroma', at: ['foot:Ball', 'foot:Toes'], clues: ['burn', 'sharp'],
    what: 'Burning or tingling between the third and fourth toes, like standing on a pebble.', help: 'Wider shoes. Gets better when the shoe is off.' },
  { id: 'toes', name: 'Blisters or a black toenail', at: ['foot:Toes'], clues: ['after'],
    what: 'Rubbing in the shoe, or a toe hitting the front of it.', help: 'Shoes half a size up, thinner socks without seams, and trim the nails short.' },
  { id: 'pfps', name: 'Runner\u2019s knee (patellofemoral pain)', at: ['knee:Kneecap', 'knee'], clues: ['walk', 'ache', 'after'],
    what: 'Around or behind the kneecap. Stairs, squatting, downhill running and sitting a long time make it worse.', help: 'Hip and thigh strength work, and less downhill. Cutting back a bit while you get stronger usually works better than stopping completely.' },
  { id: 'patellar', name: 'Patellar tendinopathy', at: ['knee:Just below the kneecap'], clues: ['start', 'ache', 'walk'],
    what: 'The tendon just below the kneecap, sore on jumping, stairs and the start of a run.', help: 'Slow, heavy single-leg squats or wall sits, and less jumping.' },
  { id: 'osgood', name: 'Osgood\u2013Schlatter', at: ['knee:Just below the kneecap'], clues: ['ache', 'after', 'swollen'],
    what: 'A sore bony bump below the kneecap. A growth problem, mostly 10 to 15, though the bump can stay sore later.', help: 'Less jumping and kneeling. It settles once growing stops.' },
  { id: 'quad-tendon', name: 'Quadriceps tendinopathy', at: ['knee:Above the kneecap', 'quad:Just above the knee'], clues: ['ache', 'start'],
    what: 'The tendon just above the kneecap.', help: 'Slow squats and wall sits, and less downhill.' },
  { id: 'itbs', name: 'IT band syndrome', at: ['knee:Outside', 'itb:Lower, just above the knee', 'itb'], clues: ['worse', 'sharp'],
    what: 'Outside of the knee, coming on at about the same distance each run, worse downhill.', help: 'Hip strength (side planks, side-lying leg lifts), shorter strides, less downhill.' },
  { id: 'pes', name: 'Inside-knee tendon pain (pes anserine)', at: ['knee:Inside'], clues: ['ache', 'walk'],
    what: 'Just below the inside of the knee joint, sore on stairs and when the knees touch in bed.', help: 'Hip and thigh strength, and a pillow between the knees at night.' },
  { id: 'meniscus', name: 'Meniscus or ligament injury', at: ['knee:Inside', 'knee:Outside', 'bknee'], clues: ['swollen', 'sharp', 'limp'], check: true,
    what: 'After a twist: swelling, the knee catching or locking, or giving way.', help: 'Get it checked before running again.' },
  { id: 'bakers', name: 'Baker\u2019s cyst', at: ['bknee:A lump or swelling'], clues: ['swollen', 'tight'],
    what: 'A soft swelling behind the knee, usually because something in the knee is irritated.', help: 'Get it checked, especially if the calf also swells.' },
  { id: 'popliteus', name: 'Back-of-knee tendon pain', at: ['bknee:Outside', 'bknee:Middle', 'bknee:Inside'], clues: ['ache', 'worse'],
    what: 'The popliteus or the hamstring tendons behind the knee, often worse running downhill.', help: 'Less downhill for a while, and hamstring strength work.' },
  { id: 'quad-strain', name: 'Thigh muscle strain', at: ['quad:Middle', 'quad:Top, near the hip', 'quad'], clues: ['sharp'],
    what: 'A sudden pull in the front of the thigh, often sprinting or kicking.', help: 'Easy days, then gradual strength work before fast running.' },
  { id: 'ham-strain', name: 'Hamstring strain', at: ['ham:Middle', 'ham:Low, near the knee', 'ham'], clues: ['sharp', 'worse'],
    what: 'A sudden pull at the back of the thigh, usually during fast running.', help: 'No fast running until it is pain-free, plus hamstring strength work such as bridges.' },
  { id: 'high-ham', name: 'High hamstring tendinopathy', at: ['ham:High, near the sit bone', 'glute:Sit bone, low down'], clues: ['ache', 'start'],
    what: 'Deep at the sit bone: sitting for a long time, uphill and fast running hurt.', help: 'Sit on a cushion, avoid deep hamstring stretches, and do slow strength work.' },
  { id: 'deep-glute', name: 'Deep buttock pain (piriformis)', at: ['glute:Middle of the buttock', 'glute:Deep, near the spine', 'hip:Back'], clues: ['ache', 'tight'],
    what: 'A deep ache in the buttock, sometimes spreading down the back of the thigh.', help: 'Glute strength work. Numbness or tingling down the leg: get it checked.' },
  { id: 'glute-tendon', name: 'Outer hip tendon pain (gluteal tendinopathy)', at: ['hip:Side', 'itb:Upper, near the hip'], clues: ['ache', 'walk'],
    what: 'On the bony point of the outer hip, sore lying on that side and on stairs.', help: 'Don\u2019t sit cross-legged or stand on one hip. Side-lying strength work, built up slowly.' },
  { id: 'hip-flexor', name: 'Hip flexor strain', at: ['hip:Front', 'groin:Deep in the hip crease', 'quad:Top, near the hip'], clues: ['sharp', 'ache'],
    what: 'Front of the hip, sore when lifting the knee: hills, sprints, getting into a car.', help: 'Easy days, then gentle strength work.' },
  { id: 'fnsf', name: 'Hip bone stress fracture (femoral neck)', at: ['groin:Deep in the hip crease', 'hip:Front', 'groin'], clues: ['worse', 'rest', 'limp', 'bone'], check: true,
    what: 'A deep groin ache that worsens with each run and can hurt at night. Rare, but serious if run on.', help: 'Stop running and see a GP straight away.' },
  { id: 'hip-joint', name: 'Hip joint pinching (impingement or labrum)', at: ['groin:Deep in the hip crease', 'hip:Front'], clues: ['sharp', 'walk'],
    what: 'A sharp pinch deep in the hip crease when sitting low, squatting or twisting, sometimes clicking.', help: 'Get it checked if it keeps coming back.' },
  { id: 'adductor', name: 'Inner thigh (adductor) strain', at: ['groin:Inner thigh muscle', 'groin'], clues: ['sharp', 'tight'],
    what: 'Inside the thigh near the groin, often after a sudden change of direction.', help: 'Easy days, then side-lying squeezes with a ball between the knees.' },
  { id: 'pubic', name: 'Pubic bone stress', at: ['groin:Pubic bone, in the middle'], clues: ['worse', 'walk', 'bone'], check: true,
    what: 'Pain on the bone in the middle at the front, sometimes on both sides.', help: 'Rest it, and get it checked if it lasts more than a few days.' },
  { id: 'back-strain', name: 'Lower back strain', at: ['back'], clues: ['tight', 'ache'],
    what: 'A stiff, achy lower back, often after a long run or lifting.', help: 'Keep moving gently, and core work. Numbness, tingling down the leg or weakness: get it checked.' },
  { id: 'si', name: 'Sacroiliac joint pain', at: ['glute:Deep, near the spine', 'back'], clues: ['ache', 'walk'],
    what: 'Low down, just to one side of the spine, at the dimple above the buttock.', help: 'Glute and core strength.' },
  { id: 'stitch', name: 'Stitch', at: ['side'], clues: ['sharp'],
    what: 'Sharp pain under the ribs during a run, often after eating or drinking a lot.', help: 'Leave two hours after a big meal, sip don\u2019t gulp, breathe out slowly and press on the spot.' },
];

// Signs that make a serious injury worth naming.
const WARNING = ['bone', 'swollen', 'limp', 'worse', 'rest', 'sharp'];

/** The injuries usually felt at this spot (and part), with the best match first.
 *  strict: leave out the serious ones unless a warning sign points to them, so a mild
 *  niggle isn't met with a tear or a fracture. Returns [{ ...injury, score }], at most `max`. */
export function likelyInjuries(p = {}, max = 3, { strict = false } = {}) {
  if (!p.spot) return [];
  const have = new Set([...(p.kinds || []), ...(p.whens || []), ...(p.signs || [])]);
  const all = INJURIES.map(inj => {
    let place = 0;
    for (const a of inj.at) {
      const [sp, part] = a.split(':');
      if (sp !== p.spot) continue;
      place = Math.max(place, !part ? 2 : !p.part ? 2 : part === p.part ? 3 : 0);
    }
    if (!place) return null;
    const clues = inj.clues.filter(c => have.has(c)).length;
    // A sore spot on the bone puts the stress fractures first.
    const bone = have.has('bone') && inj.check && inj.clues.includes('bone') ? 3 : 0;
    return { ...inj, score: place * 2 + clues + bone };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  const calm = strict ? all.filter(i => !i.check || i.clues.some(c => WARNING.includes(c) && have.has(c))) : all;
  return (calm.length ? calm : all).slice(0, max);
}

/** Every injury listed for a spot, for "Common here". */
export const injuriesAt = spot => INJURIES.filter(i => i.at.some(a => a.split(':')[0] === spot));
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
  // Where the usual causes are all in the bone (the front of the shin), even mild pain isn't a go-ahead.
  const here = p.part ? likelyInjuries({ spot: p.spot, part: p.part }, 9) : [];
  const boneSpot = here.length > 0 && here.every(i => i.check);
  const amber = !red && (pain >= 3 || kinds.includes('sharp') || boneSpot);
  if (amber && boneSpot) why.push('Pain here can come from the bone. Press along it with one finger: if one spot is sore, stop and get it checked');
  if (amber && (pain >= 3 || kinds.includes('sharp'))) why.push(kinds.includes('sharp') ? 'Sharp pain is a warning, even when it is mild' : `Pain ${pain}/10: rest a day or two, or keep runs short and easy`);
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
