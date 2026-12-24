# iPhone app

`HealthSpike/` is the phase 0 test from the plan: it checks that HealthKit and WorkoutKit work when signed with a free Apple ID. It reads the latest run (heart rate, route) and schedules a short test workout to the Watch, and saves what it found to `Documents/results.txt` on the phone.

Build and install (the team ID stays out of the repo):

```bash
xcodebuild -project ios/HealthSpike/HealthSpike.xcodeproj -scheme HealthSpike -destination 'id=<iphone udid>' -allowProvisioningUpdates DEVELOPMENT_TEAM=<team id> build
```

With a free Apple ID the install works for 7 days, then needs the same command again. First launch: Settings → General → VPN & Device Management → Trust.
