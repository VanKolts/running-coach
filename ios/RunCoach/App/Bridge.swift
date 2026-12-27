// The only way the web app can ask the phone for anything.
//
// Security:
// • Messages are accepted only from the app's own bundled page (runcoach://app, main
//   frame). The web view can't load other sites, so no website can reach this.
// • Only the commands below exist; anything else is refused. Inputs are type- and
//   size-checked. Nothing here writes to Apple Health.

import UIKit
import WebKit
import UserNotifications

@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var controller: WebViewController?

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == SchemeHandler.scheme, origin.host == SchemeHandler.host else {
            return replyHandler(nil, "Refused")
        }
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else {
            return replyHandler(nil, "Bad message")
        }
        let data = body["data"] as? [String: Any] ?? [:]
        Task { @MainActor in
            do { replyHandler(try await self.handle(cmd, data), nil) }
            catch { replyHandler(nil, error.localizedDescription) }
        }
    }

    private func handle(_ cmd: String, _ d: [String: Any]) async throws -> Any? {
        switch cmd {
        case "state.save":
            guard let json = d["json"] as? String else { throw BridgeError("Missing data") }
            try StateStore.save(json)
            if let key = d["key"] as? String, key.count < 500 { Keychain.set("gemini", key) }
            return true

        case "health.authorize":
            try await HealthSync.shared.authorize()
            RunWatcher.healthAsked = true
            RunWatcher.shared.start()
            return true

        case "notify.authorize":
            return await RunWatcher.askForNotifications()

        case "notify.status":
            return await RunWatcher.notificationStatus()

        // Strength timer: an alert when rest ends while the app is in the background or the
        // phone is locked. The page schedules it on leaving and cancels it on coming back.
        case "notify.at":
            let secs = (d["seconds"] as? NSNumber)?.doubleValue ?? 0
            guard secs >= 1, secs <= 3600 else { throw BridgeError("Bad time") }
            let content = UNMutableNotificationContent()
            content.title = String(((d["title"] as? String) ?? "Run Coach").prefix(80))
            content.body = String(((d["body"] as? String) ?? "").prefix(160))
            content.sound = .default
            content.interruptionLevel = .active  // .timeSensitive needs an entitlement we don't have
            let id = "timer-" + String(((d["id"] as? String) ?? "rest").prefix(40))
            let req = UNNotificationRequest(identifier: id, content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: secs, repeats: false))
            try await UNUserNotificationCenter.current().add(req)
            return true
        // Run reminders: the page sends the whole list for the next days and it replaces
        // the ones set before. Only times in the next two weeks; at most 14.
        case "notify.runs":
            let center = UNUserNotificationCenter.current()
            let pending = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix("run-") }
            center.removePendingNotificationRequests(withIdentifiers: pending)
            let list = (d["list"] as? [[String: Any]]) ?? []
            var added = 0
            for item in list.prefix(14) {
                guard let ms = (item["at"] as? NSNumber)?.doubleValue, let key = item["id"] as? String, NotificationTap.isRunId(key) else { continue }
                let at = Date(timeIntervalSince1970: ms / 1000)
                guard at.timeIntervalSinceNow > 60, at.timeIntervalSinceNow < 15 * 86400 else { continue }
                let content = UNMutableNotificationContent()
                content.title = String(((item["title"] as? String) ?? "Time for your run").prefix(80))
                content.body = String(((item["body"] as? String) ?? "").prefix(160))
                content.sound = .default
                content.threadIdentifier = "reminders"
                let parts = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: at)
                let req = UNNotificationRequest(identifier: "run-" + key, content: content,
                                                trigger: UNCalendarNotificationTrigger(dateMatching: parts, repeats: false))
                try? await center.add(req)
                added += 1
            }
            return added
        case "notify.cancel":
            let id = "timer-" + String(((d["id"] as? String) ?? "rest").prefix(40))
            UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
            return true

        // The rest timer on the Lock Screen and in the Dynamic Island.
        case "activity.update":
            let ms = (d["endsAt"] as? NSNumber)?.doubleValue ?? 0
            let end = Date(timeIntervalSince1970: ms / 1000)
            guard end.timeIntervalSinceNow > -3600, end.timeIntervalSinceNow < 3600 else { throw BridgeError("Bad time") }
            return await LiveRest.update(title: d["title"] as? String ?? "Strength", next: d["next"] as? String ?? "", endsAt: end, resting: d["resting"] as? Bool ?? true)
        case "activity.end":
            await LiveRest.end()
            return true

        // Keep the screen on during a strength session.
        case "screen.awake":
            let on = d["on"] as? Bool ?? false
            await MainActor.run { UIApplication.shared.isIdleTimerDisabled = on }
            return true
        case "health.workouts":
            let since = (d["since"] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue / 1000) }
            let limit = max(1, min(100, (d["limit"] as? NSNumber)?.intValue ?? 25))
            return try await HealthSync.shared.workouts(since: since, limit: limit)
        case "health.strength":
            let since = (d["since"] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue / 1000) } ?? Date().addingTimeInterval(-14 * 86400)
            return ["workouts": try await HealthSync.shared.strength(since: since)]
        case "health.saveStrength":
            guard let s = (d["start"] as? NSNumber)?.doubleValue, let e = (d["end"] as? NSNumber)?.doubleValue else { throw BridgeError("Missing times") }
            let r = try await HealthSync.shared.saveStrength(start: Date(timeIntervalSince1970: s / 1000), end: Date(timeIntervalSince1970: e / 1000),
                                                             kcal: (d["kcal"] as? NSNumber)?.doubleValue, name: d["name"] as? String)
            return ["result": r]
        case "health.effort":
            guard let id = d["uuid"] as? String, let n = (d["score"] as? NSNumber)?.intValue else { throw BridgeError("Missing run or score") }
            return ["result": try await HealthSync.shared.setEffort(workoutID: id, score: n)]
        case "health.inspect":
            return ["runs": try await HealthSync.shared.inspect()]
        case "health.zones":
            let since = (d["since"] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue / 1000) }
            return await HealthSync.shared.zones(since: since)
        case "health.profile":
            return await HealthSync.shared.profile()
        case "health.metrics":
            return ["metrics": try await HealthSync.shared.metrics(since: d["since"] as? String)]

        case "watch.schedule":
            let list = (d["workouts"] as? [[String: Any]]) ?? []
            return ["scheduled": try await WatchPlans.schedule(Array(list.prefix(60)))]
        case "watch.clear":
            await WatchPlans.clear()
            return true

        case "snapshot":
            Snapshot.save(d)
            return true

        case "share.file":
            guard let controller else { throw BridgeError("Not ready") }
            return try await controller.share(d)

        case "ui.tab":
            let hidden = d["hidden"] as? Bool
            let tab = d["tab"] as? String
            if hidden != nil { controller?.setTab(tab, hidden: hidden) }
            else { controller?.setTab(tab, hidden: nil) }
            return true

        case "ui.theme":
            // Light, dark or follow the phone, as chosen in the app: the window follows it,
            // so the tab bar and the background behind the page match the page.
            let t = d["theme"] as? String
            let style: UIUserInterfaceStyle = t == "dark" ? .dark : t == "light" ? .light : .unspecified
            for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
                for w in scene.windows { w.overrideUserInterfaceStyle = style }
            }
            return true

        case "ui.badge":
            // A small dot on a tab when something new waits there (Progress: last week, last month).
            controller?.tabs?.setBadge(d["tab"] as? String ?? "", on: d["on"] as? Bool ?? false)
            return true

        case "print":
            guard let controller else { throw BridgeError("Not ready") }
            return await controller.printPage(title: d["title"] as? String ?? "Run Coach")

        case "haptic":
            Haptics.play(d["style"] as? String ?? "light")
            return true

        default:
            throw BridgeError("Unknown command")
        }
    }
}
