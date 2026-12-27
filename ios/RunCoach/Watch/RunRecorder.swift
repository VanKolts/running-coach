// Run Coach's own run recorder on the Watch. It follows the session's steps (a buzz at
// each change, a nudge when heart rate or pace drifts out of range for a while), and on
// a saved route with checkpoints it calls out the gap to your ghost as you pass each
// one: your best hard run there on hard days, your typical run on easy days.
//
// It records like the Workout app: a workout session with live heart rate and distance,
// the GPS route, and a split at every km, all saved to Apple Health only, so the run
// shows in Fitness and comes into Run Coach on the phone like any other. The saved run
// carries the planned session's id, so the phone links it to the right session.
// The Workout app stays as the other way to start a run.

import SwiftUI
import HealthKit
import CoreLocation
import WatchKit

struct RunStep: Codable, Hashable {
    var name: String
    var seconds: Double?
    var meters: Double?
    var alert: String?        // "hr" (bpm) or "speed" (metres per second)
    var lo: Double?
    var hi: Double?
    var recovery = false
}

struct RunCheckpoint: Codable, Hashable {
    let name: String
    let lat: Double
    let lon: Double
    let t: Double?            // when your ghost got here, seconds from its start
    var location: CLLocation { CLLocation(latitude: lat, longitude: lon) }
}

/// What to run, made from the phone's workout description (see js/native.js).
struct RunPlan: Codable {
    let sessionId: String?
    let title: String
    let steps: [RunStep]
    let routeName: String?
    let ghost: String?        // "your best" or "usual"; nil without a timed run there
    let lapT: Double?
    let checkpoints: [RunCheckpoint]

    init(spec: [String: Any], sessionId: String?, title: String) {
        self.sessionId = sessionId
        self.title = String(title.prefix(60))
        let body = spec["plain"] as? [String: Any] ?? spec
        var out: [RunStep] = []
        if let w = body["warmup"] as? [String: Any] { out.append(Self.step(w)) }
        for b in body["blocks"] as? [[String: Any]] ?? [] {
            let reps = max(1, min(50, Int(WatchPlans.num(b["iterations"]) ?? 1)))
            let inner = (b["steps"] as? [[String: Any]] ?? []).map(Self.step)
            for i in 0..<reps {
                for var s in inner {
                    if reps > 1 && !s.recovery { s.name = "\(s.name) \(i + 1)/\(reps)" }
                    out.append(s)
                }
            }
        }
        if let c = body["cooldown"] as? [String: Any] { out.append(Self.step(c)) }
        steps = out.isEmpty ? [RunStep(name: "Run")] : out
        let r = spec["route"] as? [String: Any]
        routeName = r?["name"] as? String
        ghost = r?["ghost"] as? String
        lapT = WatchPlans.num(r?["lapT"])
        checkpoints = (r?["cps"] as? [[String: Any]] ?? []).compactMap { c in
            guard let name = c["name"] as? String, let lat = WatchPlans.num(c["lat"]), let lon = WatchPlans.num(c["lon"]),
                  abs(lat) <= 90, abs(lon) <= 180 else { return nil }
            return RunCheckpoint(name: String(name.prefix(30)), lat: lat, lon: lon, t: WatchPlans.num(c["t"]))
        }
    }

    private static func step(_ d: [String: Any]) -> RunStep {
        var s = RunStep(name: String((d["name"] as? String ?? "Run").prefix(40)))
        if let v = WatchPlans.num(d["seconds"]), v > 0, v < 6 * 3600 { s.seconds = v }
        else if let v = WatchPlans.num(d["meters"]), v > 0, v < 100_000 { s.meters = v }
        s.recovery = (d["purpose"] as? String) == "recovery"
        if let a = d["alert"] as? [String: Any], let type = a["type"] as? String, ["hr", "speed"].contains(type),
           let lo = WatchPlans.num(a["lo"]), let hi = WatchPlans.num(a["hi"]), lo > 0, lo < hi {
            s.alert = type; s.lo = lo; s.hi = hi
        }
        return s
    }
}

final class RunRecorder: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate, CLLocationManagerDelegate {
    static let shared = RunRecorder()

