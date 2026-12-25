// Pull to refresh as a running track. Pulling down draws an orange line round a small
// track from the start line; one full lap means "let go". Then the line pulls away like a
// runner, settles to an even pace with a trail fading behind it while Health syncs, and
// when the sync is done it eases off into the line, shrinks to nothing and fades.
// It sits over the gap the pull opens above the page (the system spinner is hidden).

import UIKit

final class TrackRefreshView: UIView {
    private let base = CAShapeLayer()
    private let lane = CAShapeLayer()
    private let mark = CAShapeLayer()
    private let trail: [CAShapeLayer] = [CAShapeLayer(), CAShapeLayer(), CAShapeLayer()]
    private let shares: [CGFloat] = [1, 0.66, 0.33]          // each layer's share of the line, from the head back
    private let holder = CALayer()
    private(set) var running = false
    private let accent = UIColor(red: 0xf0 / 255, green: 0x61 / 255, blue: 0x2e / 255, alpha: 1)
    private let size = CGSize(width: 84, height: 44)
    private let trailLength: CGFloat = 0.34                   // of one lap, while lapping
    private let pace: CGFloat = 1 / 0.9                       // laps per second
    private var reduce: Bool { UIAccessibility.isReduceMotionEnabled }

    // The clock: the head keeps a runner's pace, the tail chases it.
    private var link: CADisplayLink?
    private var head: CGFloat = 0, tail: CGFloat = 0, speed: CGFloat = 0, fade: CGFloat = 1
    private var stopAt: CGFloat?
    private var stopping = false
    private var onStopped: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        alpha = 0
        let r = CGRect(origin: .zero, size: size)
        let once = UIBezierPath(roundedRect: r, cornerRadius: size.height / 2)
        let twice = UIBezierPath(cgPath: once.cgPath); twice.append(once)  // so a stretch can run over the start
        base.path = once.cgPath; base.lineWidth = 6; base.fillColor = nil
        lane.path = UIBezierPath(roundedRect: r.insetBy(dx: 10, dy: 10), cornerRadius: size.height / 2 - 10).cgPath
        lane.lineWidth = 1.5; lane.lineDashPattern = [3, 4]; lane.fillColor = nil
        // The start line, where the path begins (top edge, just after the left bend).
        let m = UIBezierPath(); m.move(to: CGPoint(x: size.height / 2, y: -5)); m.addLine(to: CGPoint(x: size.height / 2, y: 5))
        mark.path = m.cgPath; mark.lineWidth = 2; mark.lineCap = .round; mark.strokeColor = UIColor.white.cgColor
        for l in [base, lane, mark] { holder.addSublayer(l) }
        for (i, l) in trail.enumerated() {
            l.path = twice.cgPath; l.fillColor = nil; l.lineWidth = 6
            l.strokeColor = accent.withAlphaComponent([0.3, 0.55, 1][i]).cgColor
            if i == 2 { l.lineCap = .round }
            l.strokeEnd = 0
            holder.addSublayer(l)
        }
        holder.bounds = r
        layer.addSublayer(holder)
        recolour()
    }
    required init?(coder: NSCoder) { fatalError() }

    private func recolour() {
        let grey = UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 1, alpha: 0.16) : UIColor(red: 0.867, green: 0.89, blue: 0.925, alpha: 1) }
        let g = grey.resolvedColor(with: traitCollection).cgColor
        base.strokeColor = g; lane.strokeColor = g
    }
    override func traitCollectionDidChange(_ previous: UITraitCollection?) {
        super.traitCollectionDidChange(previous)
        recolour()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        holder.position = CGPoint(x: bounds.midX, y: bounds.midY)
        CATransaction.commit()
    }

    /// Draws the line from the tail to the head, in laps; the back of it fades.
    private func draw() {
        let len = max(0, min(1, head - tail))
        CATransaction.begin(); CATransaction.setDisableActions(true)
        for (l, f) in zip(trail, shares) {
            let s = head - len * f, u = s - floor(s)
            l.strokeStart = u / 2
            l.strokeEnd = (u + len * f) / 2
        }
        let sc = running ? 0.85 + 0.15 * fade : 1
        holder.transform = CATransform3DMakeScale(sc, sc, 1)
        CATransaction.commit()
        if running { alpha = fade }
    }

    /// p: how far the pull has gone, 0 (none) to 1 (enough to refresh).
    func setPull(_ p: CGFloat) {
        guard !running else { return }
        let k = max(0, min(1, p))
        head = k; tail = 0
        draw()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        let s = 0.75 + 0.25 * k
        holder.transform = CATransform3DMakeScale(s, s, 1)
        CATransaction.commit()
        alpha = min(1, k * 2)
    }

    func start() {
        guard !running else { return }
        running = true
        head = 1; tail = 0; speed = pace * 1.7; fade = 1; stopAt = nil; stopping = false
        alpha = 1
        draw()
        guard !reduce else { return }
        link?.invalidate()
        let l = CADisplayLink(target: self, selector: #selector(tick(_:)))
        l.add(to: .main, forMode: .common)
        link = l
    }

    @objc private func tick(_ l: CADisplayLink) {
        let dt = CGFloat(min(0.05, l.targetTimestamp - l.timestamp))
        if stopAt == nil {
            speed += (pace - speed) * min(1, dt * 3)                     // settles from the push-off
            head += speed * dt
            tail += (head - trailLength - tail) * min(1, dt * 5)         // the trail shortens smoothly
            if stopping { stopAt = ceil(head + 0.35) }
        } else if let stop = stopAt {
            let left = stop - head
            speed = max(0.12, min(speed, left * 3.2))                    // eases off into the line
            head = min(stop, head + speed * dt)
            tail += (head - tail) * min(1, dt * (left < 0.02 ? 9 : 2.5))
            if stop - head < 0.002 && head - tail < 0.01 { fade = max(0, fade - dt * 5) }
            if fade <= 0 { draw(); end(); return }
        }
        draw()
    }

    private func end() {
        link?.invalidate(); link = nil
        running = false
        head = 0; tail = 0; fade = 1
        draw()
        alpha = 0
        let done = onStopped; onStopped = nil
        done?()
    }

    /// The sync is done: run on to the line, stop there, fade, then call done.
    func finish(_ done: @escaping () -> Void) {
        guard running else { done(); return }
        onStopped = done
        if reduce || link == nil { end(); return }
        stopping = true
    }
}
