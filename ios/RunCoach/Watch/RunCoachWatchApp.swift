// Run Coach on the Apple Watch: today's session, the week, your paces, what's next, and a Start
// button: runs open in the Workout app with their pace and heart-rate alerts, strength
// runs in Run Coach's own strength player (StrengthPlayer.swift). Both save the session to
// Apple Health, so every session shows in the Fitness app.
// It gets the plan summary from the iPhone app. It keeps no health data of its own: the
// strength player shows heart rate live and saves the finished workout to Health.

import SwiftUI
import WorkoutKit

@main
struct RunCoachWatchApp: App {
    init() { WatchLink.shared.activate() }
    var body: some Scene {
        WindowGroup { HomeView() }
    }
}

final class Model: ObservableObject {
    @Published var snap: Snapshot? = Snapshot.load()
    init() {
        NotificationCenter.default.addObserver(forName: .snapshotChanged, object: nil, queue: .main) { [weak self] _ in
            self?.snap = Snapshot.load()
        }
    }
}

private let accent = Color(red: 0xf0 / 255, green: 0x61 / 255, blue: 0x2e / 255)
private let soft = Color(red: 0xa9 / 255, green: 0xbe / 255, blue: 0xdd / 255)

struct HomeView: View {
    @StateObject private var model = Model()
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    if let snap = model.snap {
                        today(snap)
                        if let w = snap.week { weekRow(w) }
                        if let p = snap.paces { pacesCard(p) }
                        let upcoming = snap.next.filter { $0.date != Snapshot.dayString(Date()) }
                        if !upcoming.isEmpty {
                            Text("Next").font(.footnote.weight(.semibold)).foregroundStyle(soft).padding(.top, 4)
                            ForEach(upcoming.prefix(3)) { r in
                                NavigationLink(value: r) { runRow(r) }.buttonStyle(.plain)
                            }
                        }
                    } else {
                        Text("Open Run Coach on your iPhone to send your plan here.")
                            .font(.body).multilineTextAlignment(.leading)
                    }
                    if let error { Text(error).font(.footnote).foregroundStyle(.red) }
                    // Lab: a test run to see what Health and Fitness keep from a run Run Coach records.
                    NavigationLink { TestRunView() } label: {
                        Label("Test run (lab)", systemImage: "flask").font(.footnote)
                    }
                    .padding(.top, 10)
                }
                .padding(.horizontal, 4)
            }
            .navigationTitle("Run Coach")
            .onAppear { WatchLink.shared.ask() }
            .navigationDestination(for: Snapshot.Run.self) { RunDetail(run: $0) }
        }
    }

    @ViewBuilder private func today(_ snap: Snapshot) -> some View {
        let todayStr = Snapshot.dayString(Date())
        let run = snap.today?.date == todayStr ? snap.today : snap.next.first { $0.date == todayStr }
        VStack(alignment: .leading, spacing: 6) {
            Text("Today").font(.footnote.weight(.semibold)).foregroundStyle(soft)
            if let run {
                Text(run.title).font(.title3.weight(.bold)).lineLimit(2)
                ForEach(run.parts.prefix(4), id: \.self) { Text($0).font(.footnote).foregroundStyle(.secondary) }
                if run.done {
                    Label("Done", systemImage: "checkmark.circle.fill").foregroundStyle(soft)
                } else {
                    StartButton(run: run, error: $error)
                }
            } else {
                Text("Rest day").font(.title3.weight(.bold))
                Text("Recovery is when the fitness is built.").font(.footnote).foregroundStyle(.secondary)
            }
        }
    }

    private func weekRow(_ w: Snapshot.Week) -> some View {
        HStack(spacing: 10) {
            ZStack {
                Circle().stroke(.white.opacity(0.18), lineWidth: 5)
                Circle().trim(from: 0, to: w.runs > 0 ? Double(w.done) / Double(w.runs) : 0)
                    .stroke(accent, style: StrokeStyle(lineWidth: 5, lineCap: .round)).rotationEffect(.degrees(-90))
            }.frame(width: 34, height: 34)
            VStack(alignment: .leading, spacing: 0) {
                Text("\(w.done) of \(w.runs) runs").font(.headline)
                Text("Week \(w.n) of \(w.of)").font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(.top, 4)
    }

    /// Easy, threshold, interval and half-marathon pace, to glance at before a run.
    private func pacesCard(_ p: Snapshot.Paces) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text("Paces").font(.footnote.weight(.semibold)).foregroundStyle(soft)
                Spacer()
                Text("per km").font(.caption2).foregroundStyle(.secondary)
            }
            ForEach(p.rows, id: \.self) { row in
                HStack {
                    Text(row.name).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                    Spacer()
                    Text(row.value).font(.footnote.monospacedDigit().weight(.semibold))
                }
            }
            Text("Half marathon now: \(p.half)").font(.caption2).foregroundStyle(.secondary).padding(.top, 2)
        }
        .padding(.vertical, 6).padding(.horizontal, 8)
        .background(RoundedRectangle(cornerRadius: 10).fill(.white.opacity(0.08)))
        .padding(.top, 4)
    }

    private func runRow(_ r: Snapshot.Run) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 0) {
                Text(r.day).font(.footnote).foregroundStyle(.secondary)
                Text(r.title).font(.body.weight(.medium)).lineLimit(1)
            }
            Spacer()
            if let m = r.mins { Text("\(m) min").font(.footnote).foregroundStyle(.secondary) }
        }
        .padding(.vertical, 6).padding(.horizontal, 8)
        .background(RoundedRectangle(cornerRadius: 10).fill(.white.opacity(0.08)))
    }
}

struct RunDetail: View {
    let run: Snapshot.Run
    @State private var error: String?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text(run.day).font(.footnote).foregroundStyle(.secondary)
                Text(run.title).font(.title3.weight(.bold))
                ForEach(run.parts, id: \.self) { Text($0).font(.footnote) }
                StartButton(run: run, error: $error).padding(.top, 6)
                if let error { Text(error).font(.footnote).foregroundStyle(.red) }
            }
        }
    }
}

/// Runs open in Apple's Workout app with their steps and alerts (WorkoutKit).
/// Strength opens Run Coach's own strength player on the Watch.
struct StartButton: View {
    let run: Snapshot.Run
    @Binding var error: String?
    var body: some View {
        if run.kind == "strength", let spec = Snapshot.workoutSpec(for: run.id).flatMap(StrengthSpec.init) {
            NavigationLink { StrengthPlayerView(spec: spec) } label: {
                Label("Start", systemImage: "dumbbell.fill").font(.headline).frame(maxWidth: .infinity)
            }
            .tint(accent)
            .buttonStyle(.borderedProminent)
        } else {
            workoutAppButton
        }
    }
    private var workoutAppButton: some View {
        Button {
            Task {
                guard let spec = Snapshot.workoutSpec(for: run.id) else {
                    error = "This session has no steps to send."
                    return
                }
                let plan: WorkoutPlan
                if let s = WatchPlans.strengthWorkout(spec) { plan = WorkoutPlan(.goal(s)) }
                else if let w = WatchPlans.customWorkout(spec) { plan = WorkoutPlan(.custom(w)) }
                else { error = "This session has no steps to send."; return }
                do { try await plan.openInWorkoutApp() }
                catch { self.error = "Couldn't open the Workout app." }
            }
        } label: {
            Label("Start", systemImage: run.kind == "strength" ? "dumbbell.fill" : "figure.run")
                .font(.headline).frame(maxWidth: .infinity)
        }
        .tint(accent)
        .buttonStyle(.borderedProminent)
    }
}