    enum Phase { case ready, running, paused, saving, done }
    struct Callout: Hashable { let name: String; let at: TimeInterval; let gap: TimeInterval?; let ghost: String? }

    @Published private(set) var phase: Phase = .ready
    @Published private(set) var plan: RunPlan?
    @Published private(set) var elapsed: TimeInterval = 0
    @Published private(set) var meters: Double = 0
    @Published private(set) var bpm: Double = 0
    @Published private(set) var speed: Double = 0          // over the last 30 s
    @Published private(set) var stepIndex = 0
    @Published private(set) var stepStartT: TimeInterval = 0
    @Published private(set) var stepStartM: Double = 0
    @Published private(set) var off = 0                     // −1 under the range, +1 over
    @Published private(set) var banner: String?
    @Published private(set) var callouts: [Callout] = []
    @Published private(set) var gpsReady = false
    @Published var note: String?

    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var route: HKWorkoutRouteBuilder?
    private let loc = CLLocationManager()
    private var timer: Timer?
    private var bannerUntil: TimeInterval = 0
    private var trail: [(t: TimeInterval, m: Double)] = []
    private var offSince: TimeInterval?
    private var lastNudge: TimeInterval = -999
    private var passes = 0
    private var justPassed: Int?
    private var kms = 0
    private var lastKmAt = Date()
    private var lastKmT: TimeInterval = 0

