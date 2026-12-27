// New features, each with its own switch under You → New features, so any one can be
// tried and turned off without touching the rest. A feature is on unless switched off.

import { get, update } from './store.js';

export const FEATURES = [
  // Safety and training science
  ['guards', 'Safety', 'Load guardrails', 'Warns when a week jumps more than 20% (30% over two weeks), a run is over 10% longer than your longest in 30 days, or a week goes past about 48 km.'],
  ['bone', 'Safety', 'Bone-pain rule', 'The pain log separates muscle soreness from pain in one spot on a bone. Bone pain that lasts 3 days says stop and see a GP or physio.'],
  ['neck', 'Safety', 'Neck check when ill', 'Three questions when you pause for illness decide between easy running and rest, and when you can come back.'],
  ['ladder', 'Safety', 'Return ladder', 'After time away, the app says how to come back: carry on, repeat a week, step back or rebuild.'],
  ['split', 'Safety', 'Two-part readiness', 'Readiness answers two questions: OK to run? OK to go hard? It says "calibrating" until it has 14 nights of data.'],
  ['recovery', 'Safety', 'Recovery timer', 'After a hard run, Today shows roughly when you are ready for hard again.'],
  ['badnight', 'Safety', 'Bad-night swap', 'After a short night with a raised resting heart rate, offers to swap a hard session for the next easy one.'],
  ['mismatch', 'Safety', 'Effort check', 'When your rating is 3 or more away from what heart rate says, the run summary asks why.'],
  ['wellbeing', 'Safety', 'Rest check', 'A kind note if rest days keep turning into runs, or runs happen during an illness pause.'],
  ['energy', 'Safety', 'Monthly energy check', 'Five private questions once a month about warning signs of under-fuelling. No calories, no weight.'],
  ['vitd', 'Safety', 'Vitamin D reminder', 'October to early March: the NHS advice of 10 µg a day, once a week on Today.'],
  ['sleepband', 'Safety', 'Sleep target band', 'The sleep chart shades the 8–10 hours advised for teenagers.'],
  ['calm', 'Safety', 'Hide-numbers week', 'A switch that shows readiness and sleep in words only for 7 days.'],
  ['heat', 'Safety', 'Weather-adjusted pace', 'On warm or windy days, Today says to run by effort and how much slower is fine.'],
  ['air', 'Safety', 'Air quality and daylight', 'Warns on poor-air days and shows sunset, with a lights reminder for dark runs.'],
  ['double', 'Safety', 'Double-day guard', 'If you have already run today and another run is planned, it says so.'],
  // Review and structure
  ['loop', 'Plan', 'Monday review loop', 'Last week\u2019s goal, one line of feedback, a new small goal and how the week felt, every Monday.'],
  ['reasons', 'Plan', 'Skip reasons', 'Skipping asks why in one tap: busy, tired, ill, in pain or not feeling it. The plan reacts to each differently; pain opens the pain log.'],
  ['ifthen', 'Plan', 'If-then backups', 'Pick a backup for a bad day ("if it rains, 30 min treadmill"). It shows on Today when the run is still not done late in the day.'],
  ['busy', 'Plan', 'Busy-week mode', 'One tap shortens every run this week to about two thirds, for exams or a hectic week.'],
  ['modes', 'Plan', 'Travel and treadmill', 'Travel week: any 3 runs. Treadmill: paces as km/h.'],
  ['changelog', 'Plan', 'Plan change log', 'Every change to the plan is written down with its date and reason.'],
  ['race', 'Plan', 'Race week pack', 'Taper explainer, race checklist, pacing card, spectator card, debrief and what next.'],
  ['postrun', 'Runs', 'Post-run review', 'After each run: did it count for the plan, how hard it felt, legs and pain, a note. A notification asks when a Watch run comes in.'],
  ['lighter', 'Plan', 'Lighter run', 'Before a run, swap it for a shorter easy one when you feel sick, stiff or tired. It still counts.'],
  ['rain', 'Plan', 'Dodge the rain', 'When the forecast says heavy rain on a long or hard run day, offer to swap it with a drier day that week.'],
  ['warmup', 'Plan', 'Warm-up drills', 'A spoken, timed 9-minute drill and strides routine before the fast part of a session.'],
  ['calc', 'Plan', 'Pace calculator', 'Distance and a time or pace give the other, with even splits and what your fitness says for each race.'],
  ['cross', 'Plan', 'Other sport', 'Log PE, football, cycling or a robotics day as effort, so the plan knows you are tired.'],
  // Charts and insight
  ['headlines', 'Charts', 'Chart headlines', 'A sentence above each chart that says what it shows.'],
  ['scatter', 'Charts', 'Pace against heart rate', 'Every easy run as a dot: the cloud moves as you get fitter.'],
  ['river', 'Charts', 'Effort river', 'Twelve weeks of easy, moderate and hard minutes as layers.'],
  ['band', 'Charts', 'Your normal range', 'Resting HR and HRV charts shade your usual range and say "above your usual" in words.'],
  ['season', 'Charts', 'Season map', 'The whole plan as one strip: phases, tests and the race, with planned against done.'],
  ['pacemap', 'Charts', 'Pace-coloured map', 'Run maps coloured by pace, with a strip of km splits underneath.'],
  ['pbs', 'Charts', 'Best efforts', 'Your fastest 1 km, mile, 5K and 10K, found inside any run.'],
  ['pastyou', 'Charts', 'Past you', 'Pace at the same heart rate now against a few months ago.'],
  ['drift', 'Charts', 'Long-run drift', 'How much heart rate drifts in the second half of long runs, over the weeks.'],
  ['predict', 'Charts', 'What predicts a good run', 'Looks at sleep, resting HR, time of day, temperature and rest days to find what matters most for you.'],
  ['sleeplink', 'Charts', 'Sleep and running', 'Sleep debt this week, and how your best runs relate to sleep.'],
  ['timeline', 'Charts', 'Timeline', 'One scroll of runs, illness, niggles, plan changes and races.'],
  // Creative
  ['ghosts', 'Lab', 'Ghost pack', 'On a saved route, a hard run races your last, typical and best runs there, km by km.'],
  ['model', 'Lab', 'Personal race model', 'Fits two models (Riegel and critical speed) to your times and shows both half-marathon predictions.'],
  ['experiments', 'Lab', 'Self-experiments', 'Small trials of one: music or silence, morning or evening, warm-up or not.'],
  ['cues', 'Lab', 'Landmark cues', 'A process cue for a saved route ("relax shoulders at each bridge"), shown before runs there.'],
  ['postcard', 'Lab', 'Weekly postcard', 'Your week drawn as a small picture on the Monday review.'],
  ['feel', 'Lab', 'Run by feel', 'Guess your heart-rate zone after an easy run; the app scores how close you were.'],
  ['logline', 'Lab', 'Run log line', 'A Kipchoge-style note for each run, ready to copy into Obsidian.'],
  ['anki', 'Lab', 'Running Anki deck', 'Running science as flashcards, exported for Anki, with a card shown after related runs.'],
  ['landscape', 'Lab', 'Growing landscape', 'A small scene that grows with every week you train. Illness brings fog, never decay.'],
  ['journeys', 'Lab', 'Journeys and badges', 'Total distance as a trip across Britain, and private weather badges.'],
  ['explorer', 'Lab', 'Street explorer', 'A grid of East London squares that fill in as you run new streets. Stays on this device.'],
  ['mood', 'Lab', 'Mood after runs', 'One tap after a run: worse, same or better. Shows how running lifts your mood.'],
  ['kindness', 'Lab', 'Kind words', 'A short self-compassion note after a run that went badly.'],
  ['onthisday', 'Lab', 'On this day', 'A run from a month or a year ago, now and then.'],
  ['tone', 'Lab', 'Coach tone', 'Choose calm, direct or encouraging wording for verdicts.'],
  ['askwhy', 'Lab', 'Where numbers come from', 'An ⓘ next to key numbers explains the formula in plain words.'],
  ['ask', 'Lab', 'Ask your data', 'Questions like "longest run" or "best 5K since September" answered on the phone, no AI.'],
  ['voicelog', 'Lab', 'Say how it went', 'Type or dictate "legs heavy, calf tight, slept badly" and it fills in the check-in.'],
  ['share', 'Lab', 'Share a plan', 'Send a parent your route and expected return time, or a friend one session.'],
  ['fuel', 'Lab', 'Fuel and kit', 'Long-run fuel plan, sweat-rate calculator, gut log and pre-run timing.'],
  ['learnmore', 'Lab', 'Myths and physics', 'Short reads on running myths and the physics of hills and wind, with your numbers.'],
  ['recap', 'Lab', 'Year in running', 'A private recap of the season, and a poster of every run.'],
  ['aiprev', 'Lab', 'What the AI sees', 'A preview of exactly what goes to the AI, with switches to leave parts out.'],
  ['crash', 'Lab', 'Error log', 'Errors are kept on the phone and included in Export for an AI, so they can be fixed.'],
];

export const isOn = (id, st = get()) => st.prefs?.off?.[id] !== true;
export function setOn(id, on) {
  update(x => { x.prefs = { ...(x.prefs || {}), off: { ...(x.prefs?.off || {}) } }; if (on) delete x.prefs.off[id]; else x.prefs.off[id] = true; });
}
