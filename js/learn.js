// Learn: the in-app handbook. Plain data; rendered by js/views/learn.js.
// Body markup: "- " bullets, **bold**, "## " subheadings, blank line = paragraph break.

export const LEARN = [
  // ───────────── Start here ─────────────
  {
    id: 'how-plan-works',
    title: 'How the app builds your plan',
    group: 'Start here',
    summary: 'Four phases, a lighter week every fourth week, and rules that cap how fast load can rise.',
    body: `Your plan is built from rules, not guesses. It starts from your goal distance, your date, your current weekly distance and a recent time trial.

## The four phases

- **Base:** mostly easy running, strides and a gentle long run. This builds the habit and the tendons.
- **Build:** the long run grows and one hard session a week is added (tempo or intervals).
- **Specific:** sessions start to look like your race: race-pace blocks inside long runs, intervals near race effort.
- **Taper:** the last 1–2 weeks cut volume by about half but keep a little intensity so you arrive fresh.

## The safety rules

- **Every fourth week is lighter.** Volume drops by roughly a quarter so your body can absorb the previous three weeks.
- **The long run grows by no more than 10% of the longest run you did in the last 30 days.** This is the rule with the best evidence behind it (see "The long run and the 10% rule").
- **At most two hard sessions a week.** Everything else is easy. A week with one hard session is fine for a beginner.
- **Paces come from your latest time trial.** Do a fresh one every 6–8 weeks and the app will update your paces. Without one, it uses a conservative estimate.

## What you do

Run the plan, tick sessions off, and log how they felt. If you miss a week, the plan does not try to catch up: it picks up from where you are. Skipping a session is almost always better than doubling up the next day.`,
    appHint: 'Where the app shows this: Plan → the summary at the top and “How your plan builds”; each week says why it looks the way it does.',
    sources: [
      { title: 'Schuster Brandt Frandsen et al., BJSM 2025: single-session distance spikes and injury', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110' },
      { title: 'Bosquet et al. 2007, tapering meta-analysis', url: 'https://pubmed.ncbi.nlm.nih.gov/17762369/' },
    ],
  },
  {
    id: 'what-to-log',
    title: 'What to log after each run',
    group: 'Start here',
    summary: 'Four quick notes turn a pile of runs into something you can learn from.',
    body: `The watch records distance, pace and heart rate. It cannot record how you felt. Those four extra notes take under a minute and are what make the app useful over months.

- **Effort, 1–10.** 1–3 is conversational, 4–6 steady, 7–8 hard, 9–10 all-out. Over time, effort against pace and heart rate shows whether you are getting fitter: the same effort at a faster pace is progress.
- **Pain or niggles.** Note where and how bad (0–10). A niggle that shows up on three runs in a row is information. A sharp pain at one spot is a reason to stop (see "Soreness or pain?").
- **Conditions.** Heat, wind, hills, rain. A slow run in 28 °C is not a bad run, and the app can explain the heart-rate drift with it.
- **Sleep the night before.** Under about 6 hours often shows up as a higher heart rate and harder effort at the same pace.

## How to use it

Log within an hour, while you still remember. Be honest: an effort of 5 on a run that felt like 7 only fools you. When the app suggests backing off, it is looking at these notes together with resting heart rate and HRV, so the more complete they are, the better the advice.`,
    appHint: 'Where the app shows this: the Log a run sheet (Today or Progress, the + button), and the run page when you open a run in Progress → Runs.',
    sources: [],
  },
  {
    id: 'run-walk',
    title: 'Run/walk for beginners',
    group: 'Start here',
    summary: 'Walking breaks are a training method, not a failure: they let you do more running with less risk.',
    body: `If continuous running leaves you gasping within a few minutes, alternate running with walking. Many experienced runners use the same method in long races.

## How to start

- Run 1 minute, walk 2 minutes, repeat for 20–30 minutes. Three times a week with a rest day between.
- Run slowly enough to talk in short sentences. Most beginners start too fast, and the first minute feels easy while the fifth does not.
- Every second week, lengthen the run intervals (1 → 2 → 3 → 5 minutes) while keeping the walks the same. When the walk is 1 minute and the run is 5–8, move towards continuous running.

## Why it works

Your heart and lungs adapt in weeks. Bones, tendons and joints adapt over months. Walking breaks cut the repeated impact so the slower tissues keep up, while the cardiovascular benefit stays similar.

## Rules of thumb

- Do not run on consecutive days at first.
- Keep every run feeling easy. Effort 3–4 out of 10.
- Add time before you add speed. Speed comes by itself as you get fitter.
- Mild muscle tiredness is normal. Pain at one spot is not (see "Soreness or pain?").

There is no minimum pace. A run/walk 5K at 8:00 per km is a perfectly good 5K.`,
    appHint: 'Where the app shows this: choose “New to running” when you make your plan; the first weeks use run/walk intervals.',
    sources: [],
  },
  {
    id: 'coming-back',
    title: 'Coming back after a break',
    group: 'Start here',
    summary: 'Fitness fades faster than it builds, and your tendons are slower to return than your lungs: start easy for 2–4 weeks.',
    body: `After a few weeks off, your heart and lungs lose fitness quickly, but they also come back quickly. Your tendons, bones and calf muscles lag behind. That mismatch is why people who "feel fine" after a break get injured.

## How much you lose

- **Under 2 weeks off:** very little. Restart at about 80–90% of your old routine.
- **2–6 weeks off:** meaningful loss of endurance. Restart at roughly 50–70% of your old weekly distance.
- **Over 6 weeks, or after illness or injury:** treat it as close to a new start, and use run/walk if running feels hard.

## The restart plan

- Weeks 1–2: all easy running, no strides, no hard sessions. Keep the long run short.
- Weeks 3–4: add strides, then one steady or tempo session if everything feels good.
- Then rebuild the long run by no more than 10% per week and follow the normal plan.

## What to expect

Pace feels slower and heart rate runs higher at the same speed. This is temporary. Do not chase your old numbers: the app resets your pace estimate from a fresh time trial after 3–4 weeks.

If you are coming back from an injury, get it checked first and ask a physio when running is safe.`,
    appHint: 'Where the app shows this: if you miss 3 or more runs in two weeks, Today offers to rebuild the plan from what you can do now.',
    sources: [],
  },

  // ───────────── Training ─────────────
  {
    id: 'easy-hard-split',
    title: 'The 80/20 rule',
    group: 'Training',
    summary: 'About 80% of your running should be easy and about 20% hard: it is how the best endurance athletes train.',
    body: `Studies of well-trained and elite endurance athletes keep finding the same pattern. Roughly 75–80% of sessions are low intensity, and most of the rest is hard, with little time spent in the grey zone in between.

## What the evidence says

A review by Stöggl and Sperlich (2015) found that a polarised distribution (lots of easy, some very hard, little moderate) produced the biggest gains in most of the endurance measures studied. A 2024 meta-analysis of intensity distributions in endurance training found similar patterns, with polarised and pyramidal approaches both working better than doing everything at moderate effort. The studies are not all in recreational runners, so treat the exact ratio as a guide.

## What it means for you

- Count **sessions**, not minutes. In a 5-run week, 4 easy and 1 hard is 80/20. With 3 runs, 2 easy and 1 hard is already close to a 70/30 split, which is fine.
- **Easy means easy.** You should be able to speak in full sentences. Heart rate is in zones 1–2 (below about 70–75% of heart-rate reserve).
- **Hard means hard.** Intervals or a tempo at the target effort, with a warm-up and cool-down. Not "a bit quick".
- Avoid running every run at the same medium effort. It is too hard to recover from and too easy to improve much.

## The common mistake

Running easy runs too fast because they feel too slow. A slow easy day is what lets you run a good hard day.`,
    appHint: 'Where the app shows this: Progress → Training → Easy vs hard, last 4 weeks.',
    sources: [
      { title: 'Silva Oliveira et al. 2024, meta-analysis', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11329428/' },
      { title: 'Stöggl & Sperlich 2015, training intensity distribution', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4621419/' },
    ],
  },
  {
    id: 'session-types-easy',
    title: 'Session types: easy, recovery and long runs',
    group: 'Training',
    summary: 'Most of your running: how each one is run, why it exists and how often.',
    body: `## Easy run

- **How:** conversational pace, heart rate in zones 1–2, effort 2–4 out of 10. Usually 25–60 minutes.
- **Why:** builds the aerobic engine and the tendons with little fatigue.
- **How often:** most of your runs, 2–5 a week.

## Recovery run

- **How:** the same as easy but shorter (20–35 minutes) and slower. Often the day after a hard session or long run.
- **Why:** light blood flow and a little extra mileage without cost. If you feel flat, skip it: a rest day is just as good.
- **How often:** 0–1 a week. Beginners usually do not need one.

## Long run

- **How:** your longest run of the week at easy effort, typically 25–35% of weekly distance. Do not run it fast.
- **Why:** trains fuel use, fatigue resistance and the connective tissue for the distance of your race.
- **How often:** once a week. Grows by no more than 10% of your longest run in the last 30 days.

## Long run with race pace

- **How:** an easy long run with 10–20 minutes (later 20–40) at goal race pace in the second half, with an easy warm-up and a cool-down.
- **Why:** practises race pace on tired legs. Only used in the specific phase and counts as one of your hard sessions that week.
- **How often:** every other week at most, only if the previous long run felt good.

## Common mistakes

- Making easy runs too fast.
- Long runs that turn into races.
- Making a recovery run as hard as a normal run.`,
    appHint: 'Where the app shows this: tap any session in Plan or Today to see its stages, target pace and heart-rate zone.',
    sources: [
      { title: 'Stöggl & Sperlich 2015, training intensity distribution', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4621419/' },
    ],
  },
  {
    id: 'session-types-form',
    title: 'Session types: strides, hill strides and fartlek',
    group: 'Training',
    summary: 'Short, light speed work that keeps you running smoothly without adding real fatigue.',
    body: `## Strides

- **How:** after an easy run, 4–6 × 15–20 seconds fast but relaxed (about 5K pace or a bit quicker, effort 6–7), with 60–90 seconds of walking or jogging between. Smooth, not a sprint.
- **Why:** practises faster running mechanics at almost no cost to recovery.
- **How often:** 1–2 times a week, from the base phase onwards.

## Hill strides

- **How:** the same as strides but up a gentle hill (4–6% gradient), 10–15 seconds, with a full walk back down.
- **Why:** the hill forces a strong push-off and cuts the impact compared with flat sprints. Good for beginners who find flat strides jarring.
- **How often:** once a week in place of flat strides. Do not do these with sore calves or Achilles tendons.

## Fartlek

Swedish for "speed play". An easy run with unstructured faster efforts: pick a lamp post, run hard to it, jog until you feel ready, repeat.

- **How:** 20–40 minutes with 6–10 efforts of 30 seconds to 2 minutes at roughly 5K–10K effort (effort 6–8), jogging in between.
- **Why:** gives you a taste of faster running without the pressure of splits. A good first step towards intervals.
- **How often:** once a week at most, in the base and build phases. Counts as a hard session if the efforts are properly hard.

## Rule of thumb

Strides and hill strides are not hard sessions. If you could do another set, you have done them right.`,
    appHint: 'Where the app shows this: strides are added to the end of selected easy runs in your plan.',
    sources: [],
  },
  {
    id: 'session-types-hard',
    title: 'Session types: tempo, intervals and time trials',
    group: 'Training',
    summary: 'The hard 20%: what each session targets and how to run it well.',
    body: `## Tempo (threshold)

- **How:** after a 10-minute easy warm-up, run 15–30 minutes at "comfortably hard" (effort 6–7, about 10K to half-marathon pace, heart rate in zone 3–4), then cool down. Or break it into 2–3 blocks with 2 minutes' jog between.
- **Why:** raises the pace you can hold for a long time. It is the most useful hard session for most distance runners.
- **How often:** once a week in the build and specific phases.

## Intervals

- **How:** repeats of 3–5 minutes at about 5K effort (effort 8) with a jog about as long as the work, for example 5 × 3 minutes. Warm up and cool down for 10 minutes each.
- **Why:** raises your VO2max and the top end of your speed.
- **How often:** once a week in the build phase, alternating with tempo. Not in the same week as a race-pace long run.

## Speed reps (400 m)

- **How:** 6–10 × 400 m at about 3K–5K pace (effort 8–9) with 200 m jog or 90 seconds' walk between.
- **Why:** quick running with a short, well-controlled duration. Improves speed and running economy.
- **How often:** occasionally, for 5K goals or intermediate runners.

## Time trial

- **How:** a flat, steady, all-out effort of 3 km or 5 km after a warm-up. See "Solo time trials".
- **Why:** gives the app your current fitness so paces stay accurate.
- **How often:** every 6–8 weeks. It replaces a hard session that week.

## Rules

- Never more than two hard sessions a week, and not on consecutive days.
- If you cannot hold the target in the last rep, stop. A good session leaves you with a couple of reps in reserve.`,
    appHint: 'Where the app shows this: hard sessions are orange in Plan and Today and marked Q; the session sheet gives the zone and pace.',
    sources: [
      { title: 'Silva Oliveira et al. 2024, meta-analysis', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11329428/' },
    ],
  },
  {
    id: 'long-run-10-rule',
    title: 'The long run and the 10% rule',
    group: 'Training',
    summary: 'The 10% that matters is the jump in your single longest run, not your weekly total.',
    body: `For years, runners were told to raise weekly distance by no more than 10%. A large 2025 study found something more precise.

## What the study found

Researchers followed about 5,200 runners wearing GPS watches. They compared each run's distance with the longest run of the previous 30 days. Compared with runs of up to 10% longer than that, the rate of overuse injury was higher after:

- a **10–30% jump**: hazard ratio 1.64
- a **30–100% jump**: hazard ratio 1.52
- a **more than 100% jump**: hazard ratio 2.28

The weekly "10% rule" showed no link to injury, and the acute:chronic workload ratio did not predict injury either. The study is observational and self-reported, so it shows a link, not proof of cause.

## What it means for you

- Look at your longest run in the last 30 days. Your next long run should be no more than 10% longer.
- A runner with a 10 km longest run can go to 11 km, then 12 km, over a couple of weeks.
- Weekly total matters less, but a sudden big week still means a big long run, so the same rule applies.
- Raising your long run from 8 to 16 km in one go is the riskiest thing you can do, even if the week "adds up".

## The plan's rule

Your plan applies this limit automatically. It also schedules a lighter week every fourth week, where the long run steps back.`,
    appHint: 'Where the app shows this: Plan → this week’s notes say how long the long run is and why; Progress → Training → Long run limit shows your 30-day longest.',
    sources: [
      { title: 'Schuster Brandt Frandsen et al., BJSM 2025: How much running is too much?', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110' },
    ],
  },
  {
    id: 'how-many-runs',
    title: 'How many runs a week, and when to add one',
    group: 'Training',
    summary: 'More runs help, but only one change at a time, and only when the last few weeks felt good.',
    body: `Three runs a week is enough to improve and finish a 5K or 10K. Four or five gives better results and more room for easy running. More than five is for runners who have built up gradually over years.

## The traffic light

Each week the app looks at your logs and gives a colour:

- **Green:** most runs completed, effort matched the plan, no pain above 3, resting heart rate and HRV normal.
- **Amber:** a missed run, slightly high effort, a mild niggle or poor sleep. Repeat the week.
- **Red:** pain that changes how you run, resting heart rate 5 bpm or more above your baseline for 3 days, or two bad weeks in a row. Cut the load or rest.

## When to add a run

- **Three green weeks in a row.** Then add one short easy run (20–30 minutes) on a rest day, not next to a hard session or the long run.
- **Make at most one change every 3 weeks.** Do not add a run and lengthen the long run together. If you change two things and get injured, you cannot tell which one caused it.
- Do not add a run in a lighter week or in the taper.

## When not to add one

- You are sleeping badly, stressed or ill.
- You have any niggle that is not settling.
- Your weekly time is already very full. A rushed run is worse than no run.

Consistency beats volume. Running 3 times a week for a year beats running 6 times a week for two months and being injured.`,
    appHint: 'Where the app shows this: Today → From your data suggests an extra run when your data says you are ready for one.',
    sources: [
      { title: 'Schuster Brandt Frandsen et al., BJSM 2025: How much running is too much?', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110' },
    ],
  },

  // ───────────── Heart rate and data ─────────────
  {
    id: 'hr-zones',
    title: 'Heart-rate zones and how to set them',
    group: 'Heart rate and data',
    summary: 'Use heart-rate reserve with your real maximum and resting rate, then set them on your watch.',
    body: `Zones tell you how hard a run is. They are only as good as the maximum and resting heart rates behind them.

## Finding your maximum

- **Best:** the highest heart rate you have seen in a hard race or a fully committed interval session. Chest strap data is more trustworthy than wrist data.
- **Fallback:** 220 minus your age. It is only an average and can be 10 beats out for an individual.
- **Check:** if your average heart rate in a race is above your watch's maximum, then your maximum is set too low. Raise it.

## Karvonen (heart-rate reserve)

Reserve = maximum − resting. Each zone is a percentage of the reserve added to your resting rate:

- Zone 1: 50–60%
- Zone 2: 60–70%
- Zone 3: 70–80%
- Zone 4: 80–90%
- Zone 5: 90–100%

Example: max 195, rest 55, reserve 140. Zone 2 is 55 + 0.6 × 140 = 139 to 55 + 0.7 × 140 = 153 bpm.

## What each zone is for

Zones 1–2 are easy and recovery running. Zone 3 is steady. Zone 4 is tempo and threshold. Zone 5 is intervals.

## Setting them on Apple Watch

On your iPhone, open the Watch app → My Watch → Workout → Heart Rate Zones, then choose Manual and enter the limits for the zones it lets you edit. The watch then shows the zone during a run.

## Caution

Heart rate drifts up in heat, with poor sleep, caffeine or dehydration. On those days, use effort and pace as well.`,
    appHint: 'Where the app shows this: Progress → Health → Your zones; enter your resting and maximum heart rate under You → Heart rate.',
    sources: [
      { title: 'Apple Support: heart-rate zones on Apple Watch', url: 'https://support.apple.com/guide/watch/apd897dccddf/watchos' },
    ],
  },
  {
    id: 'watch-zone-5',
    title: 'Why your watch says zone 5 all run',
    group: 'Heart rate and data',
    summary: 'Almost always a maximum that is set too low, a wrist-sensor error, or a hot day.',
    body: `If your watch puts you in zone 5 for most of an easy run, the problem is rarely your fitness. Check these in order.

## 1. The maximum is too low

Apple Watch estimates your zones from your date of birth and health data. If your real maximum is higher than the 220 − age figure (very common in young runners), zones are too low and everything looks hard. Use the highest heart rate you have recorded in a hard effort and set the zones manually (see "Heart-rate zones and how to set them").

## 2. The sensor is wrong

Wrist sensors can lock onto the rhythm of your steps (cadence lock), reading something like 170–180 bpm when your heart is at 140. Signs: a flat line at your cadence from the first minute, or a number that does not drop when you stop. Wear the watch snugly above the wrist bone, and try a chest strap to compare.

## 3. It is warm, or you are tired

Heat, dehydration, poor sleep, illness, caffeine and stress all lift heart rate by 5–15 bpm at the same pace. This is real, not an error, and a reason to slow down.

## 4. You really are running too fast

If a chest strap agrees and the run felt hard, your easy pace is too fast. Slow down until you can hold a conversation. Most beginners need to walk some of it at first.

## Quick test

Do you feel like effort 8 or more? If not, but the watch says zone 5, trust the effort rating and check the maximum and sensor.`,
    appHint: 'Where the app shows this: open a run in Progress → Runs → Time in each heart-rate zone, using the maximum you set under You.',
    sources: [
      { title: 'Apple Support: heart-rate zones on Apple Watch', url: 'https://support.apple.com/guide/watch/apd897dccddf/watchos' },
    ],
  },
  {
    id: 'resting-hr-hrv',
    title: 'Resting heart rate and HRV',
    group: 'Heart rate and data',
    summary: 'Your own baseline matters, not the number. A sustained rise is the signal to back off.',
    body: `Resting heart rate (RHR) and heart-rate variability (HRV, the variation in the gaps between beats) both reflect how recovered you are. The values differ widely between people, so compare you with you.

## Resting heart rate

- Typical range for adult runners is 40–70 bpm. Fitter people tend to be lower.
- Measure the same way each time: lying down, on waking, before getting up. Apple Watch records a daily resting rate that is good enough for trends.
- **Rule used by the app:** if your resting rate averages 5 bpm or more above your normal (your average from 1 to 6 weeks ago) over the last few days, with at least 3 readings, back off. 3 bpm above normal turns readiness amber. Swap hard sessions for easy ones or rest. Common causes are illness coming on, poor sleep, heat, stress and overtraining.

## HRV

- Apple Watch reports SDNN in milliseconds, usually taken at night. Typical values range from about 20 to over 100 ms, and are strongly affected by age and genetics.
- Look at the 7-day average against your 30-day average. A drop well below your normal range, along with a raised resting heart rate, points to under-recovery.
- One low reading means nothing. Alcohol, a late meal or a bad night can cause it.

## How to use it

- Build a baseline over 2–4 weeks.
- Never skip a run because of a single number. Use the trend, then check how you feel.
- The best signal is when RHR, HRV, sleep and effort ratings all point the same way.`,
    appHint: 'Where the app shows this: Progress → Health → Resting heart rate and Heart rate variability, once your Apple Health data is in (synced in the iPhone app, or imported on the website).',
    sources: [],
  },
  {
    id: 'vo2max',
    title: 'Apple VO2max: an estimate, so use the trend',
    group: 'Heart rate and data',
    summary: 'The number is a prediction from heart rate and pace. Do not chase it, watch the direction.',
    body: `VO2max is the most oxygen your body can use per minute per kilogram. Labs measure it with a mask on a treadmill. Apple Watch estimates it from your heart-rate response and pace on outdoor walks, runs and hikes.

## How good is it?

It is a prediction, not a measurement. Apple supports a range of 14–65 mL/kg/min. Errors of several points are normal, and the estimate can be thrown off by a poor heart-rate signal, hills, heat, wind and very easy or very hard runs.

## How to read it

- **Direction over weeks, not the number today.** A steady rise over 1–2 months is real progress. A one-point wobble is noise.
- **Compare with the same type of run.** Flat, steady outdoor runs give the most stable readings.
- **Do not use it to set pace targets.** Time trials and race results are far better for that.
- **Weight changes it.** It is measured per kilogram, so losing weight raises the number even with no fitness change.

## What moves it

Consistent easy mileage, one or two hard sessions a week, and enough sleep. Gains of 1–3 mL/kg/min over a few months are common in new runners. After a break, it falls, and returns quickly.

## When it looks wrong

If it drops for a week, check for heat, illness and low sleep before worrying. If readings are way off, check that your height, weight and date of birth in Health are correct.`,
    appHint: 'Where the app shows this: Progress → Health → Apple VO₂max, a trend line with a 4-week average.',
    sources: [
      { title: 'Apple Support: track your cardio fitness levels', url: 'https://support.apple.com/en-gb/HT211856' },
    ],
  },
  {
    id: 'ef-decoupling',
    title: 'Efficiency factor and aerobic decoupling',
    group: 'Heart rate and data',
    summary: 'Two simple numbers that show whether your easy running is getting more efficient.',
    body: `## Efficiency factor (EF)

EF is your speed divided by your average heart rate. The app uses metres per minute per beat per minute, so a run at 6:00 per km (167 m/min) with an average of 140 bpm gives an EF of 1.19.

- A rising EF on similar easy runs means you go faster for the same heart rate: your aerobic fitness is improving.
- Compare like with like. Flat, steady, easy runs of similar length, not hills or intervals.
- Heat, tiredness and caffeine lower it for a day or two. The trend over 4–8 weeks is the useful part.

## Aerobic decoupling

Decoupling compares the pace-to-heart-rate ratio in the first half of a steady run with the second half. If your heart rate rises while pace stays the same, the ratio gets worse.

- **Under about 5%:** good endurance for that duration and pace.
- **5–10%:** fine, but a sign you are close to the limit for that distance.
- **Over 10%:** too fast, too hot, too tired, or the run was beyond your current fitness.

It only makes sense for steady runs of about 40 minutes or more, on flat ground, at the same effort throughout.

## How to apply it

- If decoupling is high on an easy run, slow down or shorten the next one.
- If it is low on a long run, your aerobic base is good enough to take on a bit more.
- Do not use either number on intervals or hilly runs.`,
    appHint: 'Where the app shows this: Progress → Training → Aerobic fitness (efficiency factor), from easy runs with heart rate.',
    sources: [],
  },
  {
    id: 'cadence',
    title: 'Cadence and running metrics',
    group: 'Heart rate and data',
    summary: 'There is no magic 180. Use your own cadence, and only change it if you overstride.',
    body: `Cadence is the number of steps per minute. The "180 steps per minute" figure comes from a coach's observation of elite runners at race speed. It is not a target for everyone.

## What is normal

- Recreational runners at easy pace usually sit at roughly 160–175 steps per minute.
- Cadence rises with speed and falls with height and with leg length. Taller runners are often lower.
- Your cadence at a given pace is quite stable. Compare like for like.

## When to change it

Consider a higher cadence only if you overstride: your foot lands well ahead of your body with a straight knee, you hear a heavy slap, or you get shin or knee pain.

- Raise it by about **5%** at a time. If you run at 160, aim for 168.
- Use a metronome or music at the target beat for a few short runs.
- Hold the new cadence for 3–4 weeks before changing again.
- Higher cadence usually lowers impact per step, but it is not always more efficient. If it feels worse after a few weeks, stop.

## Other numbers your watch gives

- **Ground contact time:** how long each foot stays down. Shorter generally goes with faster running, but it varies and gets longer as you tire.
- **Vertical oscillation:** how much you bounce, usually 6–10 cm. Less bounce is generally better, but do not try to force it.
- **Stride length:** the result of cadence and speed. Do not try to change it directly.

Look at trends, not single runs. All of these are estimates from a wrist sensor.`,
    appHint: 'Where the app shows this: open a run in Progress → Runs: cadence and running form are shown when your watch recorded them.',
    sources: [],
  },
  {
    id: 'predictions',
    title: 'Predictions and potential',
    group: 'Heart rate and data',
    summary: 'VDOT and Riegel give estimates, not promises. Treat the result as a range.',
    body: `## VDOT

VDOT is a score derived from a race or time-trial result, using the Daniels–Gilbert formulas. It gives equivalent times at other distances and training paces for each session type. A VDOT of 40 is roughly a 25:00 5K; 50 is roughly a 20:00 5K.

## Riegel formula

T2 = T1 × (D2 / D1)^1.06

If you ran 5 km in 25:00, a 10 km prediction is 25:00 × 2^1.06 ≈ 52:10. The exponent of 1.06 is an average. Rules of thumb:

- It is good for neighbouring distances (5K to 10K), and gets worse as the gap widens.
- It is optimistic for beginners and for predicting a marathon from a 5K, because endurance, not speed, becomes the limit.
- It assumes you have trained for the longer distance.

## How training changes you

The HERITAGE Family Study put people through the same training programme and found a very wide spread in how much fitness improved: some gained a lot, some almost nothing. Genes, sleep, nutrition and consistency all play a role. This means no prediction of "how fast could I become" is certain.

## How the app uses it

- Predictions are shown as a **range** (for example 24:10–25:20), not one time.
- Your goal is checked against your current range. If it is far outside it, the app suggests a more realistic target or a longer plan.
- Time trials and races update the numbers. Treat any old prediction as out of date after 8 weeks.`,
    appHint: 'Where the app shows this: Progress → Race, once you have logged a race or time trial.',
    sources: [],
  },

  // ───────────── Racing ─────────────
  {
    id: 'pacing-5k',
    title: 'Pacing a 5K evenly',
    group: 'Racing',
    summary: 'Most runners go out too fast. Aim for even splits and your last kilometre as the fastest.',
    body: `A 5K is hard from the start, and the temptation is to bank time early. It rarely works.

## The usual pattern

In a crowd, kilometre 1 feels easy and is run too fast. Kilometre 2 is still fine. By kilometre 3 you may surge to pass people, and then kilometre 4 fades: the pace drops, and the last kilometre is a struggle. The time lost in kilometre 4 is more than the time gained in kilometre 1.

## The plan

- **Goal pace for each kilometre equal.** For a 25:00 goal, that is 5:00 per km.
- **Kilometre 1:** start 3–5 seconds slower than goal pace on purpose, and settle.
- **Kilometres 2–3:** hold goal pace. It should feel controlled, not easy. Do not surge to pass people.
- **Kilometre 4:** this is where the race starts. Hold form and the rhythm.
- **Kilometre 5:** whatever is left. Aim to make this the fastest kilometre.

## Warm-up

10 minutes easy jogging, a few dynamic leg swings, and 3–4 strides. A 5K without a warm-up often feels awful for the first kilometre.

## How to check

After the race, look at your splits. Even splits (within about 3–5 seconds per km) with the last kilometre fastest means good pacing. Positive splits (a first km much faster than the last) mean you started too fast.

## Practice it

Run a 5 × 1 km session at goal pace in training, so you know what it feels like.`,
    appHint: 'Where the app shows this: after a race or time trial, open it in Progress → Runs → Splits to compare each kilometre.',
    sources: [],
  },
  {
    id: 'time-trials',
    title: 'Solo time trials',
    group: 'Racing',
    summary: 'A flat, same-route test every 6–8 weeks keeps your paces honest.',
    body: `A time trial is a hard, steady, all-out effort over a fixed distance, run alone. It gives the app a fresh measure of fitness.

## How to do one

- **Distance:** 3 km or 5 km. Beginners can do 3 km.
- **Route:** flat, with few turns and no road crossings. Use the same one each time, so results compare.
- **Warm up:** 10 minutes easy, 3–4 strides, then 2 minutes' rest.
- **Pacing:** start slightly under the target pace, then hold it, and give what you have left in the last 500 m.
- **Apple Watch:** use the Pacer workout to hold even splits, or set a custom running workout.
- **After:** a 10-minute easy jog.

## Conditions

- Rest the day before and avoid a hard session two days before.
- Similar time of day, no strong wind, and not in the heat.
- Eat as you would for a normal run, and avoid anything new.

## Expect it to be slower than a race

Solo efforts are usually **10–20 seconds slower over 5 km** than racing in a crowd, because other runners lift your pace. Do not be disheartened. The app adjusts for it when predicting race times.

## How often

Every 6–8 weeks, at the start of a new phase. More often than that, and you lose training time and risk fatigue.

## What to log

Weather, wind, route, how you slept, and your effort rating. The app uses them to judge the result.`,
    appHint: 'Where the app shows this: time trials sit in the lighter weeks of your Plan; Progress → Race shows what to expect from the next one.',
    sources: [],
  },
  {
    id: 'half-marathon-race',
    title: 'Half-marathon race plan',
    group: 'Racing',
    summary: 'Start a little slow, fuel on a schedule, and try nothing new on the day.',
    body: `## Pacing

- **First 5 km:** 5–10 seconds per km **slower** than goal pace. It will feel too easy, which is the point.
- **5–15 km:** settle onto goal pace. Keep effort at about 6–7 out of 10.
- **Last 5 km:** if you feel good, start to push. Do not chase time by speeding up early.

For a goal of 1:55:00, that is 5:27 per km. The first 5 km should be at about 5:35, the middle at 5:27, and the finish as strong as you can.

## Fuelling

- Take a carbohydrate gel or chews about every 30–40 minutes, starting at about 30 minutes, with water.
- Each portion is about 20–30 g of carbohydrate. Aim for 30–60 g per hour in total.
- Practise it in your long runs, so your stomach is used to it.

## The night before and the morning

- A normal, carbohydrate-rich dinner. Do not try a new restaurant.
- Breakfast 2–3 hours before: toast, porridge or bananas, whatever you have used before long runs.
- Arrive early, warm up for 10 minutes and a few strides.

## Nothing new on race day

No new shoes, kit, gels, breakfast or pace plan. Every disaster story starts with "I thought I would try".

## If it goes wrong

If you hit a bad patch, slow down 10–15 seconds per km for a few minutes. Many runners recover. Walk through water stations if needed. Stop if you feel chest pain, dizziness or sharp pain.`,
    appHint: 'Where the app shows this: Progress → Race gives A, B and C goals and the 5K checkpoints for your race.',
    sources: [],
  },
  {
    id: 'taper',
    title: 'The taper',
    group: 'Racing',
    summary: 'Cut volume by roughly 40–60% for the last two weeks, but keep some intensity.',
    body: `A taper trades some training for freshness. A meta-analysis of tapering by Bosquet and colleagues (2007) found the best results from a taper of about **two weeks**, with training volume reduced by **41–60%** and with **intensity and frequency kept the same**. Performance gains in the studies were typically around 2–3%.

## What a taper looks like

- **Two weeks out:** about 30–40% less weekly volume. Keep the long run but shorten it. Keep one quality session, with fewer reps.
- **Last week:** about 50–60% less than a normal week. Two or three short easy runs with strides, and a very short bit of race pace on the day before or two days before.
- **Day before:** easy 15–20 minutes or rest.

For 5K and 10K races a taper of about a week is enough. For a half marathon, use 10–14 days.

## What to expect

- Heavy legs and restlessness are normal. You may feel worse for a few days, then better.
- Resting heart rate may drop a little. HRV often rises.
- You may get small aches. These usually pass. A sharp pain at one spot does not, so get it checked.

## What not to do

- Do not add extra runs to "stay fit". It is already done.
- Do not stop running altogether.
- Do not do a big workout in the last 5 days.
- Do not change your diet or kit.

## After the race

Take at least 2–3 easy days, then restart gradually.`,
    appHint: 'Where the app shows this: the Taper phase at the end of your Plan, with less running and the same few hard bits.',
    sources: [
      { title: 'Bosquet et al. 2007, Effects of tapering on performance: a meta-analysis', url: 'https://pubmed.ncbi.nlm.nih.gov/17762369/' },
    ],
  },

  // ───────────── Body and recovery ─────────────
  {
    id: 'soreness-vs-pain',
    title: 'Soreness or pain?',
    group: 'Body and recovery',
    summary: 'General soreness in both legs is usually fine. One spot that hurts to press or hop on is not.',
    body: `Every runner has aches. The skill is knowing which ones to ignore.

## Usually fine: soreness (DOMS)

- Dull, general muscle tenderness in both legs, often after a harder session, hills or strength work.
- Peaks 1–2 days after and fades within about 3 days.
- Feels better with gentle movement and warm-up.
- Treat with an easy run, a walk, sleep and food.

## Not fine: pain

- **One spot** that you can point to with a finger.
- **Hurts to press, or to hop** on that leg.
- Sharp, stabbing or catching, or gets worse as the run goes on.
- Changes how you run (you start to limp or alter your stride).
- Pain at night or at rest, or swelling and bruising.
- Pain along the shin bone, in the foot, or in the heel that is worse at first steps in the morning.

## What to do

- **Pain of 0–3 out of 10 that goes away during the run:** keep running easy, and log it.
- **Pain of 4 or more, or one that stays:** stop the run. Rest for 2–3 days, and see whether it settles.
- **Pain that does not improve in a week, or you cannot hop on it:** get it checked by a GP or physiotherapist. Bone stress injuries get worse if you keep running.

## Remember

A few days of rest costs almost no fitness. Running through a developing injury can cost months.`,
    appHint: 'Where the app shows this: the daily check-in asks about pain in one spot; open niggles are listed in Progress → Health → Niggles.',
    sources: [],
  },
  {
    id: 'sleep',
    title: 'Sleep',
    group: 'Body and recovery',
    summary: 'Sleep is when you adapt. Aim for 7–9 hours and watch the trend.',
    body: `Training is the stress. Sleep is where your body repairs and gets stronger.

## How much

- Most adults need **7–9 hours**. Teenagers need 8–10.
- Runners in heavy training often need at the top of that range.
- One bad night does not matter much. A week of short nights does.

## What short sleep does

- Raises your heart rate and perceived effort at the same pace.
- Lowers HRV and raises resting heart rate.
- Slows recovery and, in some studies, increases injury risk.
- Makes you less likely to run at all.

## How to improve it

- A regular bedtime and wake time, even at weekends.
- No hard run in the last 2–3 hours before bed if it keeps you awake.
- Cut caffeine after about midday.
- Dark, cool bedroom, and no screens in the last half hour.
- Eat dinner a couple of hours before bed.

## How to use your data

Apple Watch records sleep duration and stages, but the stage breakdown is an estimate. Duration and consistency are what to trust. If you average under 6.5 hours for a week, treat it as a reason to run easier, not harder.

## Rule of thumb

If you got under 5 hours or feel ill, swap a hard session for an easy run or rest.`,
    appHint: 'Where the app shows this: Progress → Health → Sleep, once your Apple Health data is in (synced in the iPhone app, or imported on the website).',
    sources: [],
  },
  {
    id: 'fuelling',
    title: 'Fuelling',
    group: 'Body and recovery',
    summary: 'Eat enough carbohydrate for your training, and enough protein every day.',
    body: `You do not need a special diet. You need enough food, with enough carbohydrate and protein.

## Daily carbohydrate, by training load

- **Light day or rest:** about 3–5 g per kg of body weight.
- **Moderate (about 1 hour):** 5–7 g per kg.
- **Heavy or long (over 2 hours):** 6–10 g per kg.

A 65 kg runner on a moderate day needs roughly 325–455 g of carbohydrate (rice, pasta, bread, potatoes, fruit, oats).

## Protein

About 1.4–1.8 g per kg per day, spread across 3–4 meals. That is 90–117 g for 65 kg. It helps repair and keeps muscle.

## Around runs

- **Before:** a small carbohydrate snack 1–2 hours before if you run after a gap. Easy runs under 60 minutes can be done fasted if you feel fine.
- **During:** over about 75 minutes, aim for **30–60 g of carbohydrate per hour**, with water.
- **After hard sessions:** eat within 1–2 hours, with carbohydrate and protein. Chocolate milk and a banana work.

## Warning signs of under-fuelling

- Constant tiredness, and runs that feel hard at normal paces.
- Frequent illness or injury, or slow healing.
- Losing weight without intending to.
- Feeling cold, low mood, or irregular or missing periods.
- Stress fractures.

If you notice several of these, eat more and speak to a GP. This pattern is called relative energy deficiency in sport (RED-S), and it is common and treatable.`,
    appHint: 'Where the app shows this: nothing in the app tracks food; ask the coach if you want this applied to your week.',
    sources: [],
  },
  {
    id: 'growing-athletes',
    title: 'Growing athletes',
    group: 'Body and recovery',
    summary: 'Growth plates are the weak link in teenagers. Build gradually and know the warning signs.',
    body: `In teenagers, the places where tendons attach to growing bone (growth plates) are weaker than the muscle and tendon around them. Fast growth spurts make it worse, because bones grow faster than muscles can stretch.

## Common growth-related problems

- **Osgood–Schlatter:** pain and a bump just below the kneecap, on the shin bone. Worse with running, jumping and kneeling. It usually settles when growth finishes.
- **Sever's disease:** heel pain, often worse after running and when jumping or walking on tiptoe.
- **Stress injuries:** pain in one spot on the shin, foot or lower back that does not settle.

## What to do

- **Pain that changes how you run, or does not settle in a week:** see a GP or physio. Do not just rest and hope.
- Reduce running and jumping when it flares, and keep the leg strong with strength work.
- Build gradually. The same long run and weekly-change rules apply, and the lighter week every fourth week matters more.
- Do not do more than the plan says. More running does not mean faster.

## Races and distance

Age rules for race distances vary. Check your national federation's rules (for example, England Athletics and UK Athletics) and your school or club coach before entering a half marathon or longer. A good aim is to build 5K and 10K speed first.

## Fuel and sleep

Growing athletes need more food and sleep than adults. Do not restrict your diet to run faster.`,
    appHint: 'Where the app shows this: set your age under You; the coach follows these limits for under-18s.',
    sources: [
      { title: 'NHS patient information: Osgood–Schlatter disease (Cambridge University Hospitals)', url: 'https://www.cuh.nhs.uk/patient-information/osgood-schlatter-disease/' },
    ],
  },
  {
    id: 'breathing-cold-air',
    title: 'Breathing limits and cold air',
    group: 'Body and recovery',
    summary: 'A tight chest or wheeze while running is worth a GP visit; a buff over the mouth can help in the cold.',
    body: `## Breathing hard is normal

Struggling for breath at the start of a run, especially when you have just started running or at a hard pace, is normal. Slow down until you can talk. That is the pace that builds fitness.

## Cold air

Cold, dry air can irritate the airways, giving a cough or a burning chest. A **buff** (a stretchy tube of fabric worn round the neck) pulled up over your mouth and nose warms and moistens the air you breathe in. Breathe in through the buff and out through your mouth. It is cheap and works well.

## Exercise-induced bronchoconstriction (EIB)

EIB is a narrowing of the airways during or after exercise. It can happen to people with or without asthma. Symptoms:

- Wheeze or whistling breath.
- A tight chest, or chest pain on exercise.
- A cough that starts during or after the run, and lasts 10–30 minutes.
- Breathlessness that is out of proportion to how hard you are running.
- Symptoms are worse in cold, dry air, or in pollen season.

## What to do

- **Mild, rare symptoms:** warm up for longer, use a buff in the cold, and slow down.
- **Symptoms that repeat, or are worse each run:** see your GP. EIB is common and treatable, and does not mean you have to stop running.
- **Emergency:** if you have severe breathlessness, chest pain with dizziness, or cannot speak, stop and get help straight away.

If you already use an inhaler, take it as your GP advises.`,
    appHint: 'Where the app shows this: write breathing symptoms in a run’s notes; the coach will point you to a GP check.',
    sources: [
      { title: 'Cambridge University Hospitals (NHS): exercise-induced bronchoconstriction', url: 'https://www.cuh.nhs.uk/patient-information/exercise-induced-bronchoconstriction-for-children-and-young-people/' },
      { title: 'Asthma + Lung UK: when exercise triggers your asthma', url: 'https://www.asthmaandlung.org.uk/conditions/asthma/asthma-triggers/when-exercise-triggers-your-asthma' },
    ],
  },

  // ───────────── Strength and form ─────────────
  {
    id: 'strength-for-runners',
    title: 'Strength training for runners',
    group: 'Strength and form',
    summary: 'Two short sessions a week make you more economical and more robust. Keep reps in reserve.',
    body: `Meta-analyses suggest that adding strength work to running can improve running economy (how much energy you use at a given pace) and time-trial performance. Heavy resistance and plyometric training both appear to help, when kept up for about 10 weeks or more. The studies mostly use experienced runners, and the certainty of the evidence is low to moderate, so treat it as a good bet.

## The plan

- **Twice a week, about 20 minutes.** After an easy run or on a rest day, not before a hard session.
- **Six exercises:** squat, lunge, bridge, calf raise, hip hinge and a plank.
- **Three stages:** bodyweight (weeks 1–2), loaded basics (weeks 3–6), single-leg strength (week 7 onwards). See the Strength tab.

## How hard

- **Leave 2–3 reps in reserve.** Stop a set when you could do 2–3 more with good form.
- **Progress reps first.** Go from 3 × 8 to 3 × 12. Then add one dumbbell step (about 2 kg) and drop back to 3 × 8.
- **Slow on the way down** (2–3 seconds), and drive up firmly.
- Pause for 60–90 seconds between sets.

## Plyometrics

Pogo hops and jumps are helpful for stiffness and economy, but only on **grass or carpet, never concrete**. Start with 2 × 10 and build slowly. Skip them when you have sore Achilles or calves.

## Soreness

Expect some muscle soreness after the first couple of sessions. It should fade within a few days, and not affect your running. Do not do strength work on the day before a race.`,
    appHint: 'Where the app shows this: strength sessions are in your Plan on non-running days; tap one for how-to guides and a timed workout.',
    sources: [
      { title: 'Li et al. 2022, heavy resistance and plyometric training in distance runners (meta-analysis)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9653533/' },
      { title: 'Strength training and running economy at different speeds (Sports Medicine 2024 meta-analysis)', url: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11052887/' },
    ],
  },

  // ───────────── Kit and conditions ─────────────
  {
    id: 'shoes',
    title: 'Running shoes',
    group: 'Kit and conditions',
    summary: 'There is no magic kilometre count. Choose comfort, and replace when they feel worn.',
    body: `## What to choose

Comfort is the best guide. Studies have not found one type of shoe that works best for everyone, and comfort is linked with lower injury risk and better running economy. Go to a running shop, try several pairs, and pick the one that feels best on a jog.

## How long do they last?

The figure of "500 miles" or "800 km" is a rough guide. In reality shoes vary a lot.

- **Replace when:** the cushioning feels flat, the outsole is worn through, the upper is torn, or you start to feel new aches that you did not have before.
- Check the midsole for deep creases and a lopsided look.
- Rotating two pairs may help the foam recover and gives variety.

## New shoes

- Try new pairs on **easy runs first**, for a few weeks, before racing in them.
- Do not switch to a very different shoe (for example, from a standard trainer to a high-stack carbon one) and then do a long run in them straight away.
- Buy them a half size bigger than street shoes if your feet swell on long runs.

## Super shoes

Carbon-plated, high-stack racing shoes improve efficiency by a few per cent in studies. You do not need them yet. Spend the money on a good daily trainer.

## Socks and care

Wear synthetic or wool running socks, not cotton. Do not machine-wash or tumble-dry shoes. Let them dry at room temperature.`,
    appHint: 'Where the app shows this: Progress → Training → Shoes counts the kilometres in each pair you add.',
    sources: [],
  },
  {
    id: 'weather',
    title: 'Running in the cold and the heat',
    group: 'Kit and conditions',
    summary: 'Layer lightly in the cold, and slow down in the heat: pace drops, heart rate rises.',
    body: `## Cold

- Dress as if it is **10 °C warmer** than it is. You will warm up in 10 minutes.
- Layers: a thin base layer, a light top, gloves and a hat. A buff or neck tube for the mouth and neck.
- On ice or wet leaves, shorten your stride and slow down. Trail shoes help.
- Warm up indoors (leg swings, marching), and change out of wet kit as soon as you stop.

## Heat

Above about 15–20 °C, pace slows and heart rate rises for the same effort. Hot and humid days are the hardest.

- **Slow down by roughly 10–20 seconds per km** for every 5 °C above about 15 °C. Judge by effort, not pace.
- Heart rate runs 5–15 bpm higher. Do not read it as a loss of fitness.
- Run early or late, in shade, and carry water on runs over 45 minutes.
- Wear light, loose, light-coloured kit.
- It takes about 10–14 days to adapt to heat, so build up gradually.

## Warning signs

Stop, find shade, and drink if you feel dizzy, nauseous, confused, have a headache, stop sweating or get goosebumps in the heat. Heat illness can be serious. If you are not improving after resting, get help.

## Wind and rain

Run into the wind on the way out and with it on the way back. Wear a light waterproof only if it is cold, otherwise the rain is fine.

## Log it

Note the temperature in your run log. The app uses it to explain slow, high-heart-rate runs.`,
    appHint: 'Where the app shows this: nothing automatic yet: note heat or wind in the run’s notes and the coach takes it into account.',
    sources: [],
  },
  {
    id: 'dark-evenings',
    title: 'Running safely in the dark',
    group: 'Kit and conditions',
    summary: 'Be seen, be predictable, and tell someone where you are going.',
    body: `Winter evenings mean many runs happen in the dark. A few habits make that much safer.

## Be seen

- Wear **reflective clothing** and bright colours. Reflective items on moving parts (ankles, wrists) catch the eye best.
- A **head torch** for paths and trails, and a small flashing light on your back or arm for roads.
- Do not rely on dark clothes and your own streetlight shadow. Drivers often see you late.

## Choose where

- Stick to **well-lit routes** you know. Avoid unlit paths, quiet parks and building sites.
- Run in the same direction as you would at day, and face oncoming traffic where there is no footpath, so you see cars coming.
- Cross roads at lights where you can. Do not assume drivers have seen you.

## Be predictable

- Avoid wearing both earbuds. Use one, or bone-conduction headphones, at low volume, so you can hear cars and people.
- Tell someone your route and time. Use Live Location, or share a Fitness workout.
- Carry your phone, ID and some money. Turn on Medical ID.

## Trust your instincts

If a route feels wrong, change it. It is fine to turn back or to end your run at a shop or a bus stop.

## Footing

Slow down on uneven surfaces and wet leaves. A torch helps you to see potholes and kerbs.`,
    appHint: 'Where the app shows this: nothing automatic: pick days for your long run when you make the plan so it can be run in daylight.',
    sources: [],
  },
  {
    id: 'chest-strap-vs-wrist',
    title: 'Chest-strap heart-rate monitors versus wrist sensors',
    group: 'Kit and conditions',
    summary: 'A chest strap is more accurate for hard and variable runs, and wrist sensors are fine for easy runs.',
    body: `Heart rate is a main input for zones, efficiency factor and decoupling, so it is worth knowing how accurate it is.

## Wrist sensors (Apple Watch)

- Shine light through your skin and read blood flow. Work well at steady, easy efforts.
- Weaker in intervals, in the cold, with tattoos, or when the watch is loose. They lag by 10–30 seconds when your heart rate changes quickly.
- Can lock onto your cadence and show a flat, too-high line. See "Why your watch says zone 5 all run".
- Good enough for resting heart rate, easy runs and long-run trends.

## Chest straps

- Detect the electrical signal of the heart, as in an ECG. Responsive and accurate during intervals.
- Pair with Apple Watch and iPhone over Bluetooth. Many cost £25–60.
- Need a damp strap: wet the electrodes before putting it on. Wash it regularly.

## When it is worth it

- You do interval or tempo sessions and want accurate zones.
- You see wild readings on the wrist.
- You want efficiency factor or decoupling to be reliable.
- You are finding your true maximum heart rate.

## When it is not

If your runs are mostly easy and your wrist readings look sensible, a strap is not essential. Do not spend money to fix a problem you do not have.

## Tip

Run a few tests with both on at once. If they agree within a few beats at steady pace, your wrist sensor is fine for easy runs.`,
    appHint: 'Where the app shows this: Progress → Health → Zone check flags when your heart-rate readings don’t fit the maximum you set.',
    sources: [
      { title: 'Apple Support: heart-rate zones on Apple Watch', url: 'https://support.apple.com/guide/watch/apd897dccddf/watchos' },
    ],
  },

  // ───────────── Myths and physics (Lab switch: learnmore) ─────────────
  {
    id: 'running-myths',
    feature: 'learnmore',
    title: 'Seven running myths',
    group: 'Myths and physics',
    summary: 'Stretching, lactic acid, "no pain no gain" and four more, against the research.',
    body: `Running is full of advice that sounds right and isn't. Here is what the research says.

## "Stretch before you run to avoid injury"

Static stretching before running does not prevent injury: in a large review its effect was about zero. A few minutes of easy jogging and some leg swings warm you up better. Stretch afterwards if it feels good.

## "Lactic acid makes your legs sore the next day"

Lactate is cleared within an hour of finishing. The soreness a day or two later (DOMS) comes from small amounts of muscle damage, mostly from downhill running and new exercises.

## "No pain, no gain"

Hard sessions should feel hard, but pain in one spot is a warning, not progress. Most of your improvement comes from easy running and recovery.

## "Running is bad for your knees"

Recreational runners have lower rates of knee arthritis than people who don't run. Knees adapt to load, as long as it rises gradually.

## "Every run should be faster than the last"

Most runs should feel easy. Running easy days too fast is the most common training mistake: it leaves you tired for the sessions that matter.

## "You need to stretch to fix tight hamstrings"

"Tightness" is often tiredness or weakness. Strength work (like the bridges and hamstring exercises in your strength sessions) usually helps more than stretching.

## "Carb-loading means a huge pasta meal the night before"

For a half marathon, eating normal meals with a bit more carbohydrate over the last day or two is enough. A huge meal the night before mostly gives you a heavy stomach.`,
    appHint: 'Where the app shows this: your strength sessions, the Handbook\u2019s "Soreness or pain?" page and the run summary\u2019s cards.',
  },
  {
    id: 'hills-and-wind',
    feature: 'learnmore',
    title: 'The physics of hills and wind',
    group: 'Myths and physics',
    summary: 'Why a headwind costs more than a tailwind gives back, and why downhills don\u2019t pay back the climb.',
    body: `Your pace on a windy or hilly day isn't a fair measure of your fitness. Here is why, with numbers.

## Hills

Running uphill means lifting your body against gravity. At easy pace, each 1% of gradient costs roughly 10 to 12 seconds per km. A 4% hill at 6:00/km effort feels like 5:15/km on the flat.

Downhills give some of it back, but not all: on steep downhills you brake with your thigh muscles, which costs energy and causes most next-day soreness. That is why a hilly out-and-back route is slower than a flat one even though you end where you started.

**What to do:** run hills by effort, not pace. Keep your breathing the same as on the flat and let the pace drop.

## Wind

Air resistance grows with the **square** of your speed relative to the air. Running at 12 km/h into a 12 km/h headwind, the air hits you at 24 km/h: four times the drag of a still day. With the same wind behind you, the air is still, so drag is near zero.

So a headwind costs much more than the same tailwind gives back. On an out-and-back route in the wind, you lose time overall, and the leg into the wind feels much harder.

**What to do:** go out into the wind and come back with it behind you, when you're tired. In a race, tuck in behind other runners into a headwind: it can cut the drag by a large fraction.

## Heat

On a warm day more of your blood goes to the skin to cool you, so less goes to your muscles and your heart beats faster at the same pace. Above about 16 °C, expect to be a few seconds per km slower at the same effort. The app's What to wear card adjusts the easy pace for this.`,
    appHint: 'Where the app shows this: What to wear on Today (heat and wind), and run by effort, not pace, on hilly routes.',
  },
];

export const STRENGTH = {
  stages: [
    {
      id: 'bodyweight',
      name: 'Bodyweight',
      weeks: '1–2',
      exercises: [
        { name: 'Squat', sets: '2 × 10–12', cue: 'Sit back and down, knees tracking over your toes.', dumbbell: null },
        { name: 'Reverse lunge', sets: '2 × 8–10 each leg', cue: 'Step back, lower the back knee, keep your chest tall.', dumbbell: null },
        { name: 'Glute bridge', sets: '2 × 12', cue: 'Drive through your heels and squeeze at the top.', dumbbell: null },
        { name: 'Calf raise', sets: '2 × 12–15', cue: 'Rise slowly, pause at the top, lower for 3 seconds.', dumbbell: null },
        { name: 'Hip hinge (good morning)', sets: '2 × 10', cue: 'Push your hips back with a flat back and soft knees.', dumbbell: null },
        { name: 'Plank', sets: '2 × 20–30 s', cue: 'A straight line from head to heels, ribs down.', dumbbell: null },
      ],
    },
    {
      id: 'loaded',
      name: 'Loaded basics',
      weeks: '3–6',
      exercises: [
        { name: 'Goblet squat', sets: '3 × 8–12', cue: 'Hold one dumbbell at your chest and keep your elbows inside your knees.', dumbbell: { perHand: false, startFraction: 0.15 } },
        { name: 'Reverse lunge', sets: '3 × 8–10 each leg', cue: 'Dumbbell in each hand, a long step back, front heel down.', dumbbell: { perHand: true, startFraction: 0.08 } },
        { name: 'Glute bridge', sets: '3 × 8–12', cue: 'Rest one dumbbell across your hips, and drive up without arching your back.', dumbbell: { perHand: false, startFraction: 0.15 } },
        { name: 'Calf raise', sets: '3 × 10–15', cue: 'Hold dumbbells at your sides, with a slow lower.', dumbbell: { perHand: true, startFraction: 0.08 } },
        { name: 'Romanian deadlift', sets: '3 × 8–12', cue: 'Slide the dumbbells down your thighs, hips back, back flat.', dumbbell: { perHand: true, startFraction: 0.08 } },
        { name: 'Plank', sets: '3 × 30–45 s', cue: 'Squeeze your glutes and do not let your hips sag.', dumbbell: null },
      ],
    },
    {
      id: 'single-leg',
      name: 'Single-leg strength',
      weeks: '7+',
      exercises: [
        { name: 'Bulgarian split squat', sets: '3 × 6–10 each leg', cue: 'Back foot on a bench, lower straight down, front knee stable.', dumbbell: { perHand: true, startFraction: 0.06 } },
        { name: 'Step-up', sets: '3 × 8–10 each leg', cue: 'Use a knee-height step, drive through the top foot and control the way down.', dumbbell: { perHand: true, startFraction: 0.06 } },
        { name: 'Single-leg calf raise', sets: '3 × 8–12 each leg', cue: 'Hold a wall for balance, full range, slow lower.', dumbbell: { perHand: false, startFraction: 0.08 } },
        { name: 'Single-leg Romanian deadlift', sets: '3 × 6–10 each leg', cue: 'Hinge with a long spine, hips square to the floor.', dumbbell: { perHand: false, startFraction: 0.08 } },
        { name: 'Side plank', sets: '3 × 20–30 s each side', cue: 'Stack your feet, lift your hips and keep your body in one line.', dumbbell: null },
        { name: 'Pogo hops', sets: '2 × 10–15', cue: 'Grass or carpet only. Stay light and quick, with stiff ankles.', dumbbell: null },
      ],
    },
  ],
  // dumbbell.startFraction is a share of body mass per hand (or in total when perHand is false),
  // for a runner with some gym experience. The app rounds it to the user's dumbbell step.
  rules: [
    'Finish every set with 2–3 good reps left.',
    'Add reps first: 3 × 8 up to 3 × 12, then add one dumbbell step and go back to 3 × 8.',
    'Do two sessions a week, about 20 minutes, with at least one day between them.',
    'Do strength after an easy run or on a rest day, never before a hard session or race.',
    'Lower slowly (about 2–3 seconds) and rest 60–90 seconds between sets.',
    'Stay on a stage for the weeks shown, and move on only when every set feels controlled.',
    'Plyometrics and hops only on grass or carpet, never on concrete.',
    'Stop an exercise if it causes sharp or one-spot pain, and see a physio if it persists.',
    'Skip strength the day before a race and in the final taper week.',
  ],
};
