// Persona's motion and the view that runs it on the display's clock. The springs, blinks, breath
// and drift are player.ts's, stepped at 1/240 s so a dropped frame never blows up a spring.

import CoreGraphics
import Foundation
import QuartzCore

private struct Spring {
  var x = 0.0
  var v = 0.0

  mutating func step(to target: Double, _ c: SpringConfig, _ dt: Double) {
    v += (-c.stiffness * (x - target) - c.damping * v) / c.mass * dt
    x += v * dt
  }
}

/// Everything that moves, as plain numbers, so it can be checked without a screen.
struct PersonaMotion {
  static let step = 1.0 / 240

  /// Where to look, -1 to 1; right and down are positive.
  var lookX = 0.0
  var lookY = 0.0
  var lean = 0.0

  private var ex = Spring(), ey = Spring(), hx = Spring(), hy = Spring(), bx = Spring(), by = Spring()
  private var blend = Spring(x: 1, v: 0)
  private var from = FacePose()
  private var to = FacePose()
  private var name = "neutral"
  private var time = 0.0
  private var phase = 0.0
  private var drift = 0.0
  private var pending = 0.0

  /// Unknown names are ignored. Returns whether the expression changed.
  @discardableResult
  mutating func feel(_ next: String) -> Bool {
    guard next != name, let pose = personaExpressions[next] else { return false }
    from = mixFace(from, to, blend.x)
    to = pose
    name = next
    blend = Spring()
    return true
  }

  mutating func advance(_ dt: Double) {
    // A long stall is not replayed: the figure just carries on.
    pending += min(max(0, dt), 0.1)
    let step = Self.step
    let x = min(1, max(-1, lookX + lean))
    let y = min(1, max(-1, lookY))
    while pending >= step - 1e-12 {
      pending -= step
      ex.step(to: x, PersonaSprings.eyes, step)
      ey.step(to: y, PersonaSprings.eyes, step)
      hx.step(to: x, PersonaSprings.head, step)
      hy.step(to: y, PersonaSprings.head, step)
      bx.step(to: x, PersonaSprings.body, step)
      by.step(to: y, PersonaSprings.body, step)
      blend.step(to: 1, PersonaSprings.face, step)
      let t = blend.x
      if from.pulse + (to.pulse - from.pulse) * t > 0.001 {
        phase = (phase + step * (from.rate + (to.rate - from.rate) * t))
          .truncatingRemainder(dividingBy: 1000)
      }
      drift = (drift + step).truncatingRemainder(dividingBy: 100000)
      time += step
    }
  }

  /// Puts everything at rest, the expression fully arrived and the eyes ahead.
  mutating func rest() {
    ex = Spring()
    ey = Spring()
    hx = Spring()
    hy = Spring()
    bx = Spring()
    by = Spring()
    blend = Spring(x: 1, v: 0)
    time = 0
    phase = 0
    drift = 0
    pending = 0
  }

  /// Only breathing and drifting, which can't be told from a slower film of it. Says so a little before a blink.
  var isQuiet: Bool {
    let every = PersonaIdle.blinkEvery, whole = every + PersonaIdle.blinkClose + PersonaIdle.blinkOpen
    let t = time.truncatingRemainder(dividingBy: whole)
    guard t > 0.02, t < every - 0.12 else { return false }
    let x = min(1, max(-1, lookX + lean)), y = min(1, max(-1, lookY))
    func isStill(_ s: Spring, _ to: Double) -> Bool { abs(s.x - to) < 0.004 && abs(s.v) < 0.02 }
    return to.pulse * to.rate < 0.2 && to.orbit == 0 && to.ping == 0 && to.shake == 0 && isStill(blend, 1)
      && isStill(ex, x) && isStill(ey, y) && isStill(hx, x) && isStill(hy, y) && isStill(bx, x) && isStill(by, y)
  }

  private var blink: Double {
    let every = PersonaIdle.blinkEvery, close = PersonaIdle.blinkClose, open = PersonaIdle.blinkOpen
    let t = time.truncatingRemainder(dividingBy: every + close + open)
    if t < every { return 0 }
    if t < every + close { return (t - every) / close }
    return 1 - (t - every - close) / open
  }

