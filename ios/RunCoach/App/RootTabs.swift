// The app's tab bar: the system UITabBarController, so on iOS 26 and later it is the
// floating Liquid Glass bar of Apple's own apps. There is still only one page (one
// WKWebView): it moves into whichever tab is selected, and the page itself draws the
// tab's content from its #hash.

import UIKit

final class RootTabs: UITabBarController, UITabBarControllerDelegate {
    static let tabs: [(id: String, title: String, symbol: String)] = [
        ("today", "Today", "sun.max"),
        ("plan", "Plan", "calendar"),
        ("progress", "Progress", "chart.line.uptrend.xyaxis"),
        ("coach", "Coach", "bubble.left.and.text.bubble.right"),
    ]

    let web = WebViewController()
    private var lastHeight: CGFloat = 0

    override func viewDidLoad() {
        super.viewDidLoad()
        delegate = self
        view.backgroundColor = WebViewController.background
        viewControllers = Self.tabs.enumerated().map { i, t in
            let slot = UIViewController()
            slot.view.backgroundColor = WebViewController.background
            slot.tabBarItem = UITabBarItem(title: t.title, image: UIImage(systemName: t.symbol), tag: i)
            return slot
        }
        web.tabs = self
        host(in: viewControllers![0])
    }

    /// Put the page inside the selected tab, filling it (it runs under the glass bar).
    private func host(in slot: UIViewController) {
        guard web.parent !== slot else { return }
        if web.parent != nil {
            web.willMove(toParent: nil)
            web.view.removeFromSuperview()
            web.removeFromParent()
        }
        slot.addChild(web)
        web.view.translatesAutoresizingMaskIntoConstraints = false
        slot.view.addSubview(web.view)
        NSLayoutConstraint.activate([
            web.view.topAnchor.constraint(equalTo: slot.view.topAnchor),
            web.view.bottomAnchor.constraint(equalTo: slot.view.bottomAnchor),
            web.view.leadingAnchor.constraint(equalTo: slot.view.leadingAnchor),
            web.view.trailingAnchor.constraint(equalTo: slot.view.trailingAnchor),
        ])
        web.didMove(toParent: slot)
    }

    // A tap on a tab (also on the one already selected: that scrolls to the top).
    func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
        host(in: viewController)
        web.showTab(Self.tabs[viewController.tabBarItem.tag].id)
    }

    /// From the page: which tab it is on (nil off the tabs), and whether a sheet covers it.
    func setTab(_ id: String?, hidden: Bool?) {
        if let id, let i = Self.tabs.firstIndex(where: { $0.id == id }), i != selectedIndex {
            selectedIndex = i
            host(in: viewControllers![i])
        }
        if let hidden { setTabBarHidden(hidden, animated: true) }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        // How much of the bottom the bar covers, so the page can leave room for it.
        let h = (view.bounds.height - tabBar.frame.minY).rounded()
        if h > 0, !isTabBarHidden, h != lastHeight { lastHeight = h; web.setTabBarHeight(h) }
    }

    func setBadge(_ id: String, on: Bool) {
        guard let i = Self.tabs.firstIndex(where: { $0.0 == id }), let vcs = viewControllers, i < vcs.count else { return }
        vcs[i].tabBarItem.badgeValue = on ? "" : nil
        vcs[i].tabBarItem.badgeColor = UIColor(red: 0.93, green: 0.45, blue: 0.28, alpha: 1)
    }
}
