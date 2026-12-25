// The strength player on the Watch: today's exercises one set at a time, a rest timer
// that taps your wrist when it's over, and live heart rate. It runs its own workout
// session, so the screen stays with it when you lower your wrist, and it saves the
// session to Apple Health as a strength workout, which shows in the Fitness app.
// Runs are different: they open in Apple's Workout app (WorkoutKit).

import SwiftUI
import HealthKit
import WatchKit

struct StrengthExercise: Identifiable, Hashable {
    let id: Int
    let name: String
    let sets: Int
    let reps: String
    let hold: Int
    let kg: Double
    let perHand: Bool
}

struct StrengthSpec {
    let name: String
    let rest: Int
    let exercises: [StrengthExercise]

    init?(_ d: [String: Any]) {
        guard d["strength"] as? Bool == true, let list = d["exercises"] as? [[String: Any]], !list.isEmpty else { return nil }
        name = d["name"] as? String ?? "Strength"
        rest = (d["rest"] as? NSNumber)?.intValue ?? 75
        exercises = list.enumerated().map { i, e in
            StrengthExercise(id: i, name: e["name"] as? String ?? "Exercise",
                             sets: max(1, (e["sets"] as? NSNumber)?.intValue ?? 2),
                             reps: e["reps"] as? String ?? "",
                             hold: (e["hold"] as? NSNumber)?.intValue ?? 0,
                             kg: (e["kg"] as? NSNumber)?.doubleValue ?? 0,
                             perHand: e["perHand"] as? Bool ?? false)
        }
    }
    var minutes: Int {
        let sets = exercises.reduce(0) { $0 + $1.sets }
        return max(5, Int((Double(sets) * (45 + Double(rest)) / 60).rounded()))
    }
}

