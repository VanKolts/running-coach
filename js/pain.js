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
// names for where it hurts, so the runner knows what to ask about. today: get help the
// same day. src: the page the entry was checked against (December 2026); no src means it
// is general knowledge that no NHS or physio page confirmed.
export const INJURIES = [
  { id: 'achilles-mid', name: 'Achilles tendinopathy', at: ['achilles:Middle', 'achilles:High, near the calf'], clues: ['morning', 'start', 'tight', 'ache'],
    what: 'The tendon is overloaded: sore and stiff on getting up or after resting, often easing as you move, then sore again after a run.', help: 'Do less, not nothing: no hills or fast running, and cycle or swim instead. Start gentle calf raises early and build up as pain allows. Full recovery can take months.', src: 'https://www.guysandstthomas.nhs.uk/health-information/achilles-tendinopathy' },
  { id: 'achilles-ins', name: 'Insertional Achilles tendinopathy', at: ['achilles:Low, at the heel', 'heel:Back of the heel'], clues: ['morning', 'start', 'ache'],
    what: 'Sore right at the back of the heel, where the tendon joins the bone.', help: 'Calf raises on flat ground. Dropping the heel below a step usually makes this kind worse.', src: 'https://www.leicspart.nhs.uk/wp-content/uploads/2026/08/LPT-CHSMSK22-Achilles-Tendinopathy.pdf' },
  { id: 'achilles-tear', name: 'Achilles tear', at: ['achilles'], clues: ['sharp', 'limp', 'swollen'], check: true, today: true,
    what: 'Sudden sharp pain, like being hit or kicked in the back of the leg, sometimes with a snap. Hard to push off or stand on your toes.', help: 'Don\u2019t walk on it. Go to an urgent treatment centre or A&E the same day.', src: 'https://www.cuh.nhs.uk/patient-information/achilles-tendon-rupture/' },
  { id: 'calf-strain', name: 'Calf strain', at: ['calf:Upper, the bulge', 'calf:Inside', 'calf:Outside', 'calf'], clues: ['sharp', 'worse'],
    what: 'A sudden pull in the calf during a run, often on faster bits or hills.', help: 'Rest it for the first few days, then walk, then build up calf raises. Run again once you can do nearly as many single-leg raises on that side as on the other.' },
  { id: 'soleus', name: 'Soleus strain (lower calf)', at: ['calf:Lower'], clues: ['tight', 'ache', 'worse'],
    what: 'The deeper calf muscle low down: tightness that builds over a run, often sorer with the knee bent.', help: 'Ease off long runs, then bent-knee calf raises. Test it with a long walk before you run.' },
  { id: 'dvt', name: 'Blood clot (rare)', at: ['calf'], clues: ['swollen', 'rest'], check: true, today: true,
    what: 'Throbbing pain and swelling in one calf, maybe warm or a different colour, without a run to explain it.', help: 'Not a running injury. Call 111 or get an urgent GP appointment today. With breathlessness or chest pain, call 999.', src: 'https://www.nhs.uk/conditions/deep-vein-thrombosis-dvt/' },
  { id: 'plantar', name: 'Plantar heel pain (plantar fasciitis)', at: ['heel:Under the heel', 'foot:Arch'], clues: ['morning', 'start', 'ache'],
    what: 'Under the heel or arch, worst on the first steps after sleeping or resting.', help: 'Rest it, ice it, wear cushioned shoes with arch support, and stretch the sole and heel gently. See a GP if it is no better in 2 weeks.', src: 'https://www.nhs.uk/conditions/plantar-fasciitis/' },
  { id: 'heel-stress', name: 'Heel bone stress fracture', at: ['heel'], clues: ['bone', 'worse', 'walk'], check: true,
    what: 'Squeezing the sides of the heel hurts, and it gets worse with every run.', help: 'Don\u2019t run on it until it is checked.' },
  { id: 'sever', name: 'Sever\u2019s (heel growth plate)', at: ['heel:Back of the heel', 'heel:Sides of the heel'], clues: ['ache', 'after'],
    what: 'Growth-plate pain at the back of the heel. Mostly ages 9 to 15, so unlikely at 17.', help: 'Less running and jumping until it settles.', src: 'https://www.cuh.nhs.uk/patient-information/severs-disease/' },
  { id: 'mtss', name: 'Shin splints (MTSS)', at: ['shin:Inside edge'], clues: ['start', 'ache', 'after'],
    what: 'Sore along a long stretch of the shin, usually the lower inside edge, rather than in one spot.', help: 'Stop the runs that hurt and swim or cycle instead, then build back slowly on softer ground. See a GP if it isn\u2019t improving.', src: 'https://www.nhs.uk/conditions/shin-splints/' },
  { id: 'tibia-stress', name: 'Shin bone stress fracture', at: ['shin:Front, on the bone', 'shin:Inside edge'], clues: ['bone', 'worse', 'walk', 'rest'], check: true,
    what: 'One spot on the bone you can point to with a finger, sore to press and when you hop.', help: 'Don\u2019t run on it until it is checked. Bone takes about 6 weeks or more to heal.', src: 'https://www.gloshospitals.nhs.uk/your-visit/patient-information-leaflets/caring-for-a-stress-fracture/' },
  { id: 'compartment', name: 'Exertional compartment syndrome', at: ['shin:Outside, the muscle', 'calf'], clues: ['burn', 'worse'],
    what: 'Tightness and pain that build during a run and go away when you rest, sometimes with numbness or pins and needles.', help: 'See a GP if it keeps happening. Sudden, severe pain that rest doesn\u2019t ease: go to A&E.', src: 'https://www.nhs.uk/conditions/compartment-syndrome/' },
  { id: 'fibula-stress', name: 'Fibula stress fracture', at: ['shin:Outside, the muscle', 'ankle:Outside bump'], clues: ['bone', 'worse'], check: true,
    what: 'The thin bone on the outside of the lower leg, about 4 to 7 cm above the ankle bump, sore in one spot.', help: 'Don\u2019t run on it until it is checked. X-rays can miss it early on.', src: 'https://pubmed.ncbi.nlm.nih.gov/37491891/' },
  { id: 'sprain', name: 'Ankle sprain', at: ['ankle:Outside bump', 'ankle'], clues: ['swollen', 'sharp', 'limp'],
    what: 'After rolling the ankle: pain and swelling around the outside bump.', help: 'Rest, ice, wrap and raise it for 2 to 3 days, then get it moving once it hurts less. Can\u2019t walk more than a few steps: call 111. Odd shape, numb, cold, or you heard a crack: A&E.', src: 'https://www.nhs.uk/conditions/sprains-and-strains/' },
  { id: 'peroneal', name: 'Peroneal tendinopathy', at: ['ankle:Outside bump', 'foot:Outside edge'], clues: ['ache', 'worse'],
    what: 'Tendons behind the outside ankle bump. Uneven ground and worn-out shoes make it worse.', help: 'Flat ground, shoes that aren\u2019t worn out, and ankle exercises on a flat floor, not on a step.', src: 'https://www.kentcht.nhs.uk/leaflet/peroneal-tendinopathy/' },
  { id: 'tib-post', name: 'Tibialis posterior tendinopathy', at: ['ankle:Inside bump', 'foot:Arch'], clues: ['ache', 'worse'],
    what: 'The inside of the ankle and lower leg, along into the arch.', help: 'Supportive shoes, not flat ones, and heel raises as it settles. See a physio or GP if the arch is flattening or it is no better in 6 to 12 weeks.', src: 'https://www.nhslanarkshire.scot.nhs.uk/services/physiotherapy-msk/posterior-tibialis-tendinopathy/' },
  { id: 'ext-tendon', name: 'Top-of-foot tendon pain', at: ['foot:Top', 'ankle:Front'], clues: ['ache', 'start'],
    what: 'Sore along the top of the foot, usually from doing too much. Tight shoes or laces make it worse.', help: 'Loosen or re-lace the shoes, and cut back for a while. Most settle within 3 months.', src: 'https://www.nhslanarkshire.scot.nhs.uk/services/physiotherapy-msk/extensor-tendinopathy/' },
  { id: 'meta-stress', name: 'Metatarsal stress fracture', at: ['foot:Top', 'foot:Ball', 'foot:Outside edge'], clues: ['bone', 'swollen', 'worse', 'walk'], check: true,
    what: 'One sore spot on a long bone of the foot, worse with weight on it, often with swelling.', help: 'Don\u2019t run on it until it is checked. Healing takes 6 weeks to 6 months.', src: 'https://www.uhsussex.nhs.uk/resources/stress-fracture-of-the-foot/' },
  { id: 'navicular', name: 'Navicular stress fracture', at: ['foot:Top', 'foot:Arch', 'ankle:Front'], clues: ['bone', 'worse', 'ache'], check: true,
    what: 'A vague ache on top of the midfoot, sometimes into the arch. It goes away quickly with rest and comes back with running, so it is easy to miss.', help: 'Stop running and get it checked. It usually needs about 6 weeks with no weight on it.', src: 'https://www.aafp.org/pubs/afp/issues/2003/0101/p85.html' },
  { id: 'neuroma', name: 'Morton\u2019s neuroma', at: ['foot:Ball', 'foot:Toes'], clues: ['burn', 'sharp'],
    what: 'Burning, shooting or tingling between the third and fourth toes, like a pebble in the shoe.', help: 'Wide, soft-soled shoes and less running. See a GP if it is no better in 2 weeks, or the toes are numb.', src: 'https://www.nhs.uk/conditions/mortons-neuroma/' },
  { id: 'toes', name: 'Blisters or a black toenail', at: ['foot:Toes'], clues: ['after'],
    what: 'Rubbing in the shoe, or a toe hitting the front of it.', help: 'A thumb\u2019s width of space in front of the toes, thicker sports socks that wick sweat (not cotton), and short nails. Hot, red or full of pus: call 111.', src: 'https://www.nhs.uk/conditions/blisters/' },
  { id: 'pfps', name: 'Runner\u2019s knee (patellofemoral pain)', at: ['knee:Kneecap', 'knee'], clues: ['walk', 'ache', 'after'],
    what: 'Around or behind the kneecap. Stairs, squatting, downhill running and sitting a long time make it worse.', help: 'Cut back what hurts while you build hip and thigh strength.', src: 'https://patient.info/bones-joints-muscles/knee-pain-patellofemoral-pain' },
  { id: 'patellar', name: 'Patellar tendinopathy', at: ['knee:Just below the kneecap'], clues: ['start', 'ache', 'walk'],
    what: 'The tendon just below the kneecap, sore on jumping, squatting and stairs.', help: 'Start with wall sits held for 30 to 45 seconds, then slow squats, and less jumping.', src: 'https://leedscommunityhealthcare.nhs.uk/our-services-a-z/musculoskeletal-msk/knee-problems/known-diagnosed-knee-problems/patella-tendonopathy' },
  { id: 'osgood', name: 'Osgood\u2013Schlatter', at: ['knee:Just below the kneecap'], clues: ['ache', 'after', 'swollen'],
    what: 'A sore bony bump below the kneecap. A growth problem, mostly 10 to 15, though the lump can stay.', help: 'Less jumping and kneeling. It usually settles once growing stops.', src: 'https://www.cuh.nhs.uk/patient-information/osgood-schlatter-disease/' },
  { id: 'quad-tendon', name: 'Quadriceps tendinopathy', at: ['knee:Above the kneecap', 'quad:Just above the knee'], clues: ['ache', 'start'],
    what: 'The tendon just above the kneecap.', help: 'Slow squats and wall sits, and less downhill.' },
  { id: 'itbs', name: 'IT band syndrome', at: ['knee:Outside', 'itb:Lower, just above the knee', 'itb'], clues: ['worse', 'sharp'],
    what: 'Outside of the knee, coming on during or after a run and sooner each time, worse downhill.', help: 'Less downhill and shorter strides, plus hip strength. Run again once the strength work is pain-free.', src: 'https://www.aafp.org/pubs/afp/issues/2005/0415/p1545.html' },
  { id: 'pes', name: 'Inside-knee tendon pain (pes anserine)', at: ['knee:Inside'], clues: ['ache', 'walk'],
    what: 'On the inside of the leg, 5 to 7 cm below the knee joint, sore on stairs and getting out of a chair.', help: 'Cut back what hurts, ice it, and sleep with a pillow between the knees. Most settle in 6 to 8 weeks.', src: 'https://orthoinfo.aaos.org/en/diseases--conditions/pes-anserine-knee-tendon-bursitis' },
  { id: 'meniscus', name: 'Meniscus or ligament injury', at: ['knee:Inside', 'knee:Outside', 'bknee'], clues: ['swollen', 'sharp', 'limp'], check: true,
    what: 'After a twist: swelling, the knee catching or locking, or giving way.', help: 'Don\u2019t run on it. If it locks, gives way, swells badly or can\u2019t take your weight, call 111 now.', src: 'https://www.nhs.uk/conditions/knee-pain/' },
  { id: 'bakers', name: 'Baker\u2019s cyst', at: ['bknee:A lump or swelling'], clues: ['swollen', 'tight'],
    what: 'A soft lump behind the knee. In adults it usually follows another knee problem.', help: 'See a GP about any lump. Leg suddenly more swollen or sore, or warm or a different colour: call 111 the same day.', src: 'https://www.nhs.uk/conditions/bakers-cyst/' },
  { id: 'popliteus', name: 'Back-of-knee tendon pain', at: ['bknee:Outside', 'bknee:Middle', 'bknee:Inside'], clues: ['ache', 'worse'],
    what: 'The outer back of the knee, coming on as a run gets longer, worst downhill. Not common.', help: 'Less downhill, then thigh strength work.', src: 'https://pubmed.ncbi.nlm.nih.gov/848633' },
  { id: 'quad-strain', name: 'Thigh muscle strain', at: ['quad:Middle', 'quad:Top, near the hip', 'quad'], clues: ['sharp'],
    what: 'A sudden pull in the front of the thigh, often sprinting or kicking.', help: 'Easy days, then gradual strength work before fast running.' },
  { id: 'ham-strain', name: 'Hamstring strain', at: ['ham:Middle', 'ham:Low, near the knee', 'ham'], clues: ['sharp', 'worse'],
    what: 'Sudden sharp pain at the back of the thigh, maybe with a pop, then soreness and bruising.', help: 'Rest, ice and raise it for 2 to 3 days, then get it moving once it hurts less. Build strength before fast running. Hurts to walk, or swelling badly: call 111.', src: 'https://www.nhs.uk/conditions/hamstring-injury/' },
  { id: 'high-ham', name: 'High hamstring tendinopathy', at: ['ham:High, near the sit bone', 'glute:Sit bone, low down'], clues: ['ache', 'start'],
    what: 'Deep at the sit bone, worse sitting or after a run. Common in distance runners.', help: 'Sit on something soft, go easy on hamstring stretches, and do slow strength work.', src: 'https://www.cht.nhs.uk/services/clinical-services/physiotherapy-outpatients/hip/proximal-hamstring-tendinopathy' },
  { id: 'deep-glute', name: 'Deep buttock pain (piriformis)', at: ['glute:Middle of the buttock', 'glute:Deep, near the spine', 'hip:Back'], clues: ['ache', 'tight'],
    what: 'A dull ache in the buttock, sometimes tingling down the back of the thigh, worse on a hard chair.', help: 'Rest from what sets it off, then gentle flexibility and glute strength. See a GP if the tingling or numbness stays.', src: 'https://medlineplus.gov/ency/patientinstructions/000776.htm' },
  { id: 'glute-tendon', name: 'Outer hip tendon pain (gluteal tendinopathy)', at: ['hip:Side', 'itb:Upper, near the hip'], clues: ['ache', 'walk'],
    what: 'On the bony point of the outer hip, sore lying on your side, on stairs and on one leg.', help: 'Don\u2019t sit cross-legged or stand with a hip pushed out. Do bridges and sit-to-stands, not clams or side-lying leg lifts, which press on the sore tendon.', src: 'https://cuh.nhs.uk/patient-information/gluteal-tendinopathy/' },
  { id: 'hip-flexor', name: 'Hip flexor strain', at: ['hip:Front', 'groin:Deep in the hip crease', 'quad:Top, near the hip'], clues: ['sharp', 'ache'],
    what: 'Front of the hip, sore when lifting the knee: hills, sprints, getting into a car.', help: 'Easy days, then gentle strength work.' },
  { id: 'fnsf', name: 'Hip bone stress fracture (femoral neck)', at: ['groin:Deep in the hip crease', 'hip:Front', 'groin'], clues: ['worse', 'rest', 'limp', 'bone'], check: true, today: true,
    what: 'A deep ache in the groin or front of the hip that gets worse with each run or with weight on it. Rare, but serious.', help: 'Stop running and keep your weight off that leg. Get urgent help today: call 111 or go to an urgent treatment centre.', src: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6226070' },
  { id: 'sufe', name: 'Slipped hip growth plate', at: ['groin:Deep in the hip crease', 'hip:Front'], clues: ['limp'], check: true, today: true,
    what: 'Hip, groin or knee pain with a limp in a growing teenager. Mostly 11 to 15, so unlikely at 17, but it can\u2019t wait.', help: 'Don\u2019t walk on it. Get it seen today.', src: 'https://patient.info/bones-joints-muscles/hip-problems/slipped-capital-femoral-epiphysis' },
  { id: 'hip-joint', name: 'Hip joint pinching (impingement or labrum)', at: ['groin:Deep in the hip crease', 'hip:Front'], clues: ['sharp', 'walk'],
    what: 'Pain or pinching in the groin with certain movements, such as getting in and out of a car, or after standing or sitting a long time.', help: 'Avoid the positions that pinch, and see a physio or GP if it keeps coming back.', src: 'https://mpft.nhs.uk/services/msk/self-help/hip/hip-impingement-fai' },
  { id: 'adductor', name: 'Inner thigh (adductor) strain', at: ['groin:Inner thigh muscle', 'groin'], clues: ['sharp', 'tight'],
    what: 'Inside the thigh near the groin, often after a sudden change of direction.', help: 'Rest it first, then build strength slowly. It often takes 4 to 6 weeks.', src: 'https://patient.info/bones-joints-muscles/sports-injuries/pulled-groin' },
  { id: 'pubic', name: 'Pubic bone stress', at: ['groin:Pubic bone, in the middle'], clues: ['worse', 'walk', 'bone'], check: true,
    what: 'An ache and tenderness on the bone in the middle at the front, building up with running or kicking.', help: 'Rest from running, and see a GP or physio if it lasts more than a few days. It can take 3 to 6 months.', src: 'https://my.clevelandclinic.org/health/diseases/24610-osteitis-pubis' },
  { id: 'back-strain', name: 'Lower back strain', at: ['back'], clues: ['tight', 'ache'],
    what: 'A stiff, achy lower back.', help: 'Keep moving and doing normal things. Weakness, numbness or tingling in both legs, numbness between the legs, or trouble peeing: go to A&E.', src: 'https://www.nhs.uk/conditions/back-pain/' },
  { id: 'si', name: 'Sacroiliac joint pain', at: ['glute:Deep, near the spine', 'back'], clues: ['ache', 'walk'],
    what: 'Low back or buttock pain, usually on one side.', help: 'Glute and core strength, such as bridges.', src: 'https://www.health.harvard.edu/bones-and-joints/sacroiliac-joint-pain-causes-symptoms-and-exercises-that-help' },
  { id: 'stitch', name: 'Stitch', at: ['side'], clues: ['sharp'],
    what: 'Sharp pain in the side during a run. Nobody is sure exactly why it happens.', help: 'Slow down, breathe deeply and press on the spot. No big meals or lots of sugary drink in the 2 hours before.', src: 'https://pubmed.ncbi.nlm.nih.gov/25178498/' },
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
