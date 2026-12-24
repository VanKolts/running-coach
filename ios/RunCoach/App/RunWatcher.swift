// Ticks runs off without opening the app.
//
// When the Watch saves a run to Apple Health, iOS wakes the app (HealthKit background
// delivery). The app then runs the same Health sync the page runs when you open it:
// in the open page if there is one, otherwise in a page with no window. Then it sends
// one notification per new run, saying which planned session it counted for.
//
// Security and limits:
// • Read-only, as before: background delivery only tells us that something changed.
// • Health data and the app's own data are both unreadable while the phone is locked.
//   Then nothing is read: iOS tries again later, and the run is picked up once the
//   phone has been unlocked.
// • Notifications go only to this phone, and only if you turned them on.

import UIKit
import HealthKit
import UserNotifications

@MainActor
final class RunWatcher {
    static let shared = RunWatcher()
    private let store = HKHealthStore()
    private var started = false
    private var running = false
    private var headless: WebViewController?

    /// Set once the app has asked for Health access (see Bridge "health.authorize").
    static var healthAsked: Bool {
        get { UserDefaults.standard.bool(forKey: "rc.healthAsked") }
        set { UserDefaults.standard.set(newValue, forKey: "rc.healthAsked") }
    }

    /// Start listening for new runs. Called at launch (also a background launch) and
    /// after Health access is first granted.
    func start() {
        guard Self.healthAsked, !started, HKHealthStore.isHealthDataAvailable() else { return }
        started = true
        let type = HKObjectType.workoutType()
        let query = HKObserverQuery(sampleType: type, predicate: HKQuery.predicateForWorkouts(with: .running)) { _, done, error in
            guard error == nil else { return done() }
            Task { @MainActor in RunWatcher.shared.changed(done) }
        }
        store.execute(query)
        store.enableBackgroundDelivery(for: type, frequency: .immediate) { _, _ in }
        // If a run came in while the phone was locked and the app is still around,
        // read it as soon as the phone is unlocked.
        NotificationCenter.default.addObserver(forName: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil, queue: .main) { _ in
            Task { @MainActor in if UIApplication.shared.applicationState != .active { RunWatcher.shared.changed(nil) } }
        }
    }

    private func changed(_ done: HKObserverQueryCompletionHandler?) {
        // In the foreground the page syncs by itself when it opens or comes back to the
        // front, and shows what came in; only the background needs this.
        guard UIApplication.shared.applicationState != .active else { done?(); return }
        guard !running else { done?(); return }
        running = true
        var task = UIBackgroundTaskIdentifier.invalid
        task = UIApplication.shared.beginBackgroundTask(withName: "Read new runs") {
            UIApplication.shared.endBackgroundTask(task); task = .invalid
        }
        Task { @MainActor in
            let ok = await self.sync()
            self.running = false
            // Not calling done makes HealthKit try again later (e.g. once unlocked).
            if ok { done?() }
            if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
        }
    }

    /// Run the page's sync; true if it ran.
    private func sync() async -> Bool {
        guard UIApplication.shared.isProtectedDataAvailable else { return false }
        let page: WebViewController
        if let live = WebViewController.live, live.isReady {
            page = live
        } else {
            let vc = WebViewController(headless: true)
            vc.loadViewIfNeeded()
            headless = vc
            guard await vc.waitUntilReady(seconds: 15) else { headless = nil; return false }
            page = vc
        }
        defer { headless = nil }
        guard let result = await page.backgroundSync() else { return false }
        if let notes = result["notes"] as? [[String: Any]] { await notify(notes) }
        return true
    }

    private func notify(_ notes: [[String: Any]]) async {
        let center = UNUserNotificationCenter.current()
        guard await center.notificationSettings().authorizationStatus == .authorized else { return }
        for (i, n) in notes.prefix(3).enumerated() {
            guard let title = n["title"] as? String, let body = n["body"] as? String else { continue }
            let content = UNMutableNotificationContent()
            content.title = String(title.prefix(80))
            content.body = String(body.prefix(240))
            content.sound = .default
            content.threadIdentifier = "runs"
            // Tapping it opens this run's review (NotificationTap). Only a run id, nothing else.
            if let rid = n["runId"] as? String, NotificationTap.isRunId(rid) { content.userInfo = ["runId": rid] }
            let id = "run-\(Int(Date().timeIntervalSince1970))-\(i)"
            try? await center.add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
        }
    }

    // MARK: From the page

    static func askForNotifications() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
    }

    static func notificationStatus() async -> String {
        switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
        case .authorized, .provisional, .ephemeral: return "on"
        case .denied: return "off"
        default: return "ask"
        }
    }
}
