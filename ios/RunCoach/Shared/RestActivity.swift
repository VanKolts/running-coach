// The strength rest timer as a Live Activity: a countdown on the Lock Screen and in the
// Dynamic Island while the phone is locked between sets. Shared by the app (which
// starts, updates and ends it) and the widget extension (which draws it).

#if os(iOS)
import ActivityKit
import Foundation

struct RestAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var endsAt: Date      // when the rest is over
        var next: String      // e.g. "Goblet squat · set 2 of 3"
        var resting: Bool     // false: it's time to lift
    }
    var title: String         // e.g. "Strength"
}
#endif
