// Reads runs and daily health values from Apple Health, and saves strength sessions
// done with the app's strength player, so they show in the Fitness app.
//
// The only things it writes are those strength workouts (time and, if your weight is
// known, an estimate of active energy) and each run's effort score (1–10, from how hard
// you said it felt), which Fitness shows in the run's Effort box. It never changes or deletes anything else,
// and it asks for write access only the first time one is saved. What it reads goes
// only to the app's own data on this phone.

import Foundation
import HealthKit
import CoreLocation

final class HealthSync {
    static let shared = HealthSync()
    private let store = HKHealthStore()

    private let readTypes: Set<HKObjectType> = [
        HKObjectType.workoutType(), HKSeriesType.workoutRoute(),
        HKQuantityType(.heartRate), HKQuantityType(.distanceWalkingRunning), HKQuantityType(.activeEnergyBurned),
        HKQuantityType(.stepCount), HKQuantityType(.runningStrideLength), HKQuantityType(.runningVerticalOscillation),
        HKQuantityType(.runningGroundContactTime), HKQuantityType(.runningPower), HKQuantityType(.runningSpeed),
        HKQuantityType(.restingHeartRate), HKQuantityType(.heartRateVariabilitySDNN), HKQuantityType(.vo2Max),
        HKQuantityType(.bodyMass), HKQuantityType(.height), HKCategoryType(.sleepAnalysis),
        HKCharacteristicType(.dateOfBirth), HKCharacteristicType(.biologicalSex),
    ]

    func authorize() async throws {
        guard HKHealthStore.isHealthDataAvailable() else { throw BridgeError("Apple Health isn't available on this device") }
        try await store.requestAuthorization(toShare: [], read: readTypes)
    }

    // MARK: Runs

    /// Running workouts that started at or after `since`, oldest first, `limit` at a time.
    /// Workouts this app saved itself are left out (they're already in its log).
    func workouts(since: Date?, limit: Int) async throws -> [String: Any] {
        var preds = [HKQuery.predicateForWorkouts(with: .running),
                     NSCompoundPredicate(notPredicateWithSubpredicate: HKQuery.predicateForObjects(from: HKSource.default()))]
        if let since { preds.append(HKQuery.predicateForSamples(withStart: since, end: nil, options: .strictStartDate)) }
        let pred = NSCompoundPredicate(andPredicateWithSubpredicates: preds)
        let all = try await HKSampleQueryDescriptor(predicates: [.workout(pred)],
                                                    sortDescriptors: [SortDescriptor(\.startDate, order: .forward)],
                                                    limit: nil).result(for: store)
            .filter { $0.metadata?["RCTestRun"] == nil }   // lab test runs stay out of the log
        let page = Array(all.prefix(limit))
        var out: [[String: Any]] = []
        for w in page { out.append(await describe(w)) }
        var result: [String: Any] = ["workouts": out, "more": all.count > page.count, "total": all.count]
        if let last = page.last { result["next"] = last.startDate.timeIntervalSince1970 * 1000 + 1 }
        return result
    }

