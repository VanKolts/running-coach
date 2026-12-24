// Where the app keeps your data.
//
// • state.json lives in the app's private Application Support folder, with iOS
//   "complete" file protection: it is encrypted and unreadable while the phone is locked.
// • The Gemini key is kept apart, in the iOS Keychain, readable only on this phone
//   while it is unlocked, and never copied to backups or other devices.
// • Deleting the app deletes both.

import Foundation
import Security

enum StateStore {
    private static var file: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("RunCoach", isDirectory: true)
        if !FileManager.default.fileExists(atPath: dir.path) {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true,
                                                     attributes: [.protectionKey: FileProtectionType.complete])
        }
        return dir.appendingPathComponent("state.json")
    }

    /// True if data has been saved before (works even while the phone is locked).
    static var hasSavedData: Bool { FileManager.default.fileExists(atPath: file.path) }

    private static var backup: URL { file.deletingLastPathComponent().appendingPathComponent("state.backup.json") }

    /// Reads the saved data. If it is readable, a copy is kept as a backup; if it is
    /// damaged, the last good backup is used instead.
    static func load() -> String? {
        if let data = try? Data(contentsOf: file), isValid(data) {
            try? data.write(to: backup, options: [.atomic, .completeFileProtection])
            return String(data: data, encoding: .utf8)
        }
        if let data = try? Data(contentsOf: backup), isValid(data) { return String(data: data, encoding: .utf8) }
        return nil
    }

    private static func isValid(_ data: Data) -> Bool {
        data.first == UInt8(ascii: "{") && (try? JSONSerialization.jsonObject(with: data)) is [String: Any]
    }

    static let maxBytes = 60 * 1024 * 1024

    static func save(_ json: String) throws {
        guard let data = json.data(using: .utf8), data.count <= maxBytes else { throw BridgeError("Data too large to save") }
        // Refuse anything that isn't a JSON object, so a bug can't overwrite your data with junk.
        guard isValid(data) else {
            throw BridgeError("Refused to save: not valid data")
        }
        try data.write(to: file, options: [.atomic, .completeFileProtection])
    }
}

enum Keychain {
    private static let service = "io.github.vankolts.runcoach"

    static func get(_ account: String) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccount as String: account, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func set(_ account: String, _ value: String) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        SecItemDelete(base as CFDictionary)
        guard !value.isEmpty, let data = value.data(using: .utf8) else { return }
        var add = base
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
}
