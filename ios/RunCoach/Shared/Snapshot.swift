// A small summary of the plan (today's run, this week, what's next) that the widget
// and the Watch app show. It holds no health data: no heart rate, routes or weights.

import Foundation
#if canImport(WidgetKit)
import WidgetKit
#endif

struct Snapshot: Codable {
    struct Run: Codable, Identifiable, Hashable {
        let id: String
        let date: String
        let day: String
        let title: String
        let mins: Int?
        let kind: String
        let done: Bool
        let skipped: Bool
        let parts: [String]
    }
    struct Week: Codable, Hashable {
        let n: Int, of: Int, done: Int, runs: Int, doneMins: Int, mins: Int
    }
    let generated: String
    let today: Run?
    let restDay: Bool
    let week: Week?
    let next: [Run]

    static let appGroup = "group.io.github.vankolts.runcoach"

    private static var file: URL {
        let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)
            ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("snapshot.json")
    }

    /// Raw JSON as last received (keeps the workout descriptions the Watch app needs).
    static func loadRaw() -> [String: Any]? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    static func load() -> Snapshot? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }

    static func save(_ dict: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(dict),
              let data = try? JSONSerialization.data(withJSONObject: dict), data.count < 200_000,
              (try? JSONDecoder().decode(Snapshot.self, from: data)) != nil else { return }
        save(data)
    }

    static func save(_ data: Data) {
        // Readable once the phone has been unlocked after a restart, so the Lock Screen widget works.
        try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        #endif
        #if os(iOS)
        WatchLink.shared.send(data)
        #endif
    }

    static func dayString(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }

    /// The raw workout description for one of the runs, for the Watch's Start button.
    static func workoutSpec(for id: String) -> [String: Any]? {
        guard let raw = loadRaw() else { return nil }
        let runs = ([raw["today"]] + ((raw["next"] as? [Any]) ?? [])).compactMap { $0 as? [String: Any] }
        return runs.first { ($0["id"] as? String) == id }?["workout"] as? [String: Any]
    }
}
