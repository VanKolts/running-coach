# iPhone and Apple Watch app

`RunCoach/` is Run Coach as a real iPhone app, with a Home/Lock Screen widget and an Apple Watch app. The screens are the same web app as the website, bundled inside the app. The app adds what a website can't do:

- **Apple Health, read directly.** Runs (with heart rate, GPS route, splits, cadence and running form) and daily values (resting HR, HRV, VO₂ max, weight, sleep). No more export.zip. Pull down on any screen to sync.
- **Planned runs on the Watch.** The next 7 days of sessions appear in the Watch's Workout app as structured workouts, with warm-up, repeats, recoveries and pace or heart-rate alerts.
- **Run Coach on the Watch.** Today's session, the week ring, what's next, and a Start button.
- **Widgets.** Today's run and the week on the Home Screen and Lock Screen.
- Share sheet for backups and run cards, and haptics when you tick a run off.

## Build and install

```bash
ios/install.sh
```

The script reads the Apple team from Xcode when it runs (it is never stored in the repo), builds a release build, checks that only the web app's files are inside, and installs it on the iPhone. With a free Apple ID the app stops opening after 7 days. Run the script again to renew it; your data is kept.

First time only:
- On the iPhone, Settings → General → VPN & Device Management → trust the developer.
- On the Watch, Settings → Privacy & Security → Developer Mode on, for the Watch app.

## Safety and privacy

- **Read-only Health access.** The app asks for no write permission, so it cannot change or delete anything in Apple Health. Watch workouts go through WorkoutKit, which only manages Run Coach's own scheduled workouts.
- **Your data stays on the phone.** It is kept in a file with iOS "complete" protection (encrypted while the phone is locked). The Gemini key is in the iOS Keychain, on this device only. Deleting the app deletes both.
- **No outside code.** The web view only loads the bundled files from `runcoach://app/`. Every page has a strict Content-Security-Policy: scripts only from the bundle (no inline scripts, no eval), and the only network address allowed is Google's Gemini API for the coach. Links to websites open in Safari.
- **A narrow bridge.** The page can only ask the app for a fixed list of things (read Health, schedule Watch workouts, save, share, haptics), and only from the bundled page. Inputs are type- and size-checked.
- **What goes in the bundle is an allow-list:** `index.html`, `manifest.webmanifest`, `css/`, `js/`, `icons/`. Never `private/`.
- The widget and Watch app only get a plan summary (today, the week, the next runs). No heart rate, routes or weights.

## Layout

| Folder | What |
|---|---|
| `RunCoach/App` | The iPhone app: web view, bridge, Health reading, storage |
| `RunCoach/Shared` | Used by all three: plan summary, Watch link, building WorkoutKit workouts |
| `RunCoach/Widget` | Home and Lock Screen widgets |
| `RunCoach/Watch` | The Apple Watch app |
| `RunCoach/make_project.py` | Writes the Xcode project. Run it after adding a target or changing a setting; new `.swift` files are picked up without it. |

The web side is `js/native.js`. In a normal browser it does nothing. To try the native paths in a browser with made-up Health data, open `scripts/native-harness.html` on the dev server.

`HealthSpike/` is the phase 0 test that proved HealthKit and WorkoutKit work with a free Apple ID.
