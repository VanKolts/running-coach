// Home Screen and Lock Screen widgets: today's run and the week so far.
// They read the plan summary the app saves (no health data) and open the app when tapped.

import WidgetKit
import SwiftUI

struct Entry: TimelineEntry {
    let date: Date
    let snap: Snapshot?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: .now, snap: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: .now, snap: context.isPreview ? (Snapshot.load() ?? .sample) : Snapshot.load()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        // The app refreshes the widget whenever the plan changes; also refresh just after
        // midnight so "today" moves on even if the app isn't opened.
        let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: .now))!
        completion(Timeline(entries: [Entry(date: .now, snap: Snapshot.load())], policy: .after(tomorrow.addingTimeInterval(60))))
    }
}

// MARK: Colours (match the app)

extension Color {
    static let rcNavy = Color(red: 0x0b / 255, green: 0x25 / 255, blue: 0x45 / 255)
    static let rcAccent = Color(red: 0xf0 / 255, green: 0x61 / 255, blue: 0x2e / 255)
    static let rcSoft = Color(red: 0xa9 / 255, green: 0xbe / 255, blue: 0xdd / 255)
}

/// Today's session, looked up by date so it stays right even if the app hasn't been
/// opened since yesterday.
private func todayRun(_ s: Snapshot?) -> (Snapshot.Run?, Bool) {
    guard let s else { return (nil, false) }
    let today = Snapshot.dayString(Date())
    if let t = s.today, t.date == today { return (t, false) }
    if let n = s.next.first(where: { $0.date == today }) { return (n, false) }
    return (nil, true) // no session today in the plan: a rest day
}

struct WeekRing: View {
    let week: Snapshot.Week?
    var line: CGFloat = 6
    var body: some View {
        let frac = week.map { $0.runs > 0 ? Double($0.done) / Double($0.runs) : 0 } ?? 0
        ZStack {
            Circle().stroke(.white.opacity(0.18), lineWidth: line)
            Circle().trim(from: 0, to: frac).stroke(Color.rcAccent, style: StrokeStyle(lineWidth: line, lineCap: .round)).rotationEffect(.degrees(-90))
            if let w = week {
                Text("\(w.done)/\(w.runs)").font(.system(size: 13, weight: .bold, design: .rounded)).foregroundStyle(.white)
            }
        }
    }
}

struct SmallView: View {
    let snap: Snapshot?
    var body: some View {
        let (run, rest) = todayRun(snap)
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text("TODAY").font(.system(size: 11, weight: .semibold)).foregroundStyle(Color.rcSoft)
                Spacer()
                WeekRing(week: snap?.week, line: 4).frame(width: 34, height: 34)
            }
            Spacer(minLength: 0)
            if let run {
                Text(run.title).font(.system(size: 17, weight: .bold)).foregroundStyle(.white).lineLimit(2).minimumScaleFactor(0.8)
                if run.done {
                    Label("Done", systemImage: "checkmark.circle.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.rcSoft)
                } else if let m = run.mins {
                    Text("\(m) min").font(.system(size: 13, weight: .medium)).foregroundStyle(Color.rcSoft)
                }
            } else if snap == nil {
                Text("Open Run Coach to set up your plan").font(.system(size: 13, weight: .medium)).foregroundStyle(.white)
            } else {
                Text(rest ? "Rest day" : "No run today").font(.system(size: 17, weight: .bold)).foregroundStyle(.white)
                if let n = snap?.next.first { Text("Next: \(n.day)").font(.system(size: 13)).foregroundStyle(Color.rcSoft) }
            }
        }
    }
}

