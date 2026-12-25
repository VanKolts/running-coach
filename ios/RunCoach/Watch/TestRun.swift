// A test run, to find out what Apple Health and the Fitness app keep when a run is
// recorded by Run Coach itself instead of Apple's Workout app. It records an outdoor run
// the way a Run Coach run player would: a workout session with live data from the Watch,
// the GPS route, and a split marker at every km. Everything is saved to Health only.
//
// The run is tagged "RCTestRun" so the phone leaves it out of the training log; the
// phone's You → Workout data check compares it with Workout-app runs.

import SwiftUI
import HealthKit
import CoreLocation
import WatchKit

final class TestRunSession: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate, CLLocationManagerDelegate {
    enum Phase { case ready, running, saving, done }
    @Published var phase: Phase = .ready
    @Published var elapsed: TimeInterval = 0
    @Published var meters: Double = 0
    @Published var bpm: Double = 0
    @Published var gpsPoints = 0
    @Published var kms = 0
    @Published var note: String?

    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var route: HKWorkoutRouteBuilder?
    private let loc = CLLocationManager()
    private var timer: Timer?
    private var started = Date()
    private var lastKmAt = Date()

    // Everything a running workout can carry, so the test shows what gets kept.
    private let share: Set<HKSampleType> = [
        HKObjectType.workoutType(), HKSeriesType.workoutRoute(),
        HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned), HKQuantityType(.distanceWalkingRunning),
        HKQuantityType(.stepCount), HKQuantityType(.runningSpeed), HKQuantityType(.runningStrideLength),
        HKQuantityType(.runningVerticalOscillation), HKQuantityType(.runningGroundContactTime), HKQuantityType(.runningPower),
    ]

    func begin() {
        guard HKHealthStore.isHealthDataAvailable() else { note = "Health isn't available."; return }
        loc.delegate = self
        loc.requestWhenInUseAuthorization()
        store.requestAuthorization(toShare: share, read: Set(share.map { $0 as HKObjectType })) { [weak self] ok, _ in
            DispatchQueue.main.async { self?.start(allowed: ok) }
        }
    }

    private func start(allowed: Bool) {
        guard allowed, store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
            note = "Allow Run Coach to save workouts in Settings → Health, then try again."
            return
        }
        let config = HKWorkoutConfiguration()
        config.activityType = .running
        config.locationType = .outdoor
        do {
            let s = try HKWorkoutSession(healthStore: store, configuration: config)
            let b = s.associatedWorkoutBuilder()
            b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
            s.delegate = self
            b.delegate = self
            session = s; builder = b
            route = HKWorkoutRouteBuilder(healthStore: store, device: nil)
            started = Date(); lastKmAt = started
            s.startActivity(with: started)
            b.beginCollection(withStart: started) { _, _ in }
            loc.desiredAccuracy = kCLLocationAccuracyBest
            loc.activityType = .fitness
            loc.startUpdatingLocation()
            phase = .running
            WKInterfaceDevice.current().play(.start)
            timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
                guard let self else { return }
                self.elapsed = Date().timeIntervalSince(self.started)
            }
        } catch {
            note = "Couldn't start: \(error.localizedDescription)"
        }
    }

    /// End the run and save it, with its route and km splits.
    func finish(save: Bool) {
        timer?.invalidate(); timer = nil
        loc.stopUpdatingLocation()
        guard let session, let builder else { phase = .done; return }
        phase = .saving
        session.end()
        builder.endCollection(withEnd: Date()) { [weak self] _, _ in
            guard let self else { return }
            guard save else {
                builder.discardWorkout()
                self.route?.discard()
                DispatchQueue.main.async { self.phase = .done; self.note = "Thrown away." }
                return
            }
            builder.addMetadata([HKMetadataKeyIndoorWorkout: false, HKMetadataKeyWorkoutBrandName: "Run Coach test run", "RCTestRun": true]) { _, _ in
                builder.finishWorkout { workout, error in
                    guard let workout else {
                        DispatchQueue.main.async { self.note = "Couldn't save: \(error?.localizedDescription ?? "unknown")"; self.phase = .done }
                        return
                    }
                    self.route?.finishRoute(with: workout, metadata: nil) { _, routeError in
                        DispatchQueue.main.async {
                            if routeError != nil { self.note = "Saved, but the route didn't save." }
                            WKInterfaceDevice.current().play(.success)
                            self.phase = .done
                        }
                    }
                }
            }
        }
    }

    // MARK: Live data

    func workoutBuilder(_ b: HKLiveWorkoutBuilder, didCollectDataOf types: Set<HKSampleType>) {
        let hr = b.statistics(for: HKQuantityType(.heartRate))?.mostRecentQuantity()?.doubleValue(for: .count().unitDivided(by: .minute()))
        let m = b.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .meter())
        DispatchQueue.main.async {
            if let hr { self.bpm = hr }
            if let m { self.meters = m; self.markKm() }
        }
    }
    func workoutBuilderDidCollectEvent(_ b: HKLiveWorkoutBuilder) {}

    /// A split for each whole km, saved as a segment like the Workout app's splits.
    private func markKm() {
        guard let builder, Int(meters / 1000) > kms else { return }
        kms += 1
        let now = Date()
        let ev = HKWorkoutEvent(type: .segment, dateInterval: DateInterval(start: lastKmAt, end: now), metadata: ["km": kms])
        lastKmAt = now
        builder.addWorkoutEvents([ev]) { _, _ in }
        WKInterfaceDevice.current().play(.notification)
    }

    func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let good = locations.filter { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy <= 50 }
        guard !good.isEmpty, phase == .running else { return }
        route?.insertRouteData(good) { _, _ in }
        DispatchQueue.main.async { self.gpsPoints += good.count }
    }
    func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}

    func workoutSession(_ s: HKWorkoutSession, didChangeTo to: HKWorkoutSessionState, from: HKWorkoutSessionState, date: Date) {}
    func workoutSession(_ s: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { self.note = "Session stopped: \(error.localizedDescription)" }
    }
}

