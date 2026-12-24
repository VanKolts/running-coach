// The full-screen web view that runs the bundled Run Coach app.
//
// Security:
// • It only ever shows runcoach://app pages (the bundled files). Tapping a link to a
//   website opens it in Safari instead; anything else is blocked.
// • Release builds can't be inspected with Safari's developer tools.

import UIKit
import WebKit

final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private let bridge = Bridge()

    static let background = UIColor { $0.userInterfaceStyle == .dark
        ? UIColor(red: 0x0b / 255, green: 0x0e / 255, blue: 0x13 / 255, alpha: 1)
        : UIColor(red: 0xf2 / 255, green: 0xf4 / 255, blue: 0xf8 / 255, alpha: 1) }

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(SchemeHandler(), forURLScheme: SchemeHandler.scheme)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "rc")
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.allowsInlineMediaPlayback = false
        config.dataDetectorTypes = []
        config.limitsNavigationsToAppBoundDomains = false

        webView = WKWebView(frame: .zero, configuration: config)
        bridge.controller = self
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true   // swipe from the edge to go back
        webView.allowsLinkPreview = false
        webView.isOpaque = false
        webView.backgroundColor = Self.background
        webView.scrollView.backgroundColor = Self.background
        webView.scrollView.contentInsetAdjustmentBehavior = .never // the page handles the notch itself
        #if DEBUG
        webView.isInspectable = true
        #endif

        // Pull down to read new runs from Apple Health.
        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pullToRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh
        view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        load()
    }

    /// (Re)load the app with the latest saved data handed over before any page script runs.
    private func load() {
        let state = StateStore.load()
        // While the phone is locked the data file is encrypted and can't be read. Don't
        // start with an empty plan (it would be saved over your data): wait for unlock.
        if state == nil && StateStore.hasSavedData {
            NotificationCenter.default.addObserver(self, selector: #selector(unlocked),
                                                   name: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil)
            return
        }
        let ucc = webView.configuration.userContentController
        ucc.removeAllUserScripts()
        let key = Keychain.get("gemini") ?? ""
        let js = "window.__RC_STATE = \(Self.jsString(state)); window.__RC_KEY = \(Self.jsString(key));"
        ucc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
        webView.load(URLRequest(url: SchemeHandler.startURL))
    }

    /// A safe JavaScript string literal (JSON-encoded), or null.
    private static func jsString(_ s: String?) -> String {
        guard let s, let data = try? JSONEncoder().encode(s), let lit = String(data: data, encoding: .utf8) else { return "null" }
        return lit
    }

    @objc private func unlocked() {
        NotificationCenter.default.removeObserver(self, name: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil)
        load()
    }

    @objc private func pullToRefresh(_ sender: UIRefreshControl) {
        webView.callAsyncJavaScript("if (window.rcSync) await window.rcSync(); return true;", arguments: [:], in: nil, in: .page) { _ in
            sender.endRefreshing()
        }
    }

    // MARK: Navigation: only the bundled app; websites open in Safari.

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if url.scheme == SchemeHandler.scheme, url.host == SchemeHandler.host { return .allow }
        if url.scheme == "https", action.navigationType == .linkActivated { await UIApplication.shared.open(url) }
        return .cancel
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme == "https" { UIApplication.shared.open(url) }
        return nil
    }

    // iOS may stop the page's process while the app is in the background; start it
    // again with the data as last saved.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    // MARK: Share sheet (backups and run images)

    func share(_ d: [String: Any]) async throws -> Bool {
        let raw = (d["name"] as? String) ?? "run-coach"
        let name = String(raw.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || "-_.".unicodeScalars.contains($0) }.prefix(80))
        guard !name.isEmpty, !name.hasPrefix(".") else { throw BridgeError("Bad file name") }
        let data: Data
        if let text = d["text"] as? String { data = Data(text.utf8) }
        else if let b64 = d["base64"] as? String, let decoded = Data(base64Encoded: b64) { data = decoded }
        else { throw BridgeError("Nothing to share") }
        guard data.count < 80 * 1024 * 1024 else { throw BridgeError("File too large") }

        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share", isDirectory: true)
        try? FileManager.default.removeItem(at: dir)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let file = dir.appendingPathComponent(name)
        try data.write(to: file, options: [.atomic, .completeFileProtection])

        return await withCheckedContinuation { cont in
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                try? FileManager.default.removeItem(at: dir) // don't leave copies lying around
                cont.resume(returning: completed)
            }
            sheet.popoverPresentationController?.sourceView = view
            present(sheet, animated: true)
        }
    }
}
