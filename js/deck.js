// A small running-science deck: one idea per card, written to be learnt, not skimmed.
// Tags link a card to the kind of run it explains, so the run summary can show the
// right one. Exported as a tab-separated file that Anki imports (front, back, tags).

export const DECK = [
  ['Why are most of your runs easy?', 'Easy running builds the heart, blood supply, tendons and bones with little fatigue, so you can do a lot of it. Most improvement comes from the volume of easy running.', 'easy'],
  ['How do you know a run is easy enough?', 'You can talk in full sentences. Heart rate in zone 2. If you can only say a few words, slow down.', 'easy'],
  ['What is aerobic decoupling?', 'How much heart rate rises against pace in the second half of a steady run. Under 5% means good endurance.', 'long'],
  ['Why start a long run slower than feels necessary?', 'Fatigue builds over time. A slow start keeps heart rate down, saves glycogen and lets you finish strong.', 'long'],
  ['How much can the long run grow?', 'About 10% over your longest run in the last 30 days. Bigger single jumps raised injury rates by about half (Frandsen 2025).', 'long'],
  ['When should you take fuel on a long run?', 'For runs over about 75 minutes: water every 15–20 min and some carbohydrate every 30–45 min after the first 45. Practise race-day fuel on long runs.', 'long'],
  ['What does threshold (tempo) pace train?', 'Your lactate threshold: the fastest pace you can hold before fatigue builds quickly. The main driver for 10K to half marathon.', 'threshold'],
  ['How should tempo pace feel?', '"Comfortably hard", about 7/10: a few words, not sentences. It is the session people most often run too fast.', 'threshold'],
  ['What do intervals train?', 'VO2max, the size of your engine: the most oxygen you can use. Reps of about 2–5 minutes at 3K–5K effort.', 'interval'],
  ['What is the key to a good interval session?', 'Every rep at the same speed. If the last rep is much slower than the first, the first ones were too fast.', 'interval'],
  ['What are strides for?', '20-second relaxed pick-ups to about 90% speed. They improve form, leg speed and economy with almost no fatigue.', 'easy_strides'],
  ['What is VDOT?', 'A fitness score from a race or time trial (Daniels–Gilbert). It sets your training paces and predicts other race times.', 'tt'],
  ['How should you pace a 5K time trial?', 'Even pace: hold back for the first 4 km, then go. Starting too fast costs more time than it saves.', 'tt'],
  ['What is critical speed?', 'Roughly the fastest pace you can sustain for a long time. Above it you use up a limited reserve, D′, and must slow down.', 'tt'],
  ['What does the Riegel formula say?', 'Time grows with distance to the power 1.06: T2 = T1 × (D2/D1)^1.06. A personal exponent above that means endurance is your gap.', 'tt'],
  ['Why do strength sessions matter for runners?', 'Strength training cut sports injuries by about a third in trials, and more with more sessions (Lauersen 2018). It also improves running economy after about 10 weeks.', 'strength'],
  ['How heavy should strength work be?', 'Finish each set with 2–3 reps left in the tank. Technique first; add load in small steps.', 'strength'],
  ['Does stretching before running prevent injury?', 'No: in a big review its effect on injury was about zero (relative risk 0.96). Keep mobility for comfort, not protection.', 'strength'],
  ['What is the difference between soreness and warning pain?', 'Soreness: dull, both sides, 12–48 h after hard work, eases as you move. Warning pain: sharp, one spot, one side, worse while running or there the next morning.', 'any'],
  ['What is the bone-pain rule?', 'Pain at one spot on a bone that hurts to press or to hop on, lasting more than a few days: stop running and see a GP or physio. Early bone stress heals fast.', 'any'],
  ['What is the neck check?', 'Above the neck (nose, throat): an easy, shorter run is fine. Below the neck (fever, chest, aches): no running until a day after the fever has gone.', 'any'],
  ['How much sleep does a teenage runner need?', '8–10 hours. Short sleep slows recovery more than most training mistakes.', 'any'],
  ['Why does a hard week need an easy week after it?', 'Fitness arrives during recovery. Without lighter weeks, fatigue piles up faster than fitness.', 'any'],
  ['How big a jump in weekly load is risky?', 'More than about 20% on the week before, or 30% over two weeks. A guide, not a prediction.', 'any'],
  ['What does resting heart rate tell you?', 'A rise of 5 bpm or more over your normal for several days often means illness, poor sleep or too much load.', 'any'],
  ['Why compare HRV only with your own normal?', 'HRV varies hugely between people. Only a change against your own range means something, and a weekly average is better than one night.', 'any'],
  ['What does a taper do?', 'Cuts volume by about 40–60% over the last 2 weeks while keeping some race-pace work. You arrive rested without losing fitness.', 'race'],
  ['Why do you feel sluggish in a taper?', 'Your body is repairing and storing fuel. Heavy legs in taper week are normal and usually gone by race day.', 'race'],
  ['How should you start a half marathon?', '5–10 s/km slower than goal pace for the first few km. The first half should feel easy.', 'race'],
  ['What is "nothing new on race day"?', 'Same shoes, kit, breakfast and gels as on your long runs. Race day is not the day to test anything.', 'race'],
  ['Why does a headwind cost more than a tailwind gives back?', 'Air resistance grows with the square of your speed relative to the air. Into the wind you lose more than you gain with it behind you.', 'any'],
  ['How much does running uphill cost?', 'Roughly 10–12 seconds per km for each 1% of gradient at easy pace. Run hills by effort, not pace.', 'hills'],
  ['What is cadence?', 'Steps per minute. A 5–10% higher cadence lowers impact forces, but no trial shows a cadence target prevents injury.', 'any'],
  ['What is the 80/20 idea?', 'About 80% of running time easy. Both pyramidal and polarised training beat lots of moderate running; the main thing is easy days staying easy.', 'easy'],
  ['Why does heat slow you down?', 'Blood goes to the skin to cool you, so less goes to the muscles. Above about 16 °C feels-like, run by effort, not pace.', 'any'],
  ['What is cardiac drift?', 'Heart rate creeping up over a long run at the same pace, from heat, dehydration and fatigue. It shrinks as aerobic fitness grows.', 'long'],
  ['What is RPE?', 'Rating of perceived exertion, 1–10. It catches heat, hills, tired legs and stress that heart rate misses.', 'any'],
  ['What is a fartlek?', 'Swedish for "speed play": unstructured faster bits within an easy run, by feel, not pace.', 'fartlek'],
  ['Why get vitamin D in winter?', 'In the UK from October to early March sunlight is too weak to make enough. 10 µg a day supports bones and muscles.', 'any'],
  ['What are signs of not eating enough for training?', 'Unusual tiredness, getting ill often, unexplained weight loss, recurring bone pain, low libido. Two or more: see a GP.', 'any'],
];

export const cardFor = (type, seed = 0) => {
  const t = type === 'long_rp' ? 'long' : type === 'race' || type === 'shakeout' ? 'race' : type;
  const xs = DECK.filter(c => c[2] === t);
  const pool = xs.length ? xs : DECK.filter(c => c[2] === 'any');
  return pool[Math.abs(seed) % pool.length];
};

export const ankiText = () => '#separator:tab\n#html:false\n#tags column:3\n' + DECK.map(([f, b, t]) => [f, b, 'running ' + t].map(x => x.replace(/\t/g, ' ')).join('\t')).join('\n') + '\n';