    private func describe(_ w: HKWorkout) async -> [String: Any] {
        var d: [String: Any] = [
            "uuid": w.uuid.uuidString,
            "start": ms(w.startDate), "end": ms(w.endDate), "duration": w.duration,
        ]
        let bpm = HKUnit.count().unitDivided(by: .minute())
        if let m = w.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .meter()) { d["distance"] = m }
        if let hr = w.statistics(for: HKQuantityType(.heartRate)) {
            if let a = hr.averageQuantity()?.doubleValue(for: bpm) { d["avgHR"] = a }
            if let m = hr.maximumQuantity()?.doubleValue(for: bpm) { d["maxHR"] = m }
        }
        if let k = w.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie()) { d["kcal"] = k }
        if let e = (w.metadata?[HKMetadataKeyElevationAscended] as? HKQuantity)?.doubleValue(for: .meter()) { d["elevGain"] = e }
        if let indoor = w.metadata?[HKMetadataKeyIndoorWorkout] as? Bool { d["indoor"] = indoor }
        // Recorded by Run Coach on the Watch: the planned session it was for.
        if let planned = w.metadata?["RCSession"] as? String, planned.count < 80 { d["planned"] = planned }

        let during = HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: [])
        // Heart rate through the run.
        if let samples = try? await HKSampleQueryDescriptor(
            predicates: [.quantitySample(type: HKQuantityType(.heartRate), predicate: during)],
            sortDescriptors: [SortDescriptor(\.startDate)], limit: nil).result(for: store) {
            d["hr"] = thin(samples, to: 900).map { [ms($0.startDate), $0.quantity.doubleValue(for: bpm)] }
        }
        // GPS route.
        if let route = try? await HKSampleQueryDescriptor(
            predicates: [.workoutRoute(HKQuery.predicateForObjects(from: w))], sortDescriptors: [], limit: 1).result(for: store).first {
            var pts: [CLLocation] = []
            do { for try await loc in HKWorkoutRouteQueryDescriptor(route).results(for: store) { pts.append(loc) } } catch {}
            d["route"] = thin(pts, to: 1500).map { loc -> [Any] in
                [loc.coordinate.latitude, loc.coordinate.longitude,
                 loc.verticalAccuracy >= 0 ? loc.altitude as Any : NSNull(), ms(loc.timestamp)]
            }
        }
        // Running form, as averages over the run.
        var form: [String: Any] = [:]
        if let v = await average(.runningStrideLength, during, .meter()) { form["strideLength"] = v }
        if let v = await average(.runningVerticalOscillation, during, .meterUnit(with: .centi)) { form["vertOsc"] = v }
        if let v = await average(.runningGroundContactTime, during, .secondUnit(with: .milli)) { form["groundContact"] = v }
        if let v = await average(.runningPower, during, .watt()) { form["power"] = v }
        if let steps = await stepsFromBestSource(during), w.duration > 0 { form["cadence"] = steps / (w.duration / 60) }
        if !form.isEmpty { d["form"] = form }
        return d
    }

    // MARK: Heart-rate zones

    /// Apple's own zones, as Fitness shows them: the limits set for you now, and for each run
    /// the time Apple counted in each zone. iOS 27 and later; empty before that.
    func zones(since: Date?) async -> [String: Any] {
        guard #available(iOS 27.0, *) else { return [:] }
        let hr = HKQuantityType(.heartRate), bpm = HKUnit.count().unitDivided(by: .minute())
        // Where zones 2, 3, 4 and 5 start.
        func starts(_ c: HKWorkoutZoneConfiguration) -> [Double] {
            c.zones.sorted { $0.index < $1.index }.dropFirst().compactMap { $0.minimum?.doubleValue(for: bpm) }
        }
        var out: [String: Any] = [:]
        if let c = try? await store.preferredWorkoutZoneConfiguration(for: hr) { out["at"] = starts(c) }
        var preds = [HKQuery.predicateForWorkouts(with: .running)]
        if let since { preds.append(HKQuery.predicateForSamples(withStart: since, end: nil, options: .strictStartDate)) }
        let all = (try? await HKSampleQueryDescriptor(predicates: [.workout(NSCompoundPredicate(andPredicateWithSubpredicates: preds))],
                                                      sortDescriptors: [SortDescriptor(\.startDate, order: .forward)], limit: nil).result(for: store)) ?? []
        out["runs"] = all.compactMap { w -> [String: Any]? in
            guard let g = w.zoneGroup(for: hr) else { return nil }
            var secs: [Int: Double] = [:]
            for z in g.zoneDurations { secs[z.zone.index, default: 0] += z.duration }
            let idx = g.configuration.zones.map(\.index).sorted()
            return ["uuid": w.uuid.uuidString, "at": starts(g.configuration), "sec": idx.map { secs[$0] ?? 0 }]
        }
        return out
    }

    private func average(_ id: HKQuantityTypeIdentifier, _ pred: NSPredicate, _ unit: HKUnit) async -> Double? {
        let q = HKStatisticsQueryDescriptor(predicate: .quantitySample(type: HKQuantityType(id), predicate: pred), options: .discreteAverage)
        return try? await q.result(for: store)?.averageQuantity()?.doubleValue(for: unit)
    }

    /// Steps during the run from whichever device counted most (usually the Watch),
    /// so phone and Watch steps aren't added together.
    private func stepsFromBestSource(_ pred: NSPredicate) async -> Double? {
        let q = HKStatisticsQueryDescriptor(predicate: .quantitySample(type: HKQuantityType(.stepCount), predicate: pred),
                                            options: [.cumulativeSum, .separateBySource])
        guard let stats = try? await q.result(for: store), let sources = stats.sources else { return nil }
        return sources.compactMap { stats.sumQuantity(for: $0)?.doubleValue(for: .count()) }.max()
    }

    // MARK: Workout data check (lab)

    /// For the last few runs from any app: who recorded them and which kinds of data
    /// Health holds for each, linked to the workout and recorded during it. Only counts
    /// and names leave this function, no values.
    func inspect() async throws -> [[String: Any]] {
        try await authorize()
        let runs = try await HKSampleQueryDescriptor(predicates: [.workout(HKQuery.predicateForWorkouts(with: .running))],
                                                     sortDescriptors: [SortDescriptor(\.startDate, order: .reverse)], limit: 6).result(for: store)
        let kinds: [(String, HKQuantityTypeIdentifier)] = [
            ("Heart rate", .heartRate), ("Distance", .distanceWalkingRunning), ("Active energy", .activeEnergyBurned),
            ("Steps (cadence)", .stepCount), ("Running speed", .runningSpeed), ("Stride length", .runningStrideLength),
            ("Vertical oscillation", .runningVerticalOscillation), ("Ground contact", .runningGroundContactTime), ("Running power", .runningPower),
        ]
        var out: [[String: Any]] = []
        for w in runs {
            let linked = HKQuery.predicateForObjects(from: w)
            let during = HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: [])
            var types: [[String: Any]] = []
            for (name, id) in kinds {
                let a = (try? await HKSampleQueryDescriptor(predicates: [.quantitySample(type: HKQuantityType(id), predicate: linked)], sortDescriptors: [], limit: nil).result(for: store).count) ?? 0
                let b = (try? await HKSampleQueryDescriptor(predicates: [.quantitySample(type: HKQuantityType(id), predicate: during)], sortDescriptors: [], limit: nil).result(for: store).count) ?? 0
                types.append(["name": name, "linked": a, "during": b])
            }
            let routes = (try? await HKSampleQueryDescriptor(predicates: [.workoutRoute(linked)], sortDescriptors: [], limit: nil).result(for: store).count) ?? 0
            let ev = w.workoutEvents ?? []
            var d: [String: Any] = [
                "source": w.sourceRevision.source.name, "start": ms(w.startDate), "duration": w.duration,
                "test": w.metadata?["RCTestRun"] != nil, "types": types, "routes": routes,
                "segments": ev.filter { $0.type == .segment }.count, "markers": ev.filter { $0.type == .marker }.count,
                "laps": ev.filter { $0.type == .lap }.count, "activities": w.workoutActivities.count,
                "metadata": (w.metadata ?? [:]).keys.map { $0.replacingOccurrences(of: "HKMetadataKey", with: "") }.sorted(),
            ]
            if let m = w.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .meter()) { d["distance"] = m }
            out.append(d)
        }
        return out
    }

    // MARK: Effort in Fitness

    /// Puts the 1–10 "how hard did it feel" from Run Coach into the Effort box of that
    /// run in the Fitness app. A score Run Coach gave before is replaced, never added to;
    /// nothing else about the run is touched. Returns "saved", "same" or "missing".
    func setEffort(workoutID: String, score: Int) async throws -> String {
        guard HKHealthStore.isHealthDataAvailable() else { throw BridgeError("Apple Health isn't available on this device") }
        guard (1...10).contains(score), let id = UUID(uuidString: workoutID) else { throw BridgeError("That effort doesn't add up") }
        let type = HKQuantityType(.workoutEffortScore)
        try await store.requestAuthorization(toShare: [type], read: readTypes)
        guard store.authorizationStatus(for: type) == .sharingAuthorized else {
            throw BridgeError("Run Coach isn't allowed to save effort. Turn it on in Settings → Health → Data Access → Run Coach.")
        }
        guard let w = try await HKSampleQueryDescriptor(predicates: [.workout(HKQuery.predicateForObject(with: id))],
                                                        sortDescriptors: [], limit: 1).result(for: store).first else { return "missing" }
        // Run Coach's own earlier score for this run, if any.
        let mine = NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForWorkoutEffortSamplesRelated(workout: w, activity: nil),
            HKQuery.predicateForObjects(from: HKSource.default())])
        let old = (try? await HKSampleQueryDescriptor(predicates: [.quantitySample(type: type, predicate: mine)],
                                                      sortDescriptors: [], limit: nil).result(for: store)) ?? []
        if old.count == 1, Int(old[0].quantity.doubleValue(for: .appleEffortScore()).rounded()) == score { return "same" }
        for o in old {
            _ = try? await store.unrelateWorkoutEffortSample(o, from: w, activity: nil)
            try? await store.delete(o)
        }
        let sample = HKQuantitySample(type: type, quantity: HKQuantity(unit: .appleEffortScore(), doubleValue: Double(score)),
                                      start: w.startDate, end: w.endDate)
        try await store.save(sample)
        try await store.relateWorkoutEffortSample(sample, with: w, activity: nil)
        return "saved"
    }

    // MARK: Strength sessions

    private static let strengthTypes: [HKWorkoutActivityType] = [.traditionalStrengthTraining, .functionalStrengthTraining, .coreTraining]
    private func strengthPredicate() -> NSPredicate {
        NSCompoundPredicate(orPredicateWithSubpredicates: Self.strengthTypes.map { HKQuery.predicateForWorkouts(with: $0) })
    }

    /// Strength workouts since a date (from any app, e.g. the Watch's Workout app),
    /// so a session recorded on the Watch can tick off the day's strength session.
    func strength(since: Date) async throws -> [[String: Any]] {
        let pred = NSCompoundPredicate(andPredicateWithSubpredicates: [strengthPredicate(),
                   HKQuery.predicateForSamples(withStart: since, end: nil, options: .strictStartDate)])
        let ws = try await HKSampleQueryDescriptor(predicates: [.workout(pred)], sortDescriptors: [SortDescriptor(\.startDate)], limit: 200).result(for: store)
        return ws.map { ["uuid": $0.uuid.uuidString, "start": ms($0.startDate), "end": ms($0.endDate), "duration": $0.duration,
                         "mine": $0.sourceRevision.source == HKSource.default()] }
    }

    /// Saves a strength session as a workout in Apple Health (it then shows in the
    /// Fitness app). Skipped when a strength workout already covers that time, such as
    /// one recorded on the Watch at the same moment. Returns "saved" or "exists".
    func saveStrength(start: Date, end: Date, kcal: Double?, name: String?) async throws -> String {
        guard HKHealthStore.isHealthDataAvailable() else { throw BridgeError("Apple Health isn't available on this device") }
        guard end > start, end.timeIntervalSince(start) < 4 * 3600 else { throw BridgeError("That session's times don't add up") }
        let energy = HKQuantityType(.activeEnergyBurned)
        try await store.requestAuthorization(toShare: [HKObjectType.workoutType(), energy], read: readTypes)
        guard store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
            throw BridgeError("Run Coach isn't allowed to save workouts. Turn it on in Settings → Health → Data Access → Run Coach.")
        }
        let overlap = NSCompoundPredicate(andPredicateWithSubpredicates: [strengthPredicate(),
                      HKQuery.predicateForSamples(withStart: start.addingTimeInterval(-300), end: end.addingTimeInterval(300), options: [])])
        if let found = try? await HKSampleQueryDescriptor(predicates: [.workout(overlap)], sortDescriptors: [], limit: 1).result(for: store), !found.isEmpty {
            return "exists"
        }
        let config = HKWorkoutConfiguration()
        config.activityType = .traditionalStrengthTraining
        config.locationType = .indoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
        try await builder.beginCollection(at: start)
        if let kcal, kcal > 0, kcal < 2000, store.authorizationStatus(for: energy) == .sharingAuthorized {
            let sample = HKQuantitySample(type: energy, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: start, end: end)
            try await builder.addSamples([sample])
        }
        var meta: [String: Any] = [HKMetadataKeyIndoorWorkout: true]
        if let name, !name.isEmpty { meta[HKMetadataKeyWorkoutBrandName] = String(name.prefix(40)) }
        try await builder.addMetadata(meta)
        try await builder.endCollection(at: end)
        _ = try await builder.finishWorkout()
        return "saved"
    }

    // MARK: About you (set once in the Health app)

    /// Date of birth, sex and height, if you've filled them in and allowed access.
    func profile() async -> [String: Any] {
        var out: [String: Any] = [:]
        if let dob = try? store.dateOfBirthComponents(), let y = dob.year, let m = dob.month, let d = dob.day {
            out["birthDate"] = String(format: "%04d-%02d-%02d", y, m, d)
        }
        if let sex = try? store.biologicalSex().biologicalSex {
            switch sex {
            case .female: out["sex"] = "female"
            case .male: out["sex"] = "male"
            default: break
            }
        }
        if let h = try? await HKSampleQueryDescriptor(predicates: [.quantitySample(type: HKQuantityType(.height))],
                                                      sortDescriptors: [SortDescriptor(\.startDate, order: .reverse)], limit: 1).result(for: store).first {
            out["heightCm"] = (h.quantity.doubleValue(for: .meterUnit(with: .centi))).rounded()
        }
        return out
    }

    // MARK: Daily health values

    func metrics(since: String?) async throws -> [[String: Any]] {
        let cal = Calendar.current
        let start = since.flatMap(Self.day.date(from:)) ?? cal.date(byAdding: .year, value: -2, to: Date())!
        let anchor = cal.startOfDay(for: start)
        var out: [[String: Any]] = []

        func daily(_ id: HKQuantityTypeIdentifier, _ kind: String, _ opt: HKStatisticsOptions, _ unit: HKUnit, dp: Int) async {
            let pred = HKQuery.predicateForSamples(withStart: anchor, end: nil)
            let q = HKStatisticsCollectionQueryDescriptor(predicate: .quantitySample(type: HKQuantityType(id), predicate: pred),
                                                          options: opt, anchorDate: anchor, intervalComponents: DateComponents(day: 1))
            guard let coll = try? await q.result(for: store) else { return }
            coll.enumerateStatistics(from: anchor, to: Date()) { s, _ in
                let qty = opt.contains(.mostRecent) ? s.mostRecentQuantity() : s.averageQuantity()
                guard let v = qty?.doubleValue(for: unit), v.isFinite else { return }
                let p = pow(10, Double(dp))
                out.append(["date": Self.day.string(from: s.startDate), "kind": kind, "value": (v * p).rounded() / p])
            }
        }
        let bpm = HKUnit.count().unitDivided(by: .minute())
        await daily(.restingHeartRate, "rhr", .discreteAverage, bpm, dp: 0)
        await daily(.heartRateVariabilitySDNN, "hrv", .discreteAverage, .secondUnit(with: .milli), dp: 0)
        await daily(.vo2Max, "vo2", .mostRecent, HKUnit(from: "ml/kg*min"), dp: 1)
        await daily(.bodyMass, "weight", .mostRecent, .gramUnit(with: .kilo), dp: 1)

        // Sleep: hours asleep per night (same rule as sleepByNight in util.js). The Watch
        // writes one piece per sleep stage; pieces from one source are joined into sleeps,
        // a gap of over an hour starting a new one, and overlapping pieces count once. A
        // sleep is dated by the morning you woke up (ending after 18:00 counts for the next
        // day), so a lie-in stays whole. A sleep wholly between 11:00 and 19:00 is a nap.
        // If both the phone and the Watch recorded the night, use whichever recorded more.
        let sleepPred = HKQuery.predicateForSamples(withStart: anchor.addingTimeInterval(-2 * 86_400), end: nil)
        if let pieces = try? await HKSampleQueryDescriptor(predicates: [.categorySample(type: HKCategoryType(.sleepAnalysis), predicate: sleepPred)],
                                                           sortDescriptors: [SortDescriptor(\.startDate)], limit: nil).result(for: store) {
            let asleep: Set<Int> = [HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue, HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                                    HKCategoryValueSleepAnalysis.asleepDeep.rawValue, HKCategoryValueSleepAnalysis.asleepREM.rawValue]
            var bySource: [String: [(Date, Date)]] = [:]
            for s in pieces where asleep.contains(s.value) && s.endDate > s.startDate {
                bySource[s.sourceRevision.source.bundleIdentifier, default: []].append((s.startDate, s.endDate))
            }
            var best: [String: Double] = [:]
            for list in bySource.values {
                var sleeps: [(start: Date, end: Date, sec: Double)] = []
                var reach = Date.distantPast // the furthest end so far, so overlaps count once
                for (a, b) in list.sorted(by: { $0.0 < $1.0 }) {
                    if sleeps.isEmpty || a.timeIntervalSince(reach) > 3600 { sleeps.append((a, b, 0)); reach = a }
                    let from = max(a, reach)
                    if b > from { sleeps[sleeps.count - 1].sec += b.timeIntervalSince(from) }
                    reach = max(reach, b); sleeps[sleeps.count - 1].end = reach
                }
                var nights: [String: Double] = [:]
                for z in sleeps {
                    let hs = cal.component(.hour, from: z.start)
                    let he = Double(cal.component(.hour, from: z.end)) + Double(cal.component(.minute, from: z.end)) / 60
                    if cal.isDate(z.start, inSameDayAs: z.end), hs >= 11, he <= 19 { continue } // a nap
                    nights[Self.day.string(from: z.end.addingTimeInterval(6 * 3600)), default: 0] += z.sec
                }
                for (night, sec) in nights { best[night] = max(best[night] ?? 0, sec) }
            }
            for (night, sec) in best where sec > 3600 && night >= Self.day.string(from: anchor) {
                out.append(["date": night, "kind": "sleep", "value": (sec / 360).rounded() / 10])
            }
        }
        return out
    }

    // MARK: Helpers

    private static let day: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private func ms(_ d: Date) -> Double { (d.timeIntervalSince1970 * 1000).rounded() }

    /// Keeps at most `n` evenly spaced items (always the first and last).
    private func thin<T>(_ xs: [T], to n: Int) -> [T] {
        guard xs.count > n, n > 1 else { return xs }
        let step = Double(xs.count - 1) / Double(n - 1)
        return (0..<n).map { xs[Int((Double($0) * step).rounded())] }
    }
}
