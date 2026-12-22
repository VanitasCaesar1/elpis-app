import UIKit

/// The view behind `PressView`.
final class PressBox: UIView {
  var onPress: (() -> Void)?
  var onDown: ((Bool) -> Void)?
  var depth: CGFloat = 0.94
  var slide: CGFloat = 0
  var haptic = ""
  var reach: CGFloat = 0
  var isDisabled = false { didSet { speak() } }
  var isChosen = false { didSet { speak() } }
  var role = "button" { didSet { speak() } }
  private var isDown = false
  private var landed = 0.0

  override init(frame: CGRect) {
    super.init(frame: frame)
    speak()
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  private func speak() {
    isAccessibilityElement = role != "none"
    accessibilityElementsHidden = role == "none"
    accessibilityTraits = .button
    if isChosen { accessibilityTraits.insert(.selected) }
    if isDisabled { accessibilityTraits.insert(.notEnabled) }
  }

  override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
    bounds.insetBy(dx: -reach, dy: -reach).contains(point)
  }

  /// The whole button is one target, whatever it holds.
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard isUserInteractionEnabled, !isHidden, alpha > 0.01, self.point(inside: point, with: event) else { return nil }
    return self
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard !isDisabled else { return }
    landed = CACurrentMediaTime()
    show(true)
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard !isDisabled, let touch = touches.first else { return }
    show(isNear(touch))
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    let isHit = isDown && touches.first.map(isNear) == true
    show(false)
    if isHit { press() }
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { show(false) }

  override func accessibilityActivate() -> Bool {
    guard !isDisabled, onPress != nil else { return false }
    press()
    return true
  }

  private func press() {
    Haptics.play(haptic)
    onPress?()
  }

  /// Fingers drift, so a press only lets go once it is well outside, as UIKit's own buttons do.
  private func isNear(_ touch: UITouch) -> Bool {
    bounds.insetBy(dx: -reach - 40, dy: -reach - 40).contains(touch.location(in: self))
  }

  private func show(_ down: Bool) {
    guard down != isDown else { return }
    isDown = down
    onDown?(down)
    if UIAccessibility.isReduceMotionEnabled {
      UIView.animate(withDuration: 0.1, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) {
        self.alpha = down ? 0.7 : 1
      }
      return
    }
    let changes = {
      self.transform = down ? CGAffineTransform(translationX: self.slide, y: 0).scaledBy(x: self.depth, y: self.depth) : .identity
    }
    if down {
      UIView.animate(withDuration: 0.1, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction, .curveEaseOut], animations: changes)
    } else {
      // A quick tap still gets to be seen going down.
      let wait = max(0, 0.07 - (CACurrentMediaTime() - landed))
      UIView.animate(withDuration: 0.36, delay: wait, usingSpringWithDamping: 0.62, initialSpringVelocity: 0,
                     options: [.beginFromCurrentState, .allowUserInteraction], animations: changes)
    }
  }
}

enum Haptics {
  private static let light = UIImpactFeedbackGenerator(style: .light)
  private static let soft = UIImpactFeedbackGenerator(style: .soft)
  private static let rigid = UIImpactFeedbackGenerator(style: .rigid)
  private static let select = UISelectionFeedbackGenerator()
  private static let notice = UINotificationFeedbackGenerator()

  static func play(_ kind: String) {
    switch kind {
    case "light": light.impactOccurred()
    case "soft": soft.impactOccurred()
    case "rigid": rigid.impactOccurred(intensity: 0.7)
    case "select": select.selectionChanged()
    case "success": notice.notificationOccurred(.success)
    case "warning": notice.notificationOccurred(.warning)
    default: break
    }
  }
}
