// Run Coach for iPhone: the web app, plus Apple Health, the Watch and widgets.
// See ../README.md for how it is built and what it can and can't touch.

import SwiftUI

@main
struct RunCoachApp: App {
    init() {
        WatchLink.shared.activate()
        RunWatcher.shared.start() // also on a background launch for a new run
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