final class StrengthSession: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    enum Phase { case ready, work, hold, rest, saving, done }
    let spec: StrengthSpec
    @Published var phase: Phase = .ready
    @Published var ex = 0
    @Published var set = 1
    @Published var endsAt = Date()
    @Published var heartRate: Int?
    @Published var kcal: Double = 0
    @Published var note: String?
    @Published var savedMinutes = 0
    private var started = Date()
    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var timer: Timer?

    init(spec: StrengthSpec) { self.spec = spec }

    var current: StrengthExercise { spec.exercises[min(ex, spec.exercises.count - 1)] }
    var isLastSet: Bool { ex == spec.exercises.count - 1 && set >= current.sets }
    var upNext: String {
        if set < current.sets { return "\(current.name) · set \(set + 1) of \(current.sets)" }
        if ex + 1 < spec.exercises.count { let n = spec.exercises[ex + 1]; return "\(n.name) · set 1 of \(n.sets)" }
        return "Finish"
    }

    // MARK: Start and finish

    func begin() {
        started = Date()
        phase = .work
        WKInterfaceDevice.current().play(.start)
        startTimer()
        guard HKHealthStore.isHealthDataAvailable() else { note = "Not recording: Health isn't available."; return }
        let share: Set<HKSampleType> = [HKObjectType.workoutType(), HKQuantityType(.activeEnergyBurned)]
        let read: Set<HKObjectType> = [HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned)]
        store.requestAuthorization(toShare: share, read: read) { [weak self] ok, _ in
            DispatchQueue.main.async { self?.startRecording(allowed: ok) }
        }
    }

    private func startRecording(allowed: Bool) {
        guard allowed, store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
            note = "Not recording: allow Run Coach to save workouts in Settings → Health."
            return
        }
        let config = HKWorkoutConfiguration()
        config.activityType = .traditionalStrengthTraining
        config.locationType = .indoor
        do {
            let s = try HKWorkoutSession(healthStore: store, configuration: config)
            let b = s.associatedWorkoutBuilder()
            b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
            s.delegate = self
            b.delegate = self
            session = s; builder = b
            s.startActivity(with: started)
            b.beginCollection(withStart: started) { _, _ in }
        } catch {
            note = "Not recording: \(error.localizedDescription)"
        }
    }

    /// End the session; save it to Health unless discarded.
    func finish(save: Bool = true) {
        timer?.invalidate(); timer = nil
        savedMinutes = max(1, Int(Date().timeIntervalSince(started) / 60))
        guard let session, let builder else { phase = .done; return }
        phase = .saving
        session.end()
        let end = Date()
        builder.endCollection(withEnd: end) { [weak self] _, _ in
            guard save else {
                builder.discardWorkout()
                DispatchQueue.main.async { self?.phase = .done }
                return
            }
            builder.addMetadata([HKMetadataKeyIndoorWorkout: true, HKMetadataKeyWorkoutBrandName: self?.spec.name ?? "Strength"]) { _, _ in
                builder.finishWorkout { _, error in
                    DispatchQueue.main.async {
                        if error != nil { self?.note = "Couldn't save it to Health." }
                        WKInterfaceDevice.current().play(.success)
                        self?.phase = .done
                    }
                }
            }
        }
    }

    // MARK: Sets and rests

    func setDone() {
        WKInterfaceDevice.current().play(.click)
        if isLastSet { finish(); return }
        phase = .rest
        endsAt = Date().addingTimeInterval(TimeInterval(spec.rest))
    }

    func startHold() {
        phase = .hold
        endsAt = Date().addingTimeInterval(TimeInterval(current.hold))
        WKInterfaceDevice.current().play(.start)
    }

    func addRest(_ s: Int) { endsAt = endsAt.addingTimeInterval(TimeInterval(s)) }

    func next() {
        if set < current.sets { set += 1 } else { ex += 1; set = 1 }
        phase = .work
        WKInterfaceDevice.current().play(.notification)
    }

    private func startTimer() {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
            guard let self else { return }
            let left = self.endsAt.timeIntervalSinceNow
            switch self.phase {
            case .rest:
                if left <= 3.2 && left > 2.7 { WKInterfaceDevice.current().play(.click) }
                if left <= 0 { self.next() }
            case .hold:
                if left <= 0 { self.setDone() }
            default: break
            }
            self.objectWillChange.send()
        }
    }

    // MARK: HealthKit delegates

    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {}
    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { self.note = "Recording stopped: \(error.localizedDescription)" }
    }
    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        let bpm = workoutBuilder.statistics(for: HKQuantityType(.heartRate))?.mostRecentQuantity()?.doubleValue(for: .count().unitDivided(by: .minute()))
        let energy = workoutBuilder.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity()?.doubleValue(for: .kilocalorie())
        DispatchQueue.main.async {
            if let bpm { self.heartRate = Int(bpm.rounded()) }
            if let energy { self.kcal = energy }
        }
    }
}

private let accent = Color(red: 0xf0 / 255, green: 0x61 / 255, blue: 0x2e / 255)

struct StrengthPlayerView: View {
    @StateObject private var s: StrengthSession
    @Environment(\.dismiss) private var dismiss
    @State private var askEnd = false

    init(spec: StrengthSpec) { _s = StateObject(wrappedValue: StrengthSession(spec: spec)) }

    private var inWorkout: Bool { [.work, .hold, .rest].contains(s.phase) }

    var body: some View {
        Group {
            switch s.phase {
            case .ready: ready
            case .work: work
            case .hold: hold
            case .rest: rest
            case .saving: ProgressView("Saving…")
            case .done: done
            }
        }
        .navigationBarBackButtonHidden(inWorkout || s.phase == .saving)
        .toolbar {
            if inWorkout {
                ToolbarItem(placement: .topBarLeading) {
                    Button { askEnd = true } label: { Image(systemName: "xmark") }
                }
            }
        }
        .confirmationDialog("End this workout?", isPresented: $askEnd) {
            Button("End and save") { s.finish(save: true) }
            Button("Discard", role: .destructive) { s.finish(save: false) }
            Button("Keep going", role: .cancel) {}
        }
    }

