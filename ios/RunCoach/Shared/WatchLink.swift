// Sends the plan summary from the iPhone to the Run Coach app on the Watch
// (WatchConnectivity, directly between your own paired devices; no internet).

import Foundation
import WatchConnectivity
#if os(watchOS)
import WatchKit
#endif

final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()
    private var pending: Data?

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    #if os(iOS)
    func send(_ data: Data) {
        guard WCSession.isSupported() else { return }
        let s = WCSession.default
        guard s.activationState == .activated else { pending = data; return }
        guard s.isPaired, s.isWatchAppInstalled else { return }
        try? s.updateApplicationContext(["snapshot": data])
    }
    /// The last summary the phone saved, sent again (the Watch app may have been
    /// installed or reinstalled since, and the phone only sends when the plan changes).
    func resend() {
        if let data = pending ?? Snapshot.storedData() { pending = nil; send(data) }
    }
    func sessionWatchStateDidChange(_ session: WCSession) { resend() }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
    /// The Watch app asks for the plan when it opens.
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        if message["want"] as? String == "snapshot", let data = Snapshot.storedData() { replyHandler(["snapshot": data]) }
        else { replyHandler([:]) }
    }
    #endif

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        #if os(iOS)
        if state == .activated { resend() }
        #else
        if let data = session.receivedApplicationContext["snapshot"] as? Data { receive(data) }
        if state == .activated { ask() }
        #endif
    }

    #if os(watchOS)
    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        if let data = context["snapshot"] as? Data { receive(data) }
    }
    func sessionReachabilityDidChange(_ session: WCSession) { if Snapshot.load() == nil { ask() } }
    /// Ask the phone for the latest plan (works while the phone is nearby).
    func ask() {
        let s = WCSession.default
        guard s.activationState == .activated, s.isReachable else { return }
        s.sendMessage(["want": "snapshot"], replyHandler: { [weak self] reply in
            if let data = reply["snapshot"] as? Data { self?.receive(data) }
        }, errorHandler: nil)
    }
    private func receive(_ data: Data) {
        guard let snap = try? JSONDecoder().decode(Snapshot.self, from: data) else { return }
        Snapshot.save(data)
        SafeHome.schedule(snap.safe)
        DispatchQueue.main.async { NotificationCenter.default.post(name: .snapshotChanged, object: nil) }
        finishBackgroundTasks()
    }

    // The system can wake the Watch app in the background to deliver a new summary
    // (so the "Back yet?" reminder is set even if the app isn't opened after the phone
    // sends it). Each wake-up is marked done once nothing more is waiting.
    private var held: [WKWatchConnectivityRefreshBackgroundTask] = []
    func hold(_ task: WKWatchConnectivityRefreshBackgroundTask) {
        DispatchQueue.main.async {
            self.held.append(task)
            DispatchQueue.main.asyncAfter(deadline: .now() + 8) { self.finishBackgroundTasks(force: true) }
        }
    }
    private func finishBackgroundTasks(force: Bool = false) {
        DispatchQueue.main.async {
            guard force || !WCSession.default.hasContentPending else { return }
            self.held.forEach { $0.setTaskCompletedWithSnapshot(false) }
            self.held.removeAll()
        }
    }
    #endif
}

extension Notification.Name {
    static let snapshotChanged = Notification.Name("RunCoachSnapshotChanged")
}
