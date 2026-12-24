// How the rest timer looks on the Lock Screen and in the Dynamic Island.

import ActivityKit
import SwiftUI
import WidgetKit

struct RestActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestAttributes.self) { ctx in
            HStack(spacing: 14) {
                Image(systemName: ctx.state.resting ? "timer" : "dumbbell.fill")
                    .font(.title2)
                    .foregroundStyle(.tint)
                VStack(alignment: .leading, spacing: 2) {
                    Text(ctx.state.resting ? "Rest" : "Go: next set").font(.headline)
                    Text(ctx.state.next).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer(minLength: 8)
                if ctx.state.resting { Countdown(to: ctx.state.endsAt).font(.system(size: 38, weight: .semibold, design: .rounded)) }
            }
            .padding(16)
            .tint(Color(red: 0.56, green: 0.70, blue: 0.92))
            .activityBackgroundTint(Color.black.opacity(0.55))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: ctx.state.resting ? "timer" : "dumbbell.fill").font(.title2)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if ctx.state.resting { Countdown(to: ctx.state.endsAt).font(.title2.weight(.semibold)) } else { Text("Go").font(.title2.weight(.semibold)) }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(ctx.state.next).font(.subheadline).lineLimit(1)
                }
            } compactLeading: {
                Image(systemName: ctx.state.resting ? "timer" : "dumbbell.fill")
            } compactTrailing: {
                if ctx.state.resting { Countdown(to: ctx.state.endsAt).frame(maxWidth: 44) } else { Text("Go") }
            } minimal: {
                Image(systemName: "timer")
            }
        }
    }
}

// A system-drawn countdown: it keeps ticking with the app asleep.
private struct Countdown: View {
    let to: Date
    var body: some View {
        let now = Date()
        Text(timerInterval: min(now, to)...max(now, to), countsDown: true)
            .monospacedDigit()
            .multilineTextAlignment(.trailing)
    }
}