    private var ready: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text(s.spec.name).font(.title3.weight(.bold))
                Text("\(s.spec.exercises.count) exercises · about \(s.spec.minutes) min").font(.footnote).foregroundStyle(.secondary)
                ForEach(s.spec.exercises) { e in
                    HStack {
                        Text(e.name).font(.footnote).lineLimit(1)
                        Spacer()
                        Text("\(e.sets) × \(e.hold > 0 ? "\(e.hold) s" : e.reps)").font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
                Button { s.begin() } label: {
                    Label("Start", systemImage: "dumbbell.fill").font(.headline).frame(maxWidth: .infinity)
                }
                .tint(accent).buttonStyle(.borderedProminent).padding(.top, 6)
            }
        }
    }

    private var heart: some View {
        HStack(spacing: 4) {
            Image(systemName: "heart.fill").foregroundStyle(.red).symbolEffect(.pulse, options: .repeating, isActive: s.heartRate != nil)
            Text(s.heartRate.map(String.init) ?? "--").font(.footnote.monospacedDigit().weight(.semibold))
        }
    }

    private var work: some View {
        let e = s.current
        return VStack(alignment: .leading, spacing: 4) {
            HStack { Text("Set \(s.set) of \(e.sets)").font(.footnote).foregroundStyle(accent); Spacer(); heart }
            Text(e.name).font(.title3.weight(.bold)).lineLimit(2).minimumScaleFactor(0.7)
            Text(e.hold > 0 ? "Hold \(e.hold) s" : e.reps).font(.title2.weight(.semibold)).minimumScaleFactor(0.6).lineLimit(1)
            if e.kg > 0 { Text("\(e.kg.formatted()) kg\(e.perHand ? " each hand" : "")").font(.footnote).foregroundStyle(.secondary) }
            if let n = s.note { Text(n).font(.caption2).foregroundStyle(.secondary).lineLimit(2) }
            Spacer(minLength: 2)
            Button { e.hold > 0 ? s.startHold() : s.setDone() } label: {
                Text(e.hold > 0 ? "Start hold" : s.isLastSet ? "Done · finish" : "Set done").font(.headline).frame(maxWidth: .infinity)
            }
            .tint(accent).buttonStyle(.borderedProminent)
        }
    }

    private func countdown(total: Int, title: String, color: Color) -> some View {
        let left = max(0, s.endsAt.timeIntervalSinceNow)
        return ZStack {
            Circle().stroke(.white.opacity(0.15), lineWidth: 8)
            Circle().trim(from: 0, to: total > 0 ? left / Double(total) : 0)
                .stroke(color, style: StrokeStyle(lineWidth: 8, lineCap: .round)).rotationEffect(.degrees(-90))
                .animation(.linear(duration: 0.5), value: left)
            VStack(spacing: 0) {
                Text("\(Int(left.rounded(.up)))").font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                Text(title).font(.caption2).foregroundStyle(.secondary)
            }
        }
        .frame(width: 104, height: 104)
    }

    private var hold: some View {
        VStack(spacing: 6) {
            Text(s.current.name).font(.footnote.weight(.semibold)).lineLimit(1)
            countdown(total: s.current.hold, title: "hold", color: accent)
            Button("Stop early") { s.setDone() }.font(.footnote)
        }
    }

    private var rest: some View {
        VStack(spacing: 4) {
            HStack { Text("Rest").font(.footnote.weight(.semibold)).foregroundStyle(.secondary); Spacer(); heart }
            countdown(total: s.spec.rest, title: "seconds", color: Color(red: 0.36, green: 0.62, blue: 1))
            Text("Next: \(s.upNext)").font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
            HStack {
                Button("+15 s") { s.addRest(15) }
                Button("Skip") { s.next() }.tint(accent)
            }
            .font(.footnote)
        }
    }

    private var done: some View {
        ScrollView {
            VStack(spacing: 6) {
                Image(systemName: "checkmark.circle.fill").font(.system(size: 40)).foregroundStyle(.green)
                Text("Strength done").font(.title3.weight(.bold))
                Text("\(s.savedMinutes) min\(s.kcal > 0 ? " · \(Int(s.kcal)) kcal" : "")").font(.footnote).foregroundStyle(.secondary)
                Text(s.note ?? "Saved to Health, so it shows in Fitness. Run Coach on your iPhone ticks it off.").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button("Done") { dismiss() }.padding(.top, 4)
            }
        }
    }
}
