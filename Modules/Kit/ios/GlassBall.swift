import UIKit

/// A ball with a screen's icon in it, filling up with that screen's colour as it gets written. The liquid
/// stays level however the ball turns, and slops about when it is thrown.
final class GlassBall: UIView {
  private let icon = GlyphBox()
  /// The liquid, cut to the wave.
  private let wet = UIView()
  private let wave = CAShapeLayer()
  private var drawn: CGFloat = 0

  var colour = UIColor.black { didSet { wet.backgroundColor = colour } }
  var isStill = false
  private(set) var level: CGFloat = 0
  private var shown: CGFloat = 0, rising: CGFloat = 0
  private var phase = CGFloat.random(in: 0..<1)
  private var lean: CGFloat = 0, leaning: CGFloat = 0
  private var chop: CGFloat = 0

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    backgroundColor = .white
    clipsToBounds = true
    wet.clipsToBounds = true
    wave.fillColor = UIColor.black.cgColor
    wave.anchorPoint = .zero
    wet.layer.mask = wave
    addSubview(wet)
    addSubview(icon)
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  func setIcon(_ json: String, size: CGSize) { icon.show(json, size: size) }

  func fill(_ level: CGFloat, atOnce: Bool = false) {
    self.level = min(1, max(0, level))
    if atOnce { shown = self.level; rising = 0; draw(turned: 0) }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let d = min(bounds.width, bounds.height)
    guard d > 0, d != drawn else { return }
    drawn = d
    layer.cornerRadius = d / 2
    let rim = max(3, d * 0.055), inner = d - rim * 2
    wet.frame = CGRect(x: rim, y: rim, width: inner, height: inner)
    wet.layer.cornerRadius = inner / 2
    icon.frame = CGRect(x: d * 0.24, y: d * 0.24, width: d * 0.52, height: d * 0.52)
    // Two waves longer than the ball is wide, so sliding it by one of them never shows an end.
    let long = inner, tall = inner * 0.045
    let path = CGMutablePath()
    path.move(to: CGPoint(x: -long * 1.5, y: inner * 2.2))
    for i in 0...72 {
      let x = -long * 1.5 + long * 3 * CGFloat(i) / 72
      path.addLine(to: CGPoint(x: x, y: sin(x / long * 2 * .pi) * tall))
    }
    path.addLine(to: CGPoint(x: long * 1.5, y: inner * 2.2))
    path.closeSubpath()
    wave.path = path
    draw(turned: 0)
  }

  /// Moves the liquid on. `turned` is how far the ball has rolled, `push` how fast it is going sideways.
  func step(_ dt: CGFloat, turned: CGFloat = 0, push: CGFloat = 0) {
    // Springs with a little give: the level arrives without a bounce, the surface rocks before it settles.
    rising += (18 * (level - shown) - 8.5 * rising) * dt
    shown += rising * dt
    let wanted = max(-0.5, min(0.5, push / 1400))
    leaning += (90 * (wanted - lean) - 5 * leaning) * dt
    lean += leaning * dt
    chop += (min(1, abs(push) / 500 + abs(rising) * 6) - chop) * min(1, dt * 3)
    phase += dt * (0.32 + 0.5 * chop)
    if phase > 1 { phase -= 1 }
    draw(turned: turned)
  }

  private func draw(turned: CGFloat) {
    let inner = wet.bounds.width
    guard inner > 0 else { return }
    // Full means full: the wave ends up above the top.
    let up = inner * (1.08 * shown - 0.04)
    let middle = CGPoint(x: inner / 2, y: inner / 2)
    var move = CGAffineTransform(translationX: middle.x, y: middle.y)
    move = move.rotated(by: lean - turned)
    move = move.translatedBy(x: isStill ? 0 : (phase - 0.5) * inner, y: inner / 2 - up)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    wave.setAffineTransform(move)
    CATransaction.commit()
  }
}

/// The view behind `BallView`: one ball, bobbing where it is.
final class BallBox: UIView {
  let ball = GlassBall()
  private var clock: CADisplayLink?
  private var isPlaced = false
  var isStill = false { didSet { ball.isStill = isStill; run() } }
  var level: Double = 0 {
    didSet {
      ball.fill(level, atOnce: !isPlaced || isStill)
      isPlaced = true
    }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    addSubview(ball)
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  override func layoutSubviews() {
    super.layoutSubviews()
    let d = min(bounds.width, bounds.height)
    ball.bounds.size = CGSize(width: d, height: d)
    ball.center = CGPoint(x: bounds.midX, y: bounds.midY)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    run()
  }

  private func run() {
    clock?.invalidate()
    clock = nil
    guard window != nil, !isStill else { return }
    clock = CADisplayLink(target: Weak(self), selector: #selector(Weak.tick))
    clock?.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
    clock?.add(to: .main, forMode: .common)
  }

  /// A display link keeps what it calls, so it calls this instead.
  private final class Weak: NSObject {
    weak var box: BallBox?
    init(_ box: BallBox) { self.box = box }
    @objc func tick(_ clock: CADisplayLink) {
      box?.ball.step(min(0.05, clock.targetTimestamp - clock.timestamp))
    }
  }
}
