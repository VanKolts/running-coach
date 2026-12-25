// Turns a planned session into a WorkoutKit workout. On the iPhone it also schedules
// them into the Watch's Workout app; on the Watch, the Run Coach app starts one directly.
//
// Only Run Coach's own scheduled workouts are touched: removeAllWorkouts() clears the
// workouts this app scheduled, not anything else on the Watch.

import Foundation
import WorkoutKit
import HealthKit

enum WatchPlans {
    #if os(iOS)
    static func authorize() async throws {
        guard WorkoutScheduler.isSupported else { throw BridgeError("This iPhone can't send workouts to an Apple Watch") }
        let state = await WorkoutScheduler.shared.requestAuthorization()
        guard state == .authorized else { throw BridgeError("Run Coach isn't allowed to send workouts. Turn it on in the Settings app → Run Coach.") }
    }

    /// Replaces Run Coach's scheduled workouts with these. Returns how many were scheduled.
    static func schedule(_ specs: [[String: Any]]) async throws -> Int {
        try await authorize()
        await WorkoutScheduler.shared.removeAllWorkouts()
        var n = 0
        for spec in specs.prefix(WorkoutScheduler.maxAllowedScheduledWorkoutCount) {
            guard let (plan, when) = make(spec) else { continue }
            await WorkoutScheduler.shared.schedule(plan, at: when)
            n += 1
        }
        return n
    }

    static func clear() async {
        await WorkoutScheduler.shared.removeAllWorkouts()
    }
    #endif

    // MARK: Building a workout from the web app's description

    static func make(_ spec: [String: Any]) -> (WorkoutPlan, DateComponents)? {
        guard let date = spec["date"] as? String, let when = components(date, hour: num(spec["hour"]) ?? 7) else { return nil }
        guard let workout = customWorkout(spec) else { return nil }
        let id = (spec["id"] as? String).flatMap(UUID.init(uuidString:)) ?? UUID()
        return (WorkoutPlan(.custom(workout), id: id), when)
    }

    /// A strength session: a timed strength workout in the Workout app, which records
    /// heart rate and saves it to Apple Health (so it shows in Fitness).
    static func strengthWorkout(_ spec: [String: Any]) -> SingleGoalWorkout? {
        guard spec["strength"] as? Bool == true else { return nil }
        let mins = max(5, min(90, num(spec["minutes"]) ?? 20))
        guard SingleGoalWorkout.supportsActivity(.traditionalStrengthTraining) else { return nil }
        return SingleGoalWorkout(activity: .traditionalStrengthTraining, location: .indoor, goal: .time(mins, .minutes))
    }

    static func customWorkout(_ spec: [String: Any]) -> CustomWorkout? {
        let blocks = (spec["blocks"] as? [[String: Any]] ?? []).compactMap(block)
        guard !blocks.isEmpty else { return nil }
        let name = String((spec["name"] as? String ?? "Run").prefix(60))
        return CustomWorkout(activity: .running, location: .outdoor, displayName: name,
                             warmup: (spec["warmup"] as? [String: Any]).map(step),
                             blocks: blocks,
                             cooldown: (spec["cooldown"] as? [String: Any]).map(step))
    }

    private static func block(_ d: [String: Any]) -> IntervalBlock? {
        let steps = (d["steps"] as? [[String: Any]] ?? []).map { s in
            IntervalStep((s["purpose"] as? String) == "recovery" ? .recovery : .work, step: step(s))
        }
        guard !steps.isEmpty else { return nil }
        let iterations = max(1, min(50, Int(num(d["iterations"]) ?? 1)))
        return IntervalBlock(steps: steps, iterations: iterations)
    }

    private static func step(_ d: [String: Any]) -> WorkoutStep {
        WorkoutStep(goal: goal(d), alert: alert(d["alert"]), displayName: (d["name"] as? String).map { String($0.prefix(40)) })
    }

    private static func goal(_ d: [String: Any]) -> WorkoutGoal {
        if let s = num(d["seconds"]), s > 0, s < 6 * 3600 { return .time(s, .seconds) }
        if let m = num(d["meters"]), m > 0, m < 100_000 { return .distance(m, .meters) }
        return .open
    }

    private static func alert(_ any: Any?) -> (any WorkoutAlert)? {
        guard let a = any as? [String: Any], let type = a["type"] as? String,
              let lo = num(a["lo"]), let hi = num(a["hi"]), lo > 0, lo < hi else { return nil }
        switch type {
        case "hr" where hi < 250: return HeartRateRangeAlert.heartRate(lo...hi)
        case "speed" where hi < 12: return SpeedRangeAlert.speed(lo...hi, unit: .metersPerSecond)
        default: return nil
        }
    }

    private static func components(_ ymd: String, hour: Double) -> DateComponents? {
        let p = ymd.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return DateComponents(year: p[0], month: p[1], day: p[2], hour: max(5, min(21, Int(hour))), minute: 0)
    }

    static func num(_ any: Any?) -> Double? {
        if let n = any as? NSNumber { return n.doubleValue }
        return nil
    }
}
