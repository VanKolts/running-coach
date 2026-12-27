// A small summary of the plan (today's run, this week, what's next) that the widget
// and the Watch app show. It holds no health data: no heart rate, routes or weights.
// Paces are worked out from the fitness score on the phone.

import Foundation
import Security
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
    /// Training paces from the fitness score (min:sec per km), for the Watch's Paces card.
    struct Paces: Codable, Hashable {
        struct Row: Codable, Hashable { let name: String; let value: String }
        let vdot: Double
        let half: String
        let rows: [Row]
    }
    var paces: Paces? = nil
    /// Safe home, after the leaving text: when you said you'd be back, and the two texts
    /// the Watch offers then. You send them yourself; nothing goes automatically.
    struct Safe: Codable, Hashable { let left: String; let back: String; let home: String; let late: String }
    var safe: Safe? = nil

    // Where the summary is kept. On the iPhone: a Keychain item in a group shared only
    // with the widget (a free Apple ID can't use App Groups). On the Watch: a file.
    #if os(iOS)
    private static var sharedGroup: String? {
        guard let prefix = Bundle.main.object(forInfoDictionaryKey: "RCKeychainPrefix") as? String,
              !prefix.isEmpty, !prefix.contains("$") else { return nil }
        return prefix + "io.github.vankolts.runcoach.shared"
    }
    private static func query() -> [String: Any]? {
        guard let group = sharedGroup else { return nil }
        return [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "io.github.vankolts.runcoach.snapshot",
                kSecAttrAccount as String: "snapshot", kSecAttrAccessGroup as String: group]
    }
    private static func readData() -> Data? {
        guard var q = query() else { return nil }
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        return SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
    }
    private static func writeData(_ data: Data) {
        guard let q = query() else { return }
        let attrs: [String: Any] = [kSecValueData as String: data,
                                    // readable once the phone has been unlocked after a restart, so the Lock Screen widget works
                                    kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        if SecItemUpdate(q as CFDictionary, attrs as CFDictionary) == errSecItemNotFound {
            SecItemAdd(q.merging(attrs) { $1 } as CFDictionary, nil)
        }
    }
    #else
    private static var file: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("snapshot.json")
    }
    private static func readData() -> Data? { try? Data(contentsOf: file) }
    private static func writeData(_ data: Data) { try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
    #endif

    /// The summary as last saved, for sending again.
    static func storedData() -> Data? { readData() }

    /// Raw JSON as last received (keeps the workout descriptions the Watch app needs).
    static func loadRaw() -> [String: Any]? {
        guard let data = readData() else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    static func load() -> Snapshot? {
        guard let data = readData() else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }

    static func save(_ dict: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(dict),
              let data = try? JSONSerialization.data(withJSONObject: dict), data.count < 64_000,
              (try? JSONDecoder().decode(Snapshot.self, from: data)) != nil else { return }
        save(data)
    }

    static func save(_ data: Data) {
        writeData(data)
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
