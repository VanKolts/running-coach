// Reads runs and daily health values from Apple Health.
//
// Read-only: the app asks for no write access, so it cannot change or delete anything
// in Health. What it reads goes only to the app's own data on this phone.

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
        HKQuantityType(.runningGroundContactTime), HKQuantityType(.runningPower),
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
    func workouts(since: Date?, limit: Int) async throws -> [String: Any] {
        var preds = [HKQuery.predicateForWorkouts(with: .running)]
        if let since { preds.append(HKQuery.predicateForSamples(withStart: since, end: nil, options: .strictStartDate)) }
        let pred = NSCompoundPredicate(andPredicateWithSubpredicates: preds)
        let all = try await HKSampleQueryDescriptor(predicates: [.workout(pred)],
                                                    sortDescriptors: [SortDescriptor(\.startDate, order: .forward)],
                                                    limit: nil).result(for: store)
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

        // Sleep: hours asleep per night, dated by the morning you woke up. A night runs
        // noon to noon, so it isn't split at midnight (same rule as sleepNight in
        // util.js); sleep wholly between 11:00 and 19:00 is a nap and doesn't count.
        // If both the phone and the Watch recorded the night, use whichever recorded more.
        let sleepPred = HKQuery.predicateForSamples(withStart: anchor.addingTimeInterval(-2 * 86_400), end: nil)
        if let nights = try? await HKSampleQueryDescriptor(predicates: [.categorySample(type: HKCategoryType(.sleepAnalysis), predicate: sleepPred)],
                                                           sortDescriptors: [], limit: nil).result(for: store) {
            let asleep: Set<Int> = [HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue, HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                                    HKCategoryValueSleepAnalysis.asleepDeep.rawValue, HKCategoryValueSleepAnalysis.asleepREM.rawValue]
            var bySourceNight: [String: [String: Double]] = [:]
            for s in nights where asleep.contains(s.value) {
                let hs = cal.component(.hour, from: s.startDate), he = cal.component(.hour, from: s.endDate) + (cal.component(.minute, from: s.endDate) > 0 ? 1 : 0)
                if cal.isDate(s.startDate, inSameDayAs: s.endDate), hs >= 11, he <= 19 { continue } // a nap
                let night = Self.day.string(from: s.endDate.addingTimeInterval(12 * 3600))
                bySourceNight[night, default: [:]][s.sourceRevision.source.bundleIdentifier, default: 0] += s.endDate.timeIntervalSince(s.startDate)
            }
            for (night, bySource) in bySourceNight {
                guard let sec = bySource.values.max(), sec > 3600, night >= Self.day.string(from: anchor) else { continue }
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
