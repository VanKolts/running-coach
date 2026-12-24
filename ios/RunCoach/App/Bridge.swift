// The only way the web app can ask the phone for anything.
//
// Security:
// • Messages are accepted only from the app's own bundled page (runcoach://app, main
//   frame). The web view can't load other sites, so no website can reach this.
// • Only the commands below exist; anything else is refused. Inputs are type- and
//   size-checked. Nothing here writes to Apple Health.

import UIKit
import WebKit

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
        case "health.workouts":
            let since = (d["since"] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue / 1000) }
            let limit = max(1, min(100, (d["limit"] as? NSNumber)?.intValue ?? 25))
            return try await HealthSync.shared.workouts(since: since, limit: limit)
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
