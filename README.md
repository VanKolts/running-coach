# Run Coach

A running coach that works from your own data. It builds training plans from published research, imports your Apple Watch runs and health data, analyses every run, projects how fast you could get, and has an AI coach (Google Gemini, free tier) that follows a written rulebook instead of making things up.

Plain HTML, CSS and JavaScript modules: no build step, no server, no account. Everything is stored in your browser on your own device.

## What it does

Four tabs: **Today** (the day's run and this week), **Plan** (every week and why), **Progress** (Runs, Effort, Fitness, Health, Journey) and **Coach** (Ask and Learn). **You**, the button at the top right, holds the goal, settings and a switch for each newer feature.

**Today:** the session for today with your paces and heart-rate zones filled in, a readiness traffic light (resting heart rate, sleep, soreness, pain in one spot), the week at a glance, and things your data says (zones too low, easy runs too hard, a missed-runs rebuild, ready for one more run a week, backup reminder).

**Plan:** plans for Couch to 5K, a comeback after a break, a base-building block, a busy-season maintenance block, 5K, 10K, 10 miles, half marathon, marathon and 50K. Every plan:

- keeps about 80% of running time easy (Stöggl & Sperlich 2015; Silva Oliveira 2024)
- **long run:** climbs evenly from your longest recent run to the goal's peak, reached the week before the taper; no single run is more than 10% longer than your longest in the last 30 days (Frandsen et al., BJSM 2025)
- **easy runs:** start at your normal run length and go up 5 minutes after each lighter week, but only if the week stays within 20% of your last full week (Nielsen et al. 2014)
- **every fourth week is lighter**; 5K time trials sit in those weeks, about monthly, so you're fresh for a fair test
- **sessions go from general to specific:** half and marathon plans start with intervals and move to tempo and race-pace long runs (every other week); 5K plans start with tempo and move to intervals and fast reps
- regular runners on 5+ days a week get two hard days, at least two days apart; everyone else gets one, and never two back to back
- tapers cut volume by about 40–60% and keep the speed and the number of runs (Bosquet et al. 2007)
- uses run/walk for new runners; Couch to 5K uses only gentle fartleks
- can include two short strength sessions a week, with starting dumbbell weights from your body weight and your dumbbell steps, and no hops if you have no soft ground

**After an injury, illness or a long gap** the plan allows easy running only for a while: hard runs, sprints and strides turn easy, long runs are shorter and time trials wait or move (`js/comeback.js`). The number of days is the app's own rule, built on NHS return-to-running leaflets; it isn't medical advice.

Every week says what changes in it and why, and every run says why it is that long.

Tick sessions off, move them within the week, rebuild from this week after missed runs, or print the plan (with your running history on top) to PDF.

**At a glance:** this week as a running-track ring of minutes done, the next runs as swipeable cards with each session's shape (warm-up, reps, cool-down), a year-long consistency map, trends against the previous 12 weeks, this month against last month, and milestones as race bibs (total km, longest run, distances, 5K bests, weeks in a row, plan sessions done).

**Run page:** the distance big, time, pace and heart rate under it, the route drawn in with start and finish, splits coloured by pace, and a **Share** button that makes a portrait image of the run (route, or a running track if there's no GPS) for messages and stories.

**Everywhere:** dark mode that follows the phone (or set Light or Dark under You), Undo instead of "are you sure?" for ticking, skipping and deleting, sheets you can drag down to close, and it works offline once opened (the app is cached; new versions still load first whenever there's signal).

**Log:** every run with splits, time in each zone, heart-rate and pace graphs, the route, and what the numbers say:

- pacing analysis from the splits (where you surged and paid for it, how much even pacing would have saved, a pacing plan for next time)
- a distance spike warning against your 30-day longest run
- efficiency factor (speed per heartbeat) and aerobic decoupling
- a comparison with your best similar run: fitness, hills, pacing and time apart ("was it a bad day?")
- your history: runs per year, most consistent stretch, breaks, best 5K

**Progress:**

- Training: distance per week, easy vs hard split, the long-run limit, efficiency trend, shoe mileage
- Health: resting heart rate, HRV, Apple VO₂max, sleep, weight, open niggles
- Predictions: equivalent race times, a 2½-year 5K projection (realistic, everything-right and likely range) with your tests plotted against it, what to expect at each coming time trial, A/B/C race goals with time-trial checkpoints, and "could I run X by Y?"
- Zones: heart-rate reserve zones, and a zone check that spots a maximum set too low (the usual reason a watch says "zone 5" all run)

**Coach:** Gemini with your plan, runs, zones, health data and the app's own analyses in every request, plus the rulebook in [js/rulebook.js](js/rulebook.js): safety and red flags, intensity, zones, paces, load, readiness, session types, racing, fuelling, strength, young athletes, data interpretation and what the coach must not do. It must quote your numbers and mark anything beyond the rules as an estimate. No key? Copy the same prompt into any chat assistant.

**Learn:** a handbook of short articles (how the plan works, session types, zones, the 10% rule, pacing a 5K, tapering, soreness vs pain, sleep, fuelling, cold air, shoes and more), with sources.

## iPhone and Apple Watch apps

`ios/RunCoach` holds an iPhone app (these same web files in a web view, plus Apple Health sync and reminders) and a Watch app that sends sessions to Apple's Workout app, records runs itself, and plays strength sessions.

## Getting your Apple Watch data in

On your iPhone: **Health** app → your picture (top right) → **Export All Health Data** → **Save to Files**. In the app: **Progress → + → Import → Choose export file** and pick `export.zip`. It is read on the device; nothing is uploaded. Tick "Heart rate, routes and form" to get time in zones, splits, routes, cadence, ground contact time and vertical oscillation.

Single runs can also come in as GPX files (Strava, Garmin, exporter apps), or be typed in by hand.

## The AI coach

1. Get a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Paste it in **You → AI coach** and press **Connect**. The app picks a Flash model (free tier).

The key is kept in this browser only, sent only to Google in a request header, and left out of backup files.

## Your data

Everything lives in `localStorage` on the device you use. **You → Export backup** saves a JSON file; load it on another device with **Progress → + → Import → Backup file**. The `private/` folder is ignored by git: keep personal backups there.

## Running it

```bash
npm run serve
```

Then open http://localhost:8132. Tests:

```bash
node scripts/make-fixtures.mjs && npm test
```

## How the numbers are worked out

- **Fitness (VDOT)** from a race or time trial with the Daniels–Gilbert equations; training paces from fractions of VDOT (easy 62–70%, threshold 88%, interval 97.5%, repetition 105%).
- **Zones** on heart-rate reserve (Karvonen) at 50/60/70/80/90%, or set by hand.
- **Projection:** VDOT(t) = V₀ + A(1 − e^(−t/τ)) with weeks as t; headroom A shrinks as you get fitter, τ is 108 weeks (realistic) or 78 (everything right), adjusted for runs per week. A planning estimate: people respond very differently to the same training, so your time trials matter more than the line.
- **Race goals:** the projection at race day, plus about 2% for a first half marathon and 5% for a first marathon.
- **Readiness:** resting heart rate 3+ bpm over your 6-week normal (amber), 5+ for 3 days (red), poor sleep, heavy legs, high stress, or pain in one spot.

Not medical advice. Stop and see a doctor for chest pain, fainting, or pain that changes how you run.
