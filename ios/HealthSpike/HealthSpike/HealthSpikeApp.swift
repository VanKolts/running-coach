// Phase 0 test for the Run Coach iPhone app (see vault: Technical/iPhone app plan).
// Answers three questions on a real iPhone:
//   1. Does HealthKit work when the app is signed with a free Apple ID?
//   2. Can we read a run with its route and heart rate?
//   3. Does a WorkoutKit workout reach the Workout app on the Watch?
// Results are shown on screen and saved to Documents/results.txt.

import SwiftUI
import HealthKit
import WorkoutKit
import CoreLocation

@main
struct HealthSpikeApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

@MainActor
final class Probe: ObservableObject {
    @Published var lines: [String] = []
    private let store = HKHealthStore()

    func log(_ s: String) {
        lines.append(s)
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("results.txt")
        try? lines.joined(separator: "\n").write(to: url, atomically: true, encoding: .utf8)
    }

    // 1 + 2: Health access and the latest run.
    func readHealth() async {
        log("— Health —")
        guard HKHealthStore.isHealthDataAvailable() else { log("✗ Health data is not available on this device"); return }
        let read: Set<HKObjectType> = [
            HKObjectType.workoutType(), HKSeriesType.workoutRoute(),
            HKQuantityType(.heartRate), HKQuantityType(.distanceWalkingRunning),
            HKQuantityType(.restingHeartRate), HKQuantityType(.heartRateVariabilitySDNN),
            HKQuantityType(.vo2Max), HKQuantityType(.runningPower), HKQuantityType(.runningStrideLength),
        ]
        do {
            try await store.requestAuthorization(toShare: [], read: read)
            log("✓ Health permission sheet shown and answered")
        } catch {
            log("✗ Health permission failed: \(error.localizedDescription)")
            return
        }
        do {
            let latest = HKSampleQueryDescriptor(
                predicates: [.workout(HKQuery.predicateForWorkouts(with: .running))],
                sortDescriptors: [SortDescriptor(\.startDate, order: .reverse)], limit: 1)
            guard let w = try await latest.result(for: store).first else {
                log("? No runs readable (none recorded, or Workouts not allowed)")
                return
            }
            let km = (w.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .meter()) ?? 0) / 1000
            let bpm = HKUnit.count().unitDivided(by: .minute())
            let avg = w.statistics(for: HKQuantityType(.heartRate))?.averageQuantity()?.doubleValue(for: bpm)
            log("✓ Latest run: \(w.startDate.formatted(date: .abbreviated, time: .shortened)), \(String(format: "%.2f", km)) km, \(Int(w.duration / 60)) min" + (avg.map { ", average \(Int($0)) bpm" } ?? ""))

            let hr = HKSampleQueryDescriptor(
                predicates: [.quantitySample(type: HKQuantityType(.heartRate), predicate: HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate))],
                sortDescriptors: [], limit: nil)
            log("✓ Heart-rate readings during it: \(try await hr.result(for: store).count)")

            let routes = HKSampleQueryDescriptor(
                predicates: [.workoutRoute(HKQuery.predicateForObjects(from: w))], sortDescriptors: [], limit: 1)
            if let route = try await routes.result(for: store).first {
                var n = 0
                for try await _ in HKWorkoutRouteQueryDescriptor(route).results(for: store) { n += 1 }
                log("✓ Route: \(n) GPS points")
            } else {
                log("– No route on that run (indoor, or Routes not allowed)")
            }

            let runs = HKSampleQueryDescriptor(
                predicates: [.workout(HKQuery.predicateForWorkouts(with: .running))], sortDescriptors: [], limit: nil)
            log("✓ Runs readable in total: \(try await runs.result(for: store).count)")
        } catch {
            log("✗ Reading runs failed: \(error.localizedDescription)")
        }
    }

    // 3: a short test workout for tomorrow 07:00, to see it arrive on the Watch.
    func sendToWatch() async {
        log("— Watch —")
        log("WorkoutKit supported here: \(WorkoutScheduler.isSupported ? "yes" : "no")")
        let state = await WorkoutScheduler.shared.requestAuthorization()
        log("Scheduling permission: \(state)")
        guard state == .authorized else { return }
        log("Most workouts that can be scheduled at once: \(WorkoutScheduler.maxAllowedScheduledWorkoutCount)")

        let workout = CustomWorkout(
            activity: .running, location: .outdoor, displayName: "Run Coach test",
            warmup: WorkoutStep(goal: .time(5, .minutes), alert: HeartRateRangeAlert.heartRate(130...150)),
            blocks: [IntervalBlock(steps: [
                IntervalStep(.work, goal: .time(1, .minutes), alert: SpeedRangeAlert.speed(2.9...3.4, unit: .metersPerSecond)),
                IntervalStep(.recovery, goal: .time(1, .minutes)),
            ], iterations: 3)],
            cooldown: WorkoutStep(goal: .time(5, .minutes)))
        var when = Calendar.current.dateComponents([.year, .month, .day], from: Date().addingTimeInterval(86_400))
        when.hour = 7
        when.minute = 0
        await WorkoutScheduler.shared.schedule(WorkoutPlan(.custom(workout)), at: when)
        let n = await WorkoutScheduler.shared.scheduledWorkouts.count
        log("✓ Scheduled \"Run Coach test\" for tomorrow 07:00 (\(n) scheduled now)")
        log("→ On the Watch: open Workout and look for it near the top")
    }

    func removeTestWorkouts() async {
        await WorkoutScheduler.shared.removeAllWorkouts()
        log("Removed the test workout")
    }
}

struct ContentView: View {
    @StateObject private var probe = Probe()

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button("1. Read from Health") { Task { await probe.readHealth() } }
                    Button("2. Send a test workout to the Watch") { Task { await probe.sendToWatch() } }
                    Button("Remove the test workout", role: .destructive) { Task { await probe.removeTestWorkouts() } }
                }
                Section("Results") {
                    if probe.lines.isEmpty { Text("Tap 1, then 2.").foregroundStyle(.secondary) }
                    ForEach(Array(probe.lines.enumerated()), id: \.offset) { _, line in
                        Text(line).font(.callout)
                    }
                }
            }
            .navigationTitle("Run Coach test")
        }
    }
}
