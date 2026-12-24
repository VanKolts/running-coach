// Sends the plan summary from the iPhone to the Run Coach app on the Watch
// (WatchConnectivity, directly between your own paired devices; no internet).

import Foundation
import WatchConnectivity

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
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
    #endif

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        #if os(iOS)
        if state == .activated, let data = pending { pending = nil; send(data) }
        #else
        if let data = session.receivedApplicationContext["snapshot"] as? Data { receive(data) }
        #endif
    }

    #if os(watchOS)
    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        if let data = context["snapshot"] as? Data { receive(data) }
    }
    private func receive(_ data: Data) {
        guard (try? JSONDecoder().decode(Snapshot.self, from: data)) != nil else { return }
        Snapshot.save(data)
        DispatchQueue.main.async { NotificationCenter.default.post(name: .snapshotChanged, object: nil) }
    }
    #endif
}

extension Notification.Name {
    static let snapshotChanged = Notification.Name("RunCoachSnapshotChanged")
}