struct MediumView: View {
    let snap: Snapshot?
    var body: some View {
        let (run, rest) = todayRun(snap)
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("TODAY").font(.system(size: 11, weight: .semibold)).foregroundStyle(Color.rcSoft)
                if let run {
                    Text(run.title).font(.system(size: 18, weight: .bold)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.8)
                    ForEach(run.parts.prefix(3), id: \.self) { p in
                        Text(p).font(.system(size: 12)).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
                    }
                    if run.done { Label("Done", systemImage: "checkmark.circle.fill").font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.rcSoft) }
                } else {
                    Text(snap == nil ? "Open Run Coach" : rest ? "Rest day" : "No run today").font(.system(size: 18, weight: .bold)).foregroundStyle(.white)
                }
                Spacer(minLength: 0)
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 6) {
                WeekRing(week: snap?.week).frame(width: 48, height: 48)
                ForEach((snap?.next ?? []).filter { $0.date != run?.date }.prefix(2)) { n in
                    HStack(spacing: 4) {
                        Text(n.day.prefix(3)).font(.system(size: 11, weight: .semibold)).foregroundStyle(Color.rcSoft)
                        Text(n.title).font(.system(size: 11)).foregroundStyle(.white).lineLimit(1)
                    }.frame(maxWidth: 120, alignment: .trailing)
                }
            }
        }
    }
}

struct LockRect: View {
    let snap: Snapshot?
    var body: some View {
        let (run, rest) = todayRun(snap)
        VStack(alignment: .leading, spacing: 1) {
            Label("Run Coach", systemImage: "figure.run").font(.system(size: 12, weight: .semibold)).widgetAccentable()
            if let run {
                Text(run.title).font(.system(size: 15, weight: .bold)).lineLimit(1)
                Text(run.done ? "Done ✓" : run.mins.map { "\($0) min" } ?? "").font(.system(size: 13))
            } else {
                Text(rest ? "Rest day" : "No run today").font(.system(size: 15, weight: .bold))
                if let w = snap?.week { Text("Week: \(w.done) of \(w.runs) runs").font(.system(size: 13)) }
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct LockCircle: View {
    let snap: Snapshot?
    var body: some View {
        let w = snap?.week
        Gauge(value: Double(w?.done ?? 0), in: 0...Double(max(1, w?.runs ?? 1))) {
            Image(systemName: "figure.run")
        } currentValueLabel: {
            Text("\(w?.done ?? 0)/\(w?.runs ?? 0)")
        }
        .gaugeStyle(.accessoryCircularCapacity)
    }
}

struct WidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry
    var body: some View {
        switch family {
        case .accessoryRectangular: LockRect(snap: entry.snap).containerBackground(.clear, for: .widget)
        case .accessoryCircular: LockCircle(snap: entry.snap).containerBackground(.clear, for: .widget)
        case .accessoryInline:
            let (run, rest) = todayRun(entry.snap)
            Text(run.map { $0.done ? "\($0.title) ✓" : $0.title } ?? (rest ? "Rest day" : "Run Coach")).containerBackground(.clear, for: .widget)
        case .systemMedium: MediumView(snap: entry.snap).containerBackground(Color.rcNavy, for: .widget)
        default: SmallView(snap: entry.snap).containerBackground(Color.rcNavy, for: .widget)
        }
    }
}

@main
struct RunCoachWidgets: WidgetBundle {
    var body: some Widget {
        RunCoachWidget()
        RestActivityWidget()
    }
}

struct RunCoachWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "RunCoachToday", provider: Provider()) { WidgetView(entry: $0) }
            .configurationDisplayName("Today's run")
            .description("Today's session and how this week is going.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}

extension Snapshot {
    static let sample = Snapshot(
        generated: "", today: Run(id: "a", date: dayString(Date()), day: "Today", title: "Easy run", mins: 35, kind: "easy", done: false, skipped: false, parts: ["35′ easy"]),
        restDay: false, week: Week(n: 3, of: 12, done: 2, runs: 4, doneMins: 70, mins: 160),
        next: [Run(id: "b", date: "", day: "Thursday", title: "Tempo run", mins: 45, kind: "quality", done: false, skipped: false, parts: [])])
}
