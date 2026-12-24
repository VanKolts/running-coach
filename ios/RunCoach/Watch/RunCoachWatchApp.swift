// Run Coach on the Apple Watch: today's run, the week, what's next, and a Start button
// that opens the session (with its pace and heart-rate alerts) in the Workout app.
// It gets the plan summary from the iPhone app; it holds no health data.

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
                        let upcoming = snap.next.filter { $0.date != Snapshot.dayString(Date()) }
                        if !upcoming.isEmpty {
                            Text("NEXT").font(.system(size: 12, weight: .semibold)).foregroundStyle(soft).padding(.top, 4)
                            ForEach(upcoming.prefix(3)) { r in
                                NavigationLink(value: r) { runRow(r) }.buttonStyle(.plain)
                            }
                        }
                    } else {
                        Text("Open Run Coach on your iPhone to send your plan here.")
                            .font(.system(size: 15)).multilineTextAlignment(.leading)
                    }
                    if let error { Text(error).font(.footnote).foregroundStyle(.red) }
                }
                .padding(.horizontal, 4)
            }
            .navigationTitle("Run Coach")
            .navigationDestination(for: Snapshot.Run.self) { RunDetail(run: $0) }
        }
    }

    @ViewBuilder private func today(_ snap: Snapshot) -> some View {
        let todayStr = Snapshot.dayString(Date())
        let run = snap.today?.date == todayStr ? snap.today : snap.next.first { $0.date == todayStr }
        VStack(alignment: .leading, spacing: 6) {
            Text("TODAY").font(.system(size: 12, weight: .semibold)).foregroundStyle(soft)
            if let run {
                Text(run.title).font(.system(size: 20, weight: .bold)).lineLimit(2)
                ForEach(run.parts.prefix(4), id: \.self) { Text($0).font(.system(size: 13)).foregroundStyle(.secondary) }
                if run.done {
                    Label("Done", systemImage: "checkmark.circle.fill").foregroundStyle(soft)
                } else {
                    StartButton(run: run, error: $error)
                }
            } else {
                Text("Rest day").font(.system(size: 20, weight: .bold))
                Text("Recovery is when the fitness is built.").font(.system(size: 13)).foregroundStyle(.secondary)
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
                Text("\(w.done) of \(w.runs) runs").font(.system(size: 15, weight: .semibold))
                Text("Week \(w.n) of \(w.of)").font(.system(size: 12)).foregroundStyle(.secondary)
            }
        }
        .padding(.top, 4)
    }

    private func runRow(_ r: Snapshot.Run) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 0) {
                Text(r.day).font(.system(size: 12)).foregroundStyle(.secondary)
                Text(r.title).font(.system(size: 15, weight: .medium)).lineLimit(1)
            }
            Spacer()
            if let m = r.mins { Text("\(m)′").font(.system(size: 13)).foregroundStyle(.secondary) }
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
                Text(run.day).font(.system(size: 13)).foregroundStyle(.secondary)
                Text(run.title).font(.system(size: 20, weight: .bold))
                ForEach(run.parts, id: \.self) { Text($0).font(.system(size: 14)) }
                StartButton(run: run, error: $error).padding(.top, 6)
                if let error { Text(error).font(.footnote).foregroundStyle(.red) }
            }
        }
    }
}

/// Opens the planned session in the Workout app, with its steps and alerts.
struct StartButton: View {
    let run: Snapshot.Run
    @Binding var error: String?
    var body: some View {
        Button {
            Task {
                guard let spec = Snapshot.workoutSpec(for: run.id), let w = WatchPlans.customWorkout(spec) else {
                    error = "This session has no steps to send."
                    return
                }
                do { try await WorkoutPlan(.custom(w)).openInWorkoutApp() }
                catch { self.error = "Couldn't open the Workout app." }
            }
        } label: {
            Label("Start", systemImage: "figure.run")
                .font(.system(size: 17, weight: .semibold)).frame(maxWidth: .infinity)
        }
        .tint(accent)
        .buttonStyle(.borderedProminent)
    }
}
