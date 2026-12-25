// Tapping a "Nice run! How did it go?" notification opens that run's review.
//
// The notification carries only the run's id (a UUID the app made). It is checked to
// look like one before it reaches the page, and the page checks the run exists.

import UIKit
import UserNotifications

final class NotificationTap: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationTap()

    static func isRunId(_ s: String) -> Bool {
        s.count <= 64 && !s.isEmpty && s.allSatisfy { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }
    }

    // While the app is open the page shows its own review, so no banner then. A run
    // reminder still shows, since nothing on the page says it's time to go.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        notification.request.identifier.hasPrefix("run-") ? [.banner, .sound] : []
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              let id = response.notification.request.content.userInfo["runId"] as? String,
              Self.isRunId(id) else { return }
        await MainActor.run { Task { await Self.open(id) } }
    }

    @MainActor
    private static func open(_ id: String) async {
        // The page may still be starting (the tap can launch the app).
        for _ in 0..<30 {
            if let page = WebViewController.live { _ = await page.openReview(id); return }
            try? await Task.sleep(nanoseconds: 200_000_000)
        }
    }
}
