// Haptics the page asks for. Generators are kept and prepared, so a tap lands with
// the touch instead of a beat later (chart scrubbing fires one per data point).

import UIKit

@MainActor
enum Haptics {
    private static let selection = UISelectionFeedbackGenerator()
    private static let notify = UINotificationFeedbackGenerator()
    private static let tick = UIImpactFeedbackGenerator(style: .rigid)
    private static let impacts: [String: UIImpactFeedbackGenerator] = [
        "light": UIImpactFeedbackGenerator(style: .light),
        "medium": UIImpactFeedbackGenerator(style: .medium),
        "heavy": UIImpactFeedbackGenerator(style: .heavy),
        "soft": UIImpactFeedbackGenerator(style: .soft),
        "rigid": UIImpactFeedbackGenerator(style: .rigid),
    ]

    static func play(_ style: String) {
        switch style {
        case "selection": selection.selectionChanged(); selection.prepare()
        // A wheel or dial passing a number: firmer than "selection", so you can feel each one.
        case "tick": tick.impactOccurred(intensity: 0.75); tick.prepare()
        case "success": notify.notificationOccurred(.success); notify.prepare()
        case "warning": notify.notificationOccurred(.warning); notify.prepare()
        case "error": notify.notificationOccurred(.error); notify.prepare()
        default:
            let g = impacts[style] ?? impacts["light"]!
            g.impactOccurred(); g.prepare()
        }
    }
}