private let accent = Color(red: 0xf0 / 255, green: 0x61 / 255, blue: 0x2e / 255)

struct TestRunView: View {
    @StateObject private var s = TestRunSession()
    @State private var confirmEnd = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                switch s.phase {
                case .ready:
                    Text("Test run").font(.title3.weight(.bold))
                    Text("Records an outdoor run in Run Coach, so we can see what Health and Fitness keep. Go outside, wait for GPS, run or walk 5–10 min.")
                        .font(.footnote).foregroundStyle(.secondary)
                    Button { s.begin() } label: { Label("Start", systemImage: "figure.run").font(.headline).frame(maxWidth: .infinity) }
                        .tint(accent).buttonStyle(.borderedProminent)
                case .running:
                    Text(time(s.elapsed)).font(.system(size: 40, weight: .bold, design: .rounded).monospacedDigit())
                    Text(String(format: "%.2f km", s.meters / 1000)).font(.title3.monospacedDigit())
                    HStack {
                        Label(s.bpm > 0 ? "\(Int(s.bpm))" : "–", systemImage: "heart.fill").foregroundStyle(.red)
                        Spacer()
                        Text(pace).font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
                    }
                    Text("GPS points \(s.gpsPoints) · splits \(s.kms)").font(.caption2).foregroundStyle(.secondary)
                    Button(role: .destructive) { confirmEnd = true } label: { Text("End").font(.headline).frame(maxWidth: .infinity) }
                        .buttonStyle(.bordered)
                case .saving:
                    ProgressView("Saving…")
                case .done:
                    Text("Done").font(.title3.weight(.bold))
                    Text("Now look at it in the Fitness app, and on the phone in Run Coach → You → Workout data check.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if let n = s.note { Text(n).font(.footnote).foregroundStyle(.orange) }
            }
        }
        .confirmationDialog("End the test run?", isPresented: $confirmEnd) {
            Button("Save") { s.finish(save: true) }
            Button("Throw away", role: .destructive) { s.finish(save: false) }
            Button("Keep going", role: .cancel) {}
        }
    }

    private var pace: String {
        guard s.meters > 50 else { return "–:–– /km" }
        let sec = s.elapsed / (s.meters / 1000)
        return String(format: "%d:%02d /km", Int(sec) / 60, Int(sec) % 60)
    }
    private func time(_ t: TimeInterval) -> String { String(format: "%d:%02d", Int(t) / 60, Int(t) % 60) }
}