  /// -1 out to 1 in, easing at each end.
  private var breath: Double {
    let half = PersonaIdle.breath
    let u = time.truncatingRemainder(dividingBy: half * 2) / half
    return -cos((u <= 1 ? u : 2 - u) * .pi)
  }

  var input: SceneInput {
    let shut = blink
    return SceneInput(
      ex: ex.x, ey: ey.x, hx: hx.x, hy: hy.x, bx: bx.x, by: by.x, blinkL: shut, blinkR: shut,
      face: mixFace(from, to, blend.x), phase: phase, breath: breath, drift: drift)
  }
}

#if canImport(UIKit)
import UIKit

/// A display link holds its target strongly, so it gets this instead of the view.
private final class Tick: NSObject {
  weak var view: FaceEngineView?

  init(_ view: FaceEngineView) {
    self.view = view
  }

  @objc func tick(_ link: CADisplayLink) {
    if let view { view.tick(link) } else { link.invalidate() }
  }
}

final class FaceEngineView: UIView {
  private let persona = PersonaLayer()
  private var motion = PersonaMotion()
  private var link: CADisplayLink?
  private var last: CFTimeInterval?
  private var rate: Float = 0
  private var isStill = false
  private var posed: (size: CGFloat, drop: CGFloat, cornerRadius: CGFloat, melts: Bool)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    isOpaque = false
    layer.addSublayer(persona.root)
    draw()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  deinit {
    link?.invalidate()
  }

  func feel(_ name: String) {
    guard motion.feel(name) else { return }
    guard isStill else { return pace() }
    motion.rest()
    draw()
  }

  func look(x: CGFloat, y: CGFloat) {
    guard x.isFinite, y.isFinite else { return }
    motion.lookX = x
    motion.lookY = y
    pace()
  }

  func lean(x: CGFloat) {
    guard x.isFinite, x != motion.lean else { return }
    motion.lean = x
    pace()
  }

  func pose(size: CGFloat, drop: CGFloat, cornerRadius: CGFloat, melts: Bool) {
    guard size.isFinite, drop.isFinite, cornerRadius.isFinite else { return }
    posed = (max(0, size), drop, max(0, cornerRadius), melts)
    place()
  }

  func setStill(_ still: Bool) {
    guard still != isStill else { return }
    isStill = still
    if still {
      motion.rest()
      draw()
    }
    run()
  }

  override var isHidden: Bool {
    didSet { run() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    place()
    run()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    place()
  }

  private func place() {
    // Until the app poses it, the figure sits whole in the middle.
    let size = posed?.size ?? min(bounds.width, bounds.height)
    let isRedrawn = persona.pose(
      in: bounds, size: size, drop: posed?.drop ?? (bounds.height - size) / 2,
      cornerRadius: posed?.cornerRadius ?? 0, melts: posed?.melts ?? false,
      screenScale: max(1, traitCollection.displayScale))
    guard isRedrawn else { return }
    draw()
    pace()
  }

  private func draw() {
    var input = motion.input
    // At rest the chest is fully breathed out, as in the source.
    if isStill { input.breath = -1 }
    persona.draw(computeScene(input, isSmall: persona.isSmall))
  }

  private func run() {
    let wanted = window != nil && !isHidden && !isStill
    guard wanted != (link != nil) else { return }
    if wanted {
      let next = CADisplayLink(target: Tick(self), selector: #selector(Tick.tick(_:)))
      link = next
      last = nil
      rate = 0
      pace()
      next.add(to: .main, forMode: .common)
    } else {
      link?.invalidate()
      link = nil
    }
  }

  /// Every refresh while it moves. At rest a small figure drifts by less than a point a second, so a few will do.
  private func pace() {
    guard let link else { return }
    let next: Float = !motion.isQuiet ? 120 : persona.isSmall ? 20 : 60
    guard next != rate else { return }
    rate = next
    link.preferredFrameRateRange = CAFrameRateRange(minimum: min(next, 60), maximum: next, preferred: next)
  }

  fileprivate func tick(_ link: CADisplayLink) {
    let now = link.targetTimestamp
    motion.advance(now - (last ?? now))
    last = now
    draw()
    pace()
  }
}
#endif
