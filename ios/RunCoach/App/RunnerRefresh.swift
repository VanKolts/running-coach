// Pull to refresh as a runner: pulling down brings a small runner jogging in from the
// left over a track that draws out under it; once it starts syncing it runs on the spot
// with dust puffing behind, and when the sync is done it sprints off to the right.
// It sits inside the system UIRefreshControl, whose own spinner is hidden.

import UIKit

final class RunnerRefreshView: UIView {
    private let runner = UIImageView()
    private let track = CAShapeLayer()
    private let lane = CAShapeLayer()
    private var dust: [UIView] = []
    private(set) var running = false
    private let accent = UIColor(red: 0xf0 / 255, green: 0x61 / 255, blue: 0x2e / 255, alpha: 1)
    private var reduce: Bool { UIAccessibility.isReduceMotionEnabled }

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        let cfg = UIImage.SymbolConfiguration(pointSize: 24, weight: .semibold)
        runner.image = UIImage(systemName: "figure.run", withConfiguration: cfg)
        runner.tintColor = accent
        runner.contentMode = .center
        runner.alpha = 0
        addSubview(runner)
        track.strokeColor = UIColor.secondaryLabel.withAlphaComponent(0.35).cgColor
        track.lineWidth = 3
        track.lineCap = .round
        track.strokeEnd = 0
        layer.addSublayer(track)
        lane.strokeColor = accent.withAlphaComponent(0.55).cgColor
        lane.lineWidth = 2
        lane.lineDashPattern = [6, 10]
        lane.lineCap = .round
        lane.opacity = 0
        layer.addSublayer(lane)
        for _ in 0..<3 {
            let d = UIView(frame: CGRect(x: 0, y: 0, width: 6, height: 6))
            d.layer.cornerRadius = 3
            d.backgroundColor = UIColor.secondaryLabel.withAlphaComponent(0.4)
            d.alpha = 0
            addSubview(d)
            dust.append(d)
        }
    }
    required init?(coder: NSCoder) { fatalError() }

    private var groundY: CGFloat { bounds.midY + 16 }
    private var centerX: CGFloat { bounds.midX }

    override func layoutSubviews() {
        super.layoutSubviews()
        let p = UIBezierPath()
        p.move(to: CGPoint(x: centerX - 70, y: groundY))
        p.addLine(to: CGPoint(x: centerX + 70, y: groundY))
        track.path = p.cgPath
        lane.path = p.cgPath
        runner.bounds = CGRect(x: 0, y: 0, width: 34, height: 34)
        if !running { runner.center = CGPoint(x: runner.center.x == 0 ? centerX - 60 : runner.center.x, y: groundY - 15) }
    }

    /// p: how far the pull has gone, 0 (none) to 1 (enough to refresh).
    func setPull(_ p: CGFloat) {
        guard !running else { return }
        let k = max(0, min(1, p))
        CATransaction.begin(); CATransaction.setDisableActions(true)
        track.strokeStart = 0.5 - 0.5 * k
        track.strokeEnd = 0.5 + 0.5 * k
        CATransaction.commit()
        runner.alpha = min(1, k * 1.6)
        runner.center = CGPoint(x: centerX - 60 + 60 * k, y: groundY - 15 - (reduce ? 0 : sin(k * .pi * 6) * 2.5))
        runner.transform = CGAffineTransform(rotationAngle: reduce ? 0 : -0.12 * k)
    }

    func start() {
        guard !running else { return }
        running = true
        runner.alpha = 1
        runner.center = CGPoint(x: centerX, y: groundY - 15)
        track.strokeStart = 0; track.strokeEnd = 1
        guard !reduce else { return }
        // Running on the spot: a quick bob with a forward lean.
        let bob = CABasicAnimation(keyPath: "transform.translation.y")
        bob.fromValue = 0; bob.toValue = -4
        bob.duration = 0.16; bob.autoreverses = true; bob.repeatCount = .infinity
        bob.timingFunction = CAMediaTimingFunction(name: .easeOut)
        runner.layer.add(bob, forKey: "bob")
        runner.transform = CGAffineTransform(rotationAngle: -0.12)
        // The lane markings stream backwards under the runner.
        lane.opacity = 1
        let flow = CABasicAnimation(keyPath: "lineDashPhase")
        flow.fromValue = 0; flow.toValue = 16
        flow.duration = 0.32; flow.repeatCount = .infinity
        lane.add(flow, forKey: "flow")
        // Dust puffs behind the heels.
        for (i, d) in dust.enumerated() {
            d.center = CGPoint(x: centerX - 10, y: groundY - 3)
            d.alpha = 0
            let t = 0.48
            UIView.animateKeyframes(withDuration: t, delay: Double(i) * t / 3, options: [.repeat, .calculationModeLinear]) {
                UIView.addKeyframe(withRelativeStartTime: 0, relativeDuration: 0.15) { d.alpha = 0.9 }
                UIView.addKeyframe(withRelativeStartTime: 0, relativeDuration: 1) {
                    d.center = CGPoint(x: self.centerX - 38, y: self.groundY - 9)
                    d.transform = CGAffineTransform(scaleX: 1.6, y: 1.6)
                }
                UIView.addKeyframe(withRelativeStartTime: 0.6, relativeDuration: 0.4) { d.alpha = 0 }
            }
        }
    }

    /// The sync is done: sprint off to the right, then reset.
    func finish(_ done: @escaping () -> Void) {
        guard running else { done(); return }
        let reset = {
            self.running = false
            self.runner.layer.removeAllAnimations()
            self.lane.removeAllAnimations(); self.lane.opacity = 0
            self.dust.forEach { $0.layer.removeAllAnimations(); $0.alpha = 0; $0.transform = .identity }
            self.runner.transform = .identity
            self.runner.alpha = 0
            self.runner.center = CGPoint(x: self.centerX - 60, y: self.groundY - 15)
            self.track.strokeStart = 0.5; self.track.strokeEnd = 0.5
        }
        guard !reduce else { reset(); done(); return }
        dust.forEach { $0.layer.removeAllAnimations(); $0.alpha = 0 }
        UIView.animate(withDuration: 0.38, delay: 0, options: [.curveEaseIn]) {
            self.runner.center.x = self.bounds.maxX + 30
            self.runner.transform = CGAffineTransform(rotationAngle: -0.22)
        } completion: { _ in
            reset(); done()
        }
    }
}
