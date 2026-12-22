import UIKit

/// The view behind `LooseView`: size, place, scale, corners and shadow, all set at once.
final class LooseBox: UIView {
  private var fade: CGFloat = 0
  private var fadeMask: CAGradientLayer?
  private var hasShade = false

  override init(frame: CGRect) {
    super.init(frame: frame)
    layer.masksToBounds = true
    layer.cornerCurve = .continuous
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  func pose(x: CGFloat, y: CGFloat, width: CGFloat, height: CGFloat, scale: CGFloat, radius: CGFloat, opacity: CGFloat) {
    guard [x, y, width, height, scale, radius, opacity].allSatisfy(\.isFinite), width >= 0, height >= 0 else { return }
    let isGone = opacity <= 0.001 || scale <= 0
    if isHidden != isGone { isHidden = isGone }
    if isGone { return }
    let size = CGSize(width: width, height: height)
    let isResized = bounds.size != size
    if isResized { bounds.size = size }
    center = CGPoint(x: x + width * scale / 2, y: y + height * scale / 2)
    if transform.a != scale { transform = scale == 1 ? .identity : CGAffineTransform(scaleX: scale, y: scale) }
    if alpha != opacity { alpha = min(1, opacity) }
    let corner = min(radius, min(width, height) / 2)
    let isRecut = layer.cornerRadius != corner
    if isRecut { layer.cornerRadius = corner }
    // A continuous corner needs a straight side to run into, so a pill or a circle gets a plain one.
    let curve: CALayerCornerCurve = corner > min(width, height) / 2 - 1 ? .circular : .continuous
    if layer.cornerCurve != curve { layer.cornerCurve = curve }
    guard isResized || isRecut else { return }
    if hasShade { layer.shadowPath = UIBezierPath(roundedRect: bounds, cornerRadius: corner).cgPath }
    if isResized { fitFade() }
  }

  func setShade(opacity: CGFloat, blur: CGFloat, y: CGFloat) {
    hasShade = opacity > 0
    layer.masksToBounds = !hasShade
    layer.shadowColor = UIColor(red: 10 / 255, green: 8 / 255, blue: 20 / 255, alpha: 1).cgColor
    layer.shadowOpacity = Float(opacity)
    layer.shadowRadius = blur / 2
    layer.shadowOffset = CGSize(width: 0, height: y)
    layer.shadowPath = hasShade ? UIBezierPath(roundedRect: bounds, cornerRadius: layer.cornerRadius).cgPath : nil
  }

  func setFade(_ top: CGFloat) {
    fade = top
    if top > 0, fadeMask == nil {
      let mask = CAGradientLayer()
      mask.colors = [UIColor.clear.cgColor, UIColor.black.cgColor]
      fadeMask = mask
    }
    layer.mask = top > 0 ? fadeMask : nil
    fitFade()
  }

  private func fitFade() {
    guard let fadeMask, fade > 0, bounds.height > 0 else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    fadeMask.frame = bounds
    fadeMask.locations = [0, NSNumber(value: Double(min(1, fade / bounds.height)))]
    CATransaction.commit()
  }

  /// Touches go to what is inside. The box itself only takes one when something listens on it.
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    let hit = super.hitTest(point, with: event)
    return hit === self && (gestureRecognizers?.isEmpty ?? true) ? nil : hit
  }
}
