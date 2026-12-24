// Starts, updates and ends the rest-timer Live Activity (see Shared/RestActivity.swift).
// Fails quietly: the in-app timer and the rest-over notification still work without it.

import ActivityKit
import Foundation

@MainActor
enum LiveRest {
    static func update(title: String, next: String, endsAt: Date, resting: Bool) async -> Bool {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
        let state = RestAttributes.ContentState(endsAt: endsAt, next: String(next.prefix(60)), resting: resting)
        let content = ActivityContent(state: state, staleDate: endsAt.addingTimeInterval(15 * 60))
        if let a = Activity<RestAttributes>.activities.first {
            await a.update(content)
            return true
        }
        do {
            _ = try Activity.request(attributes: RestAttributes(title: String(title.prefix(30))), content: content, pushType: nil)
            return true
        } catch {
            return false
        }
    }

    static func end() async {
        for a in Activity<RestAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
    }
}
