// The full-screen web view that runs the bundled Run Coach app.
//
// Security:
// • It only ever shows runcoach://app pages (the bundled files). Tapping a link to a
//   website opens it in Safari instead; anything else is blocked.
// • Release builds can't be inspected with Safari's developer tools.

import UIKit
import WebKit

final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, UITabBarDelegate {
    private var webView: WKWebView!
    // The real iOS tab bar (with SF Symbols and the system glass look) over the page;
    // the page hides its own copy and tells us which tab it is on.
    private let tabBar = UITabBar()
    private static let tabs: [(id: String, title: String, symbol: String)] = [
        ("today", "Today", "sun.max"),
        ("plan", "Plan", "calendar"),
        ("progress", "Progress", "chart.line.uptrend.xyaxis"),
    ]
    private let bridge = Bridge()

    /// The page on screen, if the app has one; a headless page (RunWatcher) is never it.
    static weak var live: WebViewController?
    private let headless: Bool
    private(set) var isReady = false
    private var readyWaiters: [CheckedContinuation<Bool, Never>] = []

    init(headless: Bool = false) {
        self.headless = headless
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError("not used") }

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

        webView = WKWebView(frame: headless ? CGRect(x: 0, y: 0, width: 390, height: 844) : .zero, configuration: config)
        bridge.controller = self
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true   // swipe from the edge to go back
        webView.allowsLinkPreview = false
        webView.isOpaque = false
        webView.backgroundColor = Self.background
        webView.scrollView.backgroundColor = Self.background
        webView.scrollView.contentInsetAdjustmentBehavior = .never // the page handles the notch itself
        // An app, not a page: no pinch or double-tap zoom (the viewport tag says so too).
        webView.scrollView.minimumZoomScale = 1
        webView.scrollView.maximumZoomScale = 1
        webView.scrollView.bouncesZoom = false
        #if DEBUG
        webView.isInspectable = true
        #endif

        // Pull down to read new runs from Apple Health.
        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pullToRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        let container = UIView()
        container.backgroundColor = Self.background
        webView.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(webView)
        tabBar.items = Self.tabs.enumerated().map { i, t in
            let item = UITabBarItem(title: t.title, image: UIImage(systemName: t.symbol), selectedImage: UIImage(systemName: t.symbol + ".fill") ?? UIImage(systemName: t.symbol))
            item.tag = i
            return item
        }
        tabBar.selectedItem = tabBar.items?.first
        tabBar.delegate = self
        tabBar.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(tabBar)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: container.topAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            tabBar.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            tabBar.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            tabBar.bottomAnchor.constraint(equalTo: container.bottomAnchor),
        ])
        view = container
    }

    // MARK: Tab bar

    private var tabBarHeight: CGFloat = 0
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let h = (view.bounds.height - tabBar.frame.minY).rounded()
        if h != tabBarHeight { tabBarHeight = h; sendTabBarHeight() }
    }
    private func sendTabBarHeight() {
        guard tabBarHeight > 0 else { return }
        webView.evaluateJavaScript("document.documentElement.style.setProperty('--native-tabbar', '\(Int(tabBarHeight))px')")
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        let id = Self.tabs[item.tag].id
        // Tapping the tab you're on scrolls to the top, as in other iPhone apps.
        webView.evaluateJavaScript("if ((location.hash.slice(1) || 'today').split('/')[0] === '\(id)') window.scrollTo({ top: 0, behavior: 'smooth' }); else location.hash = '#\(id)';")
    }

    /// From the page: which tab it is on (nil on pages outside the tabs), and whether a
    /// sheet or full-screen chart covers it (then the bar slides away).
    func setTab(_ id: String?, hidden: Bool?) {
        if let id, let i = Self.tabs.firstIndex(where: { $0.id == id }) { tabBar.selectedItem = tabBar.items?[i] }
        else if id == nil, hidden == nil { tabBar.selectedItem = nil }
        if let hidden {
            if !hidden { tabBar.isHidden = false }
            UIView.animate(withDuration: 0.25, delay: 0, options: [.beginFromCurrentState, .curveEaseOut]) {
                self.tabBar.alpha = hidden ? 0 : 1
                self.tabBar.transform = hidden ? CGAffineTransform(translationX: 0, y: 24) : .identity
            } completion: { _ in if hidden && self.tabBar.alpha == 0 { self.tabBar.isHidden = true } }
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        if !headless { Self.live = self }
        load()
    }

    // MARK: Background sync (RunWatcher)

    func waitUntilReady(seconds: Double) async -> Bool {
        if isReady { return true }
        return await withCheckedContinuation { cont in
            readyWaiters.append(cont)
            DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in self?.finishWaiting(false) }
        }
    }
    private func finishWaiting(_ ok: Bool) {
        let waiters = readyWaiters; readyWaiters = []
        for w in waiters { w.resume(returning: ok) }
    }

    /// Ask the page to read new runs from Health; returns what came in, or nil.
    func backgroundSync() async -> [String: Any]? {
        let js = "if (!window.rcBgSync) return null; return await window.rcBgSync();"
        return try? await webView.callAsyncJavaScript(js, arguments: [:], in: nil, contentWorld: .page) as? [String: Any]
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
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { isReady = false; load() }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        sendTabBarHeight()
        // The page's scripts are modules and run after load; give them a moment.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            self?.isReady = true
            self?.finishWaiting(true)
        }
    }

    // MARK: Share sheet (backups and run images)

    // AirPrint or "Save to Files" as PDF. The page's print styles decide what appears.
    func printPage(title: String) async -> Bool {
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .general
        info.jobName = String(title.prefix(60))
        let pc = UIPrintInteractionController.shared
        pc.printInfo = info
        pc.printFormatter = webView.viewPrintFormatter()
        return await withCheckedContinuation { cont in
            var finished = false
            let shown = pc.present(animated: true) { _, completed, _ in
                if !finished { finished = true; cont.resume(returning: completed) }
            }
            // If the sheet couldn't open, the handler may never run: don't leave the page waiting.
            if !shown && !finished { finished = true; cont.resume(returning: false) }
        }
    }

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
