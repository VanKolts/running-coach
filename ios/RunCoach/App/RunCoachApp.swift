// Run Coach for iPhone: the web app, plus Apple Health, the Watch and widgets.
// See ../README.md for how it is built and what it can and can't touch.

import SwiftUI

@main
struct RunCoachApp: App {
    init() {
        WatchLink.shared.activate()
        RunWatcher.shared.start() // also on a background launch for a new run
        // A rest timer left on the Lock Screen by a workout that never closed (app quit).
        Task { @MainActor in await LiveRest.end() }
    }

    var body: some Scene {
        WindowGroup {
            WebScreen()
                .ignoresSafeArea()
                .background(Color(WebViewController.background))
        }
    }
}

struct WebScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebViewController { WebViewController() }
    func updateUIViewController(_ controller: WebViewController, context: Context) {}
}
