import UIKit

/// The view behind `GlyphView`. One shape layer per shape, so it stays sharp at any size.
final class GlyphBox: UIView {
  private let paper = CALayer()
  private var drawn = CGSize(width: 1, height: 1)

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    paper.anchorPoint = .zero
    layer.addSublayer(paper)
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  func show(_ json: String, size: CGSize) {
    let list = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [[String: Any]] ?? []
    drawn = CGSize(width: max(1, size.width), height: max(1, size.height))
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    paper.sublayers = list.prefix(200).compactMap(shape)
    CATransaction.commit()
    setNeedsLayout()
  }

  private func shape(_ s: [String: Any]) -> CALayer? {
    guard let d = s["d"] as? String else { return nil }
    let number = { (key: String, other: Double) in (s[key] as? NSNumber)?.doubleValue ?? other }
    let made = CAShapeLayer()
    var move = CGAffineTransform.identity
    if let m = s["transform"] as? [NSNumber], m.count == 6 {
      let v = m.map { CGFloat($0.doubleValue) }
      move = CGAffineTransform(a: v[0], b: v[1], c: v[2], d: v[3], tx: v[4], ty: v[5])
    }
    // The transform goes on the layer, not the path, so it stretches the stroke as SVG does.
    made.anchorPoint = .zero
    made.path = PathReader.read(d)
    made.setAffineTransform(move)
    made.fillColor = color(s["fill"], number("fillOpacity", 1))
    made.strokeColor = color(s["stroke"], number("strokeOpacity", 1))
    made.lineWidth = number("strokeWidth", 1)
    made.fillRule = s["fillRule"] as? String == "evenodd" ? .evenOdd : .nonZero
    made.lineCap = CAShapeLayerLineCap(rawValue: s["lineCap"] as? String ?? "butt")
    made.lineJoin = CAShapeLayerLineJoin(rawValue: s["lineJoin"] as? String ?? "miter")
    made.lineDashPattern = (s["dash"] as? [NSNumber]).flatMap { $0.isEmpty ? nil : $0 }
    made.opacity = Float(number("opacity", 1))
    made.contentsScale = UIScreen.main.scale
    return made
  }

  private func color(_ value: Any?, _ opacity: Double) -> CGColor? {
    guard let hex = value as? String, hex.count == 7, let rgb = UInt32(hex.dropFirst(), radix: 16) else { return nil }
    return UIColor(red: CGFloat(rgb >> 16 & 255) / 255, green: CGFloat(rgb >> 8 & 255) / 255,
                   blue: CGFloat(rgb & 255) / 255, alpha: opacity).cgColor
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let scale = min(bounds.width / drawn.width, bounds.height / drawn.height)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    paper.setAffineTransform(CGAffineTransform(a: scale, b: 0, c: 0, d: scale,
                                               tx: (bounds.width - drawn.width * scale) / 2,
                                               ty: (bounds.height - drawn.height * scale) / 2))
    // Shapes are drawn at the layer's own scale, so tell it how much bigger they are shown.
    for made in paper.sublayers ?? [] { made.contentsScale = traitCollection.displayScale * max(1, scale) }
    CATransaction.commit()
  }
}