    private let share: Set<HKSampleType> = [
        HKObjectType.workoutType(), HKSeriesType.workoutRoute(),
        HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned), HKQuantityType(.distanceWalkingRunning),
        HKQuantityType(.stepCount), HKQuantityType(.runningSpeed), HKQuantityType(.runningStrideLength),
        HKQuantityType(.runningVerticalOscillation), HKQuantityType(.runningGroundContactTime), HKQuantityType(.runningPower),
    ]

    var step: RunStep? {
        guard let plan, stepIndex < plan.steps.count else { return nil }
        return plan.steps[stepIndex]
    }
    var inRun: Bool { phase == .running || phase == .paused }

    // MARK: Before the start

    /// Shows the plan and starts the GPS early, so it has a fix by the time you start.
    func prepare(_ p: RunPlan) {
        guard phase == .ready || phase == .done else { return }
        plan = p; phase = .ready; callouts = []; note = nil; gpsReady = false
        loc.delegate = self
        loc.desiredAccuracy = kCLLocationAccuracyBest
        loc.activityType = .fitness
        loc.requestWhenInUseAuthorization()
        loc.startUpdatingLocation()
    }

    /// Back on the home screen without starting.
    func cancelPrepare() {
        guard phase == .ready || phase == .done else { return }
        loc.stopUpdatingLocation()
        phase = .ready; plan = nil
    }

    private var starting = false

    func begin() {
        // Once only, however many times Start is tapped while Health is asking.
        guard phase == .ready, let p = plan, !starting else { return }
        guard HKHealthStore.isHealthDataAvailable() else { note = "Health isn't available on this Watch."; return }
        starting = true
        store.requestAuthorization(toShare: share, read: Set(share.map { $0 as HKObjectType })) { [weak self] _, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                self.starting = false
                // The permission sheet can take the run screen away for a moment; keep the plan.
                if self.plan == nil { self.plan = p }
                if self.phase == .ready { self.start() }
            }
        }
    }

    private func start() {
        guard store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
            note = "Allow Run Coach to save workouts: Settings → Health → Apps → Run Coach."
            return
        }
        let config = HKWorkoutConfiguration()
        config.activityType = .running
        config.locationType = .outdoor
        do {
            let s = try HKWorkoutSession(healthStore: store, configuration: config)
            let b = s.associatedWorkoutBuilder()
            b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
            attach(s, b)
            let now = Date()
            s.startActivity(with: now)
            b.beginCollection(withStart: now) { _, _ in }
            reset(at: 0)
            elapsed = 0; meters = 0; bpm = 0; speed = 0
            phase = .running
            WKInterfaceDevice.current().play(.start)
            if let first = step { show(first.name) }
            save()
        } catch {
            note = "Couldn't start: \(error.localizedDescription)"
        }
    }

    private func attach(_ s: HKWorkoutSession, _ b: HKLiveWorkoutBuilder) {
        s.delegate = self
        b.delegate = self
        session = s; builder = b
        route = HKWorkoutRouteBuilder(healthStore: store, device: nil)
        loc.delegate = self
        loc.desiredAccuracy = kCLLocationAccuracyBest
        loc.activityType = .fitness
        loc.startUpdatingLocation()
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
    }

    private func reset(at t: TimeInterval) {
        stepIndex = 0; stepStartT = t; stepStartM = 0; passes = 0; justPassed = nil; kms = 0
        lastKmAt = Date(); lastKmT = t; trail = []; callouts = []; offSince = nil; lastNudge = -999; banner = nil
    }

    // MARK: During the run

    func pause() { guard phase == .running else { return }; session?.pause(); phase = .paused; save() }
    func resume() { guard phase == .paused else { return }; session?.resume(); phase = .running; save() }

    /// For a step with no time or distance, or to move on early.
    func nextStep() {
        guard inRun, step != nil else { return }
        advance()
    }

    private func tick() {
        guard let builder, inRun else { return }
        elapsed = builder.elapsedTime
        guard phase == .running else { return }
        if let s = step {
            let doneT = s.seconds.map { elapsed - stepStartT >= $0 } ?? false
            let doneM = s.meters.map { meters - stepStartM >= $0 } ?? false
            if doneT || doneM { advance() }
        }
        checkRange()
        if banner != nil, elapsed > bannerUntil { banner = nil }
        if Int(elapsed) % 15 == 0 { save() }
    }

    private func advance() {
        stepIndex += 1
        stepStartT = elapsed; stepStartM = meters
        offSince = nil; off = 0
        if let s = step {
            WKInterfaceDevice.current().play(s.recovery ? .stop : .start)
            show(s.name)
        } else {
            WKInterfaceDevice.current().play(.success)
            show("Session done. Keep going, or End.")
        }
        save()
    }

    /// A nudge when heart rate or pace has been out of range for 15 s, at most once a
    /// minute. Easy heart rate only nudges when it's too high: running slower is fine.
    private func checkRange() {
        guard let s = step, let type = s.alert, let lo = s.lo, let hi = s.hi, elapsed - stepStartT > 20 else { off = 0; return }
        let v = type == "hr" ? bpm : speed
        guard v > 0 else { off = 0; return }
        var o = v < lo ? -1 : v > hi ? 1 : 0
        if type == "hr" && o < 0 { o = 0 }
        off = o
        guard o != 0 else { offSince = nil; return }
        let since = offSince ?? elapsed
        offSince = since
        guard elapsed - since >= 15, elapsed - lastNudge >= 60 else { return }
        lastNudge = elapsed
        WKInterfaceDevice.current().play(o > 0 ? .directionDown : .directionUp)
        if type == "hr" { show("Heart rate high: ease off") }
        else { show(o > 0 ? "A bit fast: ease off" : "A bit slow: pick it up") }
    }

    private func show(_ text: String, for seconds: TimeInterval = 6) {
        banner = text
        bannerUntil = elapsed + seconds
    }

    /// Passing a checkpoint (within 30 m), in route order. Nothing else counts until you
    /// are 60 m past it, and with three or more checkpoints one missed can be skipped
    /// (with two, a skip would land back on the one just passed).
    private func checkpoint(_ here: CLLocation) {
        guard let plan, !plan.checkpoints.isEmpty, phase == .running else { return }
        let n = plan.checkpoints.count
        if let last = justPassed {
            if here.distance(from: plan.checkpoints[last].location) < 60 { return }
            justPassed = nil
        }
        for ahead in 0..<(n >= 3 ? 2 : 1) {
            let index = (passes + ahead) % n
            let cp = plan.checkpoints[index]
            guard here.distance(from: cp.location) <= 30 else { continue }
            passes += ahead + 1
            justPassed = index
            let lap = (passes - 1) / n
            var gap: TimeInterval?
            if let t = cp.t, lap == 0 || plan.lapT != nil { gap = elapsed - (t + Double(lap) * (plan.lapT ?? 0)) }
            let c = Callout(name: cp.name, at: elapsed, gap: gap, ghost: plan.ghost)
            callouts.append(c)
            WKInterfaceDevice.current().play(.notification)
            show(Self.words(c), for: 10)
            save()
            return
        }
    }

    static func words(_ c: Callout) -> String {
        guard let gap = c.gap, let ghost = c.ghost else { return "\(c.name) · \(clock(c.at))" }
        if abs(gap) < 3 { return "\(c.name) · level with \(ghost)" }
        return "\(c.name) · \(clock(abs(gap))) \(gap < 0 ? "ahead of" : "behind") \(ghost)"
    }

    /// A split for each whole km, saved like the Workout app's.
    private func markKm() {
        guard let builder, Int(meters / 1000) > kms else { return }
        kms += 1
        let now = Date()
        builder.addWorkoutEvents([HKWorkoutEvent(type: .segment, dateInterval: DateInterval(start: lastKmAt, end: now), metadata: ["km": kms])]) { _, _ in }
        if banner == nil { show("Km \(kms) · \(Self.clock(elapsed - lastKmT))", for: 5) }
        lastKmAt = now; lastKmT = elapsed
    }

    // MARK: The end

    func finish(save keep: Bool) {
        timer?.invalidate(); timer = nil
        loc.stopUpdatingLocation()
        guard let session, let builder else { phase = .done; clearSaved(); return }
        phase = .saving
        session.end()
        let id = plan?.sessionId
        builder.endCollection(withEnd: Date()) { [weak self] _, _ in
            guard let self else { return }
            guard keep else {
                builder.discardWorkout()
                self.route?.discard()
                DispatchQueue.main.async { self.ended("Thrown away.") }
                return
            }
            var meta: [String: Any] = [HKMetadataKeyIndoorWorkout: false, HKMetadataKeyWorkoutBrandName: "Run Coach"]
            if let id, !id.isEmpty { meta["RCSession"] = String(id.prefix(80)) }
            builder.addMetadata(meta) { _, _ in
                builder.finishWorkout { workout, error in
                    guard let workout else {
                        DispatchQueue.main.async { self.ended("Couldn't save: \(error?.localizedDescription ?? "unknown error")") }
                        return
                    }
                    self.route?.finishRoute(with: workout, metadata: nil) { _, routeError in
                        DispatchQueue.main.async {
                            WKInterfaceDevice.current().play(.success)
                            self.ended(routeError != nil ? "Saved, but the route didn't save." : nil)
                        }
                    }
                }
            }
        }
    }

    private func ended(_ message: String?) {
        note = message
        phase = .done
        session = nil; builder = nil; route = nil
        clearSaved()
    }

    /// After the summary: ready for the next run.
    func close() {
        guard phase == .done else { return }
        phase = .ready; plan = nil; callouts = []; note = nil
    }

    // MARK: If the app stops mid-run

    private let savedKey = "runcoach.recorder"
    private struct Saved: Codable { let plan: RunPlan; let step: Int; let stepT: Double; let stepM: Double; let passes: Int; let paused: Bool }

    private func save() {
        guard let plan, inRun else { return }
        let s = Saved(plan: plan, step: stepIndex, stepT: stepStartT, stepM: stepStartM, passes: passes, paused: phase == .paused)
        UserDefaults.standard.set(try? JSONEncoder().encode(s), forKey: savedKey)
    }
    private func clearSaved() { UserDefaults.standard.removeObject(forKey: savedKey) }

    /// watchOS restarts the app with the run still going (after a crash or restart): pick
    /// it up where it was. The route recorded before the restart is lost; the rest isn't.
    func recover(_ s: HKWorkoutSession) {
        guard s.workoutConfiguration.activityType == .running,
              let data = UserDefaults.standard.data(forKey: savedKey),
              let saved = try? JSONDecoder().decode(Saved.self, from: data) else {
            // Not a run this recorder knows (a strength session, or its notes are gone):
            // save what was recorded rather than leave it running in the background.
            let b = s.associatedWorkoutBuilder()
            s.end()
            b.endCollection(withEnd: Date()) { _, _ in b.finishWorkout { _, _ in } }
            return
        }
        plan = saved.plan
        attach(s, s.associatedWorkoutBuilder())
        elapsed = builder?.elapsedTime ?? 0
        reset(at: elapsed)
        stepIndex = saved.step; stepStartT = saved.stepT; stepStartM = saved.stepM; passes = saved.passes
        phase = s.state == .paused || saved.paused ? .paused : .running
        note = "Picked up after a restart."
    }

    // MARK: Live data

    func workoutBuilder(_ b: HKLiveWorkoutBuilder, didCollectDataOf types: Set<HKSampleType>) {
        let hr = b.statistics(for: HKQuantityType(.heartRate))?.mostRecentQuantity()?.doubleValue(for: .count().unitDivided(by: .minute()))
        let m = b.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .meter())
        let t = b.elapsedTime
        DispatchQueue.main.async {
            if let hr { self.bpm = hr }
            if let m {
                self.meters = m
                self.trail.append((t, m))
                self.trail.removeAll { t - $0.t > 30 }
                if let a = self.trail.first, t - a.t >= 10 { self.speed = (m - a.m) / (t - a.t) }
                self.markKm()
            }
        }
    }
    func workoutBuilderDidCollectEvent(_ b: HKLiveWorkoutBuilder) {}

    func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let good = locations.filter { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy <= 50 }
        guard let last = good.last else { return }
        DispatchQueue.main.async {
            if last.horizontalAccuracy <= 20 { self.gpsReady = true }
            guard self.inRun else { return }
            self.route?.insertRouteData(good) { _, _ in }
            self.checkpoint(last)
        }
    }
    func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}

    func workoutSession(_ s: HKWorkoutSession, didChangeTo to: HKWorkoutSessionState, from: HKWorkoutSessionState, date: Date) {
        DispatchQueue.main.async {
            if to == .paused, self.phase == .running { self.phase = .paused }
            if to == .running, self.phase == .paused { self.phase = .running }
        }
    }
    func workoutSession(_ s: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { self.note = "The workout stopped: \(error.localizedDescription)" }
    }

    static func clock(_ t: TimeInterval) -> String {
        let s = Int(max(0, t).rounded())
        return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
    }
}

private let accent = Color(red: 0xf0 / 255, green: 0x61 / 255, blue: 0x2e / 255)
private let soft = Color(red: 0xa9 / 255, green: 0xbe / 255, blue: 0xdd / 255)

struct RunRecorderView: View {
    let plan: RunPlan?
    @ObservedObject private var rec = RunRecorder.shared
    @Environment(\.dismiss) private var dismiss
    @State private var askEnd = false

    init(plan: RunPlan?) { self.plan = plan }

    var body: some View {
        Group {
            switch rec.phase {
            case .ready: ready
            case .running, .paused:
                TabView { metrics; controls }.tabViewStyle(.verticalPage)
            case .saving: ProgressView("Saving…")
            case .done: summary
            }
        }
        .navigationBarBackButtonHidden(rec.inRun || rec.phase == .saving)
        .onAppear { if let plan, rec.phase == .ready { rec.prepare(plan) } }
        .onDisappear { if rec.phase == .ready { rec.cancelPrepare() } }
        .confirmationDialog("End the run?", isPresented: $askEnd) {
            Button("End and save") { rec.finish(save: true) }
            Button("Throw away", role: .destructive) { rec.finish(save: false) }
            Button("Keep going", role: .cancel) {}
        }
    }

    private var ready: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text(rec.plan?.title ?? "Run").font(.title3.weight(.bold)).lineLimit(2)
                if let p = rec.plan {
                    Text(p.steps.count == 1 ? "One step" : "\(p.steps.count) steps").font(.footnote).foregroundStyle(.secondary)
                    if !p.checkpoints.isEmpty {
                        Text("Calls out \(p.checkpoints.map(\.name).joined(separator: ", "))\(p.ghost.map { " against \($0)" } ?? "")")
                            .font(.footnote).foregroundStyle(soft)
                    }
                }
                Label(rec.gpsReady ? "GPS ready" : "Finding GPS…", systemImage: rec.gpsReady ? "location.fill" : "location")
                    .font(.footnote).foregroundStyle(rec.gpsReady ? Color.green : Color.secondary)
                Button { rec.begin() } label: {
                    Label("Start", systemImage: "figure.run").font(.headline).frame(maxWidth: .infinity)
                }
                .tint(accent).buttonStyle(.borderedProminent).padding(.top, 4)
                Text("Recorded by Run Coach and saved to Health, so it shows in Fitness too.")
                    .font(.caption2).foregroundStyle(.secondary)
                if let n = rec.note { Text(n).font(.footnote).foregroundStyle(.orange) }
            }
        }
    }

    private var stepLine: String {
        guard let s = rec.step else { return "Session done" }
        if let sec = s.seconds { return "\(s.name) · \(RunRecorder.clock(sec - (rec.elapsed - rec.stepStartT))) left" }
        if let m = s.meters { return "\(s.name) · \(String(format: "%.2f", max(0, m - (rec.meters - rec.stepStartM)) / 1000)) km left" }
        return s.name
    }

    private var pace: String {
        guard rec.speed > 0.5 else { return "–:––" }
        return RunRecorder.clock(1000 / rec.speed)
    }

    private var metrics: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let b = rec.banner {
                Text(b).font(.footnote.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.8)
                    .padding(.horizontal, 6).padding(.vertical, 4).frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 8).fill(accent))
            } else {
                Text(stepLine).font(.footnote).foregroundStyle(accent).lineLimit(2)
            }
            Text(RunRecorder.clock(rec.elapsed))
                .font(.system(size: 40, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(rec.phase == .paused ? Color.secondary : Color.primary)
            Text(String(format: "%.2f km", rec.meters / 1000)).font(.title3.monospacedDigit())
            HStack {
                Text("\(pace) /km").font(.footnote.monospacedDigit())
                    .foregroundStyle(rec.step?.alert == "speed" && rec.off != 0 ? Color.orange : Color.secondary)
                Spacer()
                Label(rec.bpm > 0 ? "\(Int(rec.bpm))" : "–", systemImage: "heart.fill")
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(rec.step?.alert == "hr" && rec.off != 0 ? .orange : .red)
            }
            if rec.phase == .paused { Text("Paused").font(.footnote.weight(.semibold)).foregroundStyle(.yellow) }
        }
    }

    private var controls: some View {
        ScrollView {
            VStack(spacing: 8) {
                if rec.phase == .paused {
                    Button { rec.resume() } label: { Label("Resume", systemImage: "play.fill").frame(maxWidth: .infinity) }
                        .tint(.green).buttonStyle(.borderedProminent)
                } else {
                    Button { rec.pause() } label: { Label("Pause", systemImage: "pause.fill").frame(maxWidth: .infinity) }
                        .tint(.yellow).buttonStyle(.bordered)
                }
                if rec.step != nil {
                    Button { rec.nextStep() } label: { Label("Next step", systemImage: "forward.end.fill").frame(maxWidth: .infinity) }
                        .buttonStyle(.bordered)
                }
                Button(role: .destructive) { askEnd = true } label: { Label("End", systemImage: "xmark").frame(maxWidth: .infinity) }
                    .buttonStyle(.bordered)
                if let n = rec.note { Text(n).font(.caption2).foregroundStyle(.orange) }
            }
        }
    }

    private var summary: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text("Run done").font(.title3.weight(.bold))
                Text("\(RunRecorder.clock(rec.elapsed)) · \(String(format: "%.2f km", rec.meters / 1000))").font(.headline.monospacedDigit())
                if rec.meters > 100 {
                    Text("\(RunRecorder.clock(rec.elapsed / (rec.meters / 1000))) /km on average").font(.footnote).foregroundStyle(.secondary)
                }
                if !rec.callouts.isEmpty {
                    Text("Checkpoints").font(.footnote.weight(.semibold)).foregroundStyle(soft).padding(.top, 4)
                    ForEach(rec.callouts, id: \.self) { c in Text(RunRecorder.words(c)).font(.footnote) }
                }
                Text(rec.note ?? "Saved to Health. Run Coach on the phone adds it when it next syncs.")
                    .font(.footnote).foregroundStyle(rec.note == nil ? Color.secondary : Color.orange).padding(.top, 4)
                Button { rec.close(); dismiss() } label: { Text("Close").frame(maxWidth: .infinity) }
                    .buttonStyle(.bordered).padding(.top, 4)
            }
        }
    }
}
