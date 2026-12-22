import CoreMotion
import CoreText
import UIKit

/// The view behind `PitView`. UIKit Dynamics moves everything; this adds the figure to land on, the fingers,
/// the way the phone is held, and the liquid.
final class PitBox: UIView, UICollisionBehaviorDelegate {
  var onTap: ((String) -> Void)?
  var onHold: ((CGPoint, Bool) -> Void)?
  var onBump: ((CGFloat) -> Void)?
  var isStill = false { didSet { if isStill != oldValue { calm() } } }
  var isPaused = false { didSet { if isPaused != oldValue { wake() } } }

  /// Something in the pit. What is seen is inside it, because the physics owns its own transform.
  fileprivate final class Toy: UIView {
    let id: String
    let ball: GlassBall?
    let face: UIView
    let body: UIDynamicItemBehavior
    var shape: UIBezierPath?
    var bumped = 0.0
    /// Held, or let go of in front of the figure, so it doesn't land on it.
    var isInFront = false

    init(id: String, face: UIView, size: CGSize) {
      self.id = id
      self.face = face
      ball = face as? GlassBall
      body = UIDynamicItemBehavior()
      super.init(frame: CGRect(origin: .zero, size: size))
      face.frame = bounds
      addSubview(face)
      body.addItem(self)
      body.elasticity = ball == nil ? 0.32 : 0.46
      body.friction = 0.4
      body.resistance = 0.12
      body.angularResistance = 0.9
      body.density = ball == nil ? 0.8 : 1
      if ball == nil {
        // A pill: half a circle at each end, as few straight sides as look round.
        let r = size.height / 2, reach = max(0, size.width / 2 - r)
        let path = UIBezierPath()
        for (side, start) in [(CGFloat(1), -CGFloat.pi / 2), (CGFloat(-1), CGFloat.pi / 2)] {
          for i in 0...4 {
            let a = start + .pi * CGFloat(i) / 4
            let p = CGPoint(x: side * reach + r * cos(a), y: r * sin(a))
            if path.isEmpty { path.move(to: p) } else { path.addLine(to: p) }
          }
        }
        path.close()
        shape = path
      }
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    override var collisionBoundsType: UIDynamicItemCollisionBoundsType { ball == nil ? .path : .ellipse }
    override var collisionBoundingPath: UIBezierPath { shape ?? UIBezierPath() }
    var turned: CGFloat { atan2(transform.b, transform.a) }

    /// Fingers are bigger than words.
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool { bounds.insetBy(dx: -8, dy: -8).contains(point) }
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? { self.point(inside: point, with: event) ? self : nil }
    override func accessibilityActivate() -> Bool {
      (superview as? PitBox)?.tapped(self)
      return true
    }
  }

  /// A finger on something: where in it the finger is, and where the finger has just been, for how fast it lets go.
  private struct Grip {
    let toy: Toy, offset: CGPoint, from: CGPoint, at: Double
    var path: [(p: CGPoint, t: Double)]
    var hasMoved = false

    mutating func move(to p: CGPoint, at t: Double) {
      if hypot(p.x - from.x, p.y - from.y) > 8 { hasMoved = true }
      path.append((p, t))
      while path.count > 2, t - path[0].t > 0.09 { path.removeFirst() }
    }

    func speed(at t: Double) -> CGPoint {
      guard hasMoved, let first = path.first, let last = path.last, t - last.t < 0.08, last.t - first.t > 0.004 else { return .zero }
      let took = last.t - first.t
      return CGPoint(x: (last.p.x - first.p.x) / took, y: (last.p.y - first.p.y) / took)
    }
  }

  private lazy var animator = UIDynamicAnimator(referenceView: self)
  private let gravity = UIGravityBehavior()
  private let walls = UICollisionBehavior()
  /// Persona, apart from the walls, so that something in a finger can pass in front of it.
  private let persona = UICollisionBehavior()
  private var outline: (head: CGRect, bust: UIBezierPath)?
  /// What the figure holds up on its head.
  private var load: CGRect?
  private let upkeep = UIDynamicBehavior()
  private var toys: [Toy] = []
  /// Speeds to give at the next step. A held toy can't move, and one just let go of is still held until then.
  private var pushes: [(toy: Toy, speed: CGPoint, spin: CGFloat, isThrow: Bool)] = []
  private var grips: [UITouch: Grip] = [:]
  private var figure: CGRect = .zero
  private var laid = CGSize.zero
  private var isOpen = false
  private var clock: CADisplayLink?
  private let motion = CMMotionManager()
  private var lastShake = 0.0, lastTick = 0.0
  /// When the person last did something here. The phone doesn't tap by itself while it lies on a table.
  private var lastHand = 0.0
  private let light = UIImpactFeedbackGenerator(style: .light)
  private let soft = UIImpactFeedbackGenerator(style: .soft)

  override init(frame: CGRect) {
    super.init(frame: frame)
    isMultipleTouchEnabled = true
    gravity.magnitude = 1.7
    walls.collisionDelegate = self
    persona.collisionMode = .boundaries
    persona.collisionDelegate = self
    upkeep.action = { [weak self] in self?.settle() }
    for behavior in [gravity, walls, persona, upkeep] { animator.addBehavior(behavior) }
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  // MARK: The place

  func stand(x: CGFloat, top: CGFloat, size: CGFloat) {
    let next = CGRect(x: x - size / 2, y: top, width: size, height: size)
    guard next != figure, size > 0 else { return }
    figure = next
    build()
  }

  func hold(_ next: CGRect?, ball size: CGFloat) {
    guard next != load else { return }
    load = next
    build()
    guard next != nil else { return }
    for toy in toys where toy.ball == nil { burst(toy) }
    for toy in toys where toy.bounds.width > size {
      // The physics only looks at how big something is when it is handed over.
      if !isStill { leave(toy) }
      UIView.animate(withDuration: isStill ? 0 : 0.4, delay: 0, usingSpringWithDamping: 0.75, initialSpringVelocity: 0) {
        toy.bounds.size = CGSize(width: size, height: size)
        toy.face.frame = toy.bounds
        toy.face.layoutIfNeeded()
      }
      if !isStill { enter(toy) }
    }
    arrange()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.size != laid else { return }
    laid = bounds.size
    build()
  }

  private func build() {
    guard bounds.width > 0 else { return }
    walls.removeAllBoundaries()
    persona.removeAllBoundaries()
    outline = nil
    let w = bounds.width, h = bounds.height, sky = -h * 1.5
    walls.addBoundary(withIdentifier: "left" as NSString, from: CGPoint(x: 0, y: sky), to: CGPoint(x: 0, y: h * 2))
    walls.addBoundary(withIdentifier: "right" as NSString, from: CGPoint(x: w, y: sky), to: CGPoint(x: w, y: h * 2))
    walls.addBoundary(withIdentifier: "sky" as NSString, from: CGPoint(x: 0, y: sky), to: CGPoint(x: w, y: sky))
    if !isOpen {
      walls.addBoundary(withIdentifier: "floor" as NSString, from: CGPoint(x: -w, y: h - 6), to: CGPoint(x: w * 2, y: h - 6))
      if figure.width > 0 {
        // Persona's own outline, from PersonaScene: the head, then the shoulders.
        let at = { (x: CGFloat, y: CGFloat) in
          CGPoint(x: self.figure.minX + x * self.figure.width, y: self.figure.minY + y * self.figure.width)
        }
        let a = at(0.285, 0.034), b = at(0.715, 0.65)
        let head = CGRect(x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y)
        persona.addBoundary(withIdentifier: "head" as NSString, for: UIBezierPath(ovalIn: head))
        let bust = UIBezierPath()
        bust.move(to: at(0.37, 0.6))
        for p in [(0.36, 0.74), (0.21, 0.835), (0.034, 0.932), (-0.04, 0.99), (-0.06, 1.3), (1.06, 1.3), (1.04, 0.99), (0.966, 0.932),
                  (0.79, 0.835), (0.64, 0.74), (0.63, 0.6)] { bust.addLine(to: at(p.0, p.1)) }
        bust.close()
        persona.addBoundary(withIdentifier: "bust" as NSString, for: bust)
        outline = (head, bust)
      }
      if let load {
        // A low roof, so nothing stays lying on top of it.
        let roof = UIBezierPath()
        for (i, p) in [CGPoint(x: load.minX, y: load.maxY), CGPoint(x: load.minX, y: load.minY + 6), CGPoint(x: load.midX - 4, y: load.minY - 8),
                       CGPoint(x: load.maxX, y: load.minY + 6), CGPoint(x: load.maxX, y: load.maxY)].enumerated() {
          if i == 0 { roof.move(to: p) } else { roof.addLine(to: p) }
        }
        roof.close()
        persona.addBoundary(withIdentifier: "load" as NSString, for: roof)
      }
    }
    arrange()
  }

  /// Reduce Motion was turned on or off, perhaps halfway.
  private func calm() {
    letGo()
    pushes = []
    for toy in toys {
      if isStill { leave(toy) }
      toy.isInFront = false
      toy.transform = .identity
      toy.isHidden = false
      toy.ball?.isStill = isStill
      if let ball = toy.ball, isStill { ball.fill(ball.level, atOnce: true) }
      if !isStill { enter(toy) }
    }
    arrange()
    wake()
  }

  /// Hands a toy to the physics.
  private func enter(_ toy: Toy) {
    animator.addBehavior(toy.body)
    gravity.addItem(toy)
    walls.addItem(toy)
    persona.addItem(toy)
  }

  private func leave(_ toy: Toy) {
    pushes.removeAll { $0.toy === toy }
    gravity.removeItem(toy)
    walls.removeItem(toy)
    persona.removeItem(toy)
    animator.removeBehavior(toy.body)
  }

  /// Without motion the balls stand side by side around the top of the head, and the words aren't shown.
  private func arrange() {
    guard isStill else { return }
    let balls = toys.filter { $0.ball != nil }
    if let load {
      // Beside the head, left and right in turn, under what it holds up.
      for (i, toy) in balls.enumerated() {
        let d = toy.bounds.width
        toy.transform = .identity
        toy.center = CGPoint(x: i % 2 == 0 ? 14 + d / 2 : bounds.width - 14 - d / 2, y: load.maxY + d * (0.7 + CGFloat(i / 2) * 1.1))
      }
      return
    }
    let gap: CGFloat = 10
    let wide = balls.reduce(-gap) { $0 + $1.bounds.width + gap }
    let scale = min(1, (bounds.width - 32) / max(1, wide))
    var x = (bounds.width - wide * scale) / 2
    for toy in balls {
      let d = toy.bounds.width * scale
      toy.transform = CGAffineTransform(scaleX: scale, y: scale)
      toy.center = CGPoint(x: x + d / 2, y: figure.minY - d / 2 + 10)
      x += d + gap * scale
    }
    for toy in toys where toy.ball == nil { toy.isHidden = true }
  }

  // MARK: Putting things in

  func addWord(_ id: String, text: String, size: CGFloat, colour: UIColor, ink: UIColor) {
    guard toy(id) == nil, !text.isEmpty else { return }
    let pill = Pill(text, size: size, ink: ink, colour: colour, widest: bounds.width * 0.72)
    if toys.isEmpty { lastHand = CACurrentMediaTime() }
    drop(Toy(id: id, face: pill, size: pill.bounds.size))
  }

  func addBall(_ id: String, label: String, icon: String, box: CGSize, size: CGFloat, colour: UIColor) {
    guard toy(id) == nil else { return }
    let ball = GlassBall()
    ball.isStill = isStill
    ball.colour = colour
    ball.setIcon(icon, size: box)
    let made = Toy(id: id, face: ball, size: CGSize(width: size, height: size))
    made.isAccessibilityElement = true
    made.accessibilityTraits = [.button, .updatesFrequently]
    made.accessibilityLabel = label
    made.accessibilityValue = "0% made"
    // It comes out of a word, as if that had turned into it: the highest, then the furthest from the other balls.
    let balls = toys.filter { $0.ball != nil }
    let word = toys.filter { $0.ball == nil }.max { a, b in
      func room(_ toy: Toy) -> CGFloat {
        balls.map { hypot($0.center.x - toy.center.x, $0.center.y - toy.center.y) }.min() ?? -toy.center.y
      }
      return room(a) < room(b)
    }
    drop(made, from: isStill ? nil : word?.center)
    if let word { burst(word) }
  }

  private func drop(_ toy: Toy, from place: CGPoint? = nil) {
    toys.append(toy)
    addSubview(toy)
    let w = bounds.width, half = toy.bounds.width / 2 + 4
    if isStill {
      arrange()
      toy.alpha = 0
      UIView.animate(withDuration: 0.25) { toy.alpha = 1 }
      return
    }
    var x = CGFloat.random(in: min(half, w / 2)...max(w - half, w / 2))
    // Beside what the figure holds up, on the side with fewer.
    if let load {
      let isLeft = toys.filter { $0.center.x < load.midX }.count * 2 <= toys.count
      x = isLeft ? load.minX / 2 : (load.maxX + w) / 2
    }
    toy.center = place ?? CGPoint(x: x, y: -toy.bounds.height)
    if place == nil { toy.transform = CGAffineTransform(rotationAngle: .random(in: -0.5...0.5)) }
    enter(toy)
    if place != nil {
      toy.face.transform = CGAffineTransform(scaleX: 0.3, y: 0.3)
      UIView.animate(withDuration: 0.5, delay: 0, usingSpringWithDamping: 0.6, initialSpringVelocity: 0,
                     options: .allowUserInteraction) { toy.face.transform = .identity }
      toy.body.addLinearVelocity(CGPoint(x: .random(in: -120...120), y: -520), for: toy)
      knock(0.9)
    } else {
      toy.body.addLinearVelocity(CGPoint(x: .random(in: -60...60), y: 260), for: toy)
    }
    toy.body.addAngularVelocity(.random(in: -1.6...1.6), for: toy)
  }

  private func toy(_ id: String) -> Toy? { toys.first { $0.id == id } }

  // MARK: What happens to them

  func fill(_ id: String, _ level: CGFloat) {
    guard let toy = toy(id), let ball = toy.ball else { return }
    let wasFull = ball.level >= 1
    ball.fill(level, atOnce: isStill)
    toy.accessibilityValue = "\(Int(ball.level * 100))% made"
    if ball.level >= 1, !wasFull { hop(toy, by: 620) }
  }

  func place(of id: String) -> CGRect? {
    guard let toy = toy(id) else { return nil }
    let d = toy.bounds.width * (isStill ? toy.transform.a : 1)
    return CGRect(x: toy.center.x - d / 2, y: toy.center.y - d / 2, width: d, height: d)
  }

  func burst(_ id: String) { if let toy = toy(id) { burst(toy) } }

  private func burst(_ toy: Toy) {
    release(toy)
    let colour = toy.ball?.colour ?? toy.face.backgroundColor ?? .white
    toy.isUserInteractionEnabled = false
    toy.isAccessibilityElement = false
    guard !isStill else { toy.removeFromSuperview(); return }
    UIView.animate(withDuration: 0.09, delay: 0, options: .curveEaseOut) {
      toy.face.transform = CGAffineTransform(scaleX: 1.16, y: 1.16)
      toy.face.alpha = 0
    } completion: { _ in toy.removeFromSuperview() }
    for i in 0..<9 {
      let r = CGFloat.random(in: 4...9)
      let bit = UIView(frame: CGRect(x: 0, y: 0, width: r * 2, height: r * 2))
      bit.isUserInteractionEnabled = false
      bit.backgroundColor = colour
      bit.layer.cornerRadius = r
      bit.center = toy.center
      addSubview(bit)
      let a = CGFloat(i) / 9 * 2 * .pi + .random(in: -0.3...0.3), far = CGFloat.random(in: 50...105)
      UIView.animate(withDuration: .random(in: 0.38...0.6), delay: 0, options: .curveEaseOut) {
        bit.center = CGPoint(x: toy.center.x + cos(a) * far * 1.2, y: toy.center.y + sin(a) * far)
        bit.transform = CGAffineTransform(scaleX: 0.01, y: 0.01)
      } completion: { _ in bit.removeFromSuperview() }
    }
  }

  func send(_ id: String, to place: CGPoint, size: CGFloat) {
    guard let toy = toy(id) else { return }
    release(toy)
    toy.isUserInteractionEnabled = false
    toy.isAccessibilityElement = false
    let scale = size / max(1, toy.bounds.width)
    UIView.animate(withDuration: isStill ? 0.2 : 0.5, delay: 0, usingSpringWithDamping: isStill ? 1 : 0.86, initialSpringVelocity: 0) {
      if !self.isStill {
        toy.center = place
        toy.transform = CGAffineTransform(scaleX: scale, y: scale)
      }
    }
    UIView.animate(withDuration: 0.16, delay: isStill ? 0 : 0.34, options: .curveEaseOut) { toy.alpha = 0 } completion: { _ in
      toy.removeFromSuperview()
    }
  }

  private func release(_ toy: Toy) {
    toys.removeAll { $0 === toy }
    for (touch, grip) in grips where grip.toy === toy {
      grips[touch] = nil
      onHold?(grip.toy.center, false)
    }
    leave(toy)
    // They hold on to each other otherwise.
    toy.body.removeItem(toy)
  }

  private func hop(_ toy: Toy, by speed: CGFloat) {
    push(toy, CGPoint(x: .random(in: -160...160), y: -speed), spin: .random(in: -3...3))
  }

  private func push(_ toy: Toy, _ speed: CGPoint, spin: CGFloat, isThrow: Bool = false) {
    guard !isStill, toys.contains(where: { $0 === toy }) else { return }
    pushes.append((toy, speed, spin, isThrow))
    // Everything may be lying still, and then there is no next step.
    animator.updateItem(usingCurrentState: toy)
  }

  func hop(_ id: String) { if let toy = toy(id), !isHeld(toy) { hop(toy, by: 560) } }

  func jolt() {
    guard !isStill else { return }
    lastHand = CACurrentMediaTime()
    soft.impactOccurred()
    for toy in toys where !isHeld(toy) { hop(toy, by: .random(in: 380...820)) }
  }

  func empty() {
    isOpen = true
    letGo()
    guard !isStill else {
      UIView.animate(withDuration: 0.2) { self.alpha = 0 }
      return
    }
    build()
    for toy in toys {
      toy.isUserInteractionEnabled = false
      toy.isAccessibilityElement = false
      toy.body.addLinearVelocity(CGPoint(x: 0, y: 500), for: toy)
    }
  }

  /// Runs with every step of the physics.
  private func settle() {
    let given = pushes
    pushes = []
    for (toy, speed, spin, isThrow) in given where !isHeld(toy) {
      let v = isThrow ? toy.body.linearVelocity(for: toy) : .zero
      toy.body.addLinearVelocity(CGPoint(x: speed.x - v.x, y: speed.y - v.y), for: toy)
      toy.body.addAngularVelocity(spin, for: toy)
    }
    for toy in toys {
      let v = toy.body.linearVelocity(for: toy), spin = toy.body.angularVelocity(for: toy)
      // Like toys with a weight in the bottom: while they move they turn the right way up, so they can be read.
      if abs(spin) > 0.05 || hypot(v.x, v.y) > 12 {
        toy.body.addAngularVelocity(-(toy.turned * (toy.ball == nil ? 0.42 : 0.3) + spin * 0.03), for: toy)
      }
      if isHeld(toy) { continue }
      let isNow = isOver(toy)
      if toy.isInFront, !isNow {
        toy.isInFront = false
        persona.addItem(toy)
      } else if isNow, toy.isInFront || isOver(toy, deep: true) { toss(toy, v) }
      // Thrown hard enough, one can slip through a wall between two steps.
      if !isOpen, toy.center.y > bounds.height + 60 || toy.center.x < -60 || toy.center.x > bounds.width + 60 {
        toy.center = CGPoint(x: bounds.midX + .random(in: -60...60), y: -toy.bounds.height)
        animator.updateItem(usingCurrentState: toy)
      }
    }
  }

  /// Whether it is in front of the figure rather than beside it. `deep` when more than half of it is.
  private func isOver(_ toy: Toy, deep: Bool = false) -> Bool {
    guard let outline else { return false }
    let r = deep ? -4 : min(toy.bounds.width, toy.bounds.height) / 2
    let head = outline.head.insetBy(dx: -r, dy: -r)
    if let load, load.insetBy(dx: -r, dy: -r).contains(toy.center) { return true }
    let x = (toy.center.x - head.midX) / (head.width / 2), y = (toy.center.y - head.midY) / (head.height / 2)
    return x * x + y * y < 1 || outline.bust.contains(CGPoint(x: toy.center.x, y: toy.center.y + r))
  }

  /// Let go of on Persona's face, or driven into it: it goes back up, high enough to come down on top.
  private func toss(_ toy: Toy, _ v: CGPoint) {
    guard let outline else { return }
    if !toy.isInFront {
      toy.isInFront = true
      persona.removeItem(toy)
    }
    let far = max(0, toy.center.y - (load?.minY ?? outline.head.minY)) + toy.bounds.height + 30
    let up = sqrt(2 * 1700 * far)
    // On its way out sideways or up already, it is left alone.
    guard v.y > -up * 0.5, abs(v.x) < 900 else { return }
    toy.body.addLinearVelocity(CGPoint(x: 0, y: -up - v.y), for: toy)
  }

  private func isHeld(_ toy: Toy) -> Bool { grips.values.contains { $0.toy === toy } }

  // MARK: Bumps

  func collisionBehavior(_ behavior: UICollisionBehavior, beganContactFor item: UIDynamicItem,
                         withBoundaryIdentifier identifier: NSCopying?, at p: CGPoint) {
    guard let toy = item as? Toy else { return }
    let force = bump(toy)
    if let name = identifier as? NSString, name == "head" || name == "load", force > 0.3 { onBump?(force) }
  }

  func collisionBehavior(_ behavior: UICollisionBehavior, beganContactFor a: UIDynamicItem, with b: UIDynamicItem, at p: CGPoint) {
    if let toy = a as? Toy { _ = bump(toy) }
  }

  private func bump(_ toy: Toy) -> CGFloat {
    let v = toy.body.linearVelocity(for: toy)
    let force = min(1, hypot(v.x, v.y) / 1300)
    let now = CACurrentMediaTime()
    if force > 0.14, now - lastTick > 0.05, now - toy.bumped > 0.12, window != nil {
      lastTick = now
      toy.bumped = now
      knock(0.25 + force * 0.75)
    }
    return force
  }

  private func knock(_ force: CGFloat) {
    guard !grips.isEmpty || CACurrentMediaTime() - lastHand < 2.5 else { return }
    light.impactOccurred(intensity: force)
  }

  // MARK: Fingers

  /// Only the toys take touches; the rest go to what is behind.
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard isUserInteractionEnabled, !isHidden, alpha > 0.01 else { return nil }
    for toy in toys.reversed() where toy.isUserInteractionEnabled && !toy.isHidden {
      if toy.point(inside: convert(point, to: toy), with: event) { return self }
    }
    return nil
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    for touch in touches {
      let p = touch.location(in: self)
      guard let toy = toys.reversed().first(where: { toy in
        toy.isUserInteractionEnabled && !toy.isHidden && toy.point(inside: convert(p, to: toy), with: event) && !isHeld(toy)
      }) else { continue }
      let now = CACurrentMediaTime()
      lastHand = now
      grips[touch] = Grip(toy: toy, offset: CGPoint(x: toy.center.x - p.x, y: toy.center.y - p.y), from: p, at: now, path: [(p, now)])
      if !isStill {
        // It goes exactly where the finger does, and pushes the others out of the way.
        toy.body.isAnchored = true
        bringSubviewToFront(toy)
        swell(toy, 1.08)
      }
      onHold?(p, true)
    }
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
    for touch in touches {
      guard var grip = grips[touch] else { continue }
      for part in event?.coalescedTouches(for: touch) ?? [touch] {
        grip.move(to: part.location(in: self), at: CACurrentMediaTime() - (event?.timestamp ?? 0) + part.timestamp)
      }
      grips[touch] = grip
      let p = touch.location(in: self), toy = grip.toy
      if !isStill, grip.hasMoved {
        if !toy.isInFront {
          toy.isInFront = true
          persona.removeItem(toy)
        }
        // Never far enough into a wall to be pushed out on the wrong side.
        let r = min(toy.bounds.width, toy.bounds.height) / 2
        toy.center = CGPoint(x: min(max(p.x + grip.offset.x, r), bounds.width - r), y: min(p.y + grip.offset.y, bounds.height - 6 - r))
        animator.updateItem(usingCurrentState: toy)
      }
      onHold?(p, true)
    }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    for touch in touches {
      guard let grip = grips.removeValue(forKey: touch) else { continue }
      drop(grip, at: touch.location(in: self), speed: grip.speed(at: CACurrentMediaTime()))
      if !grip.hasMoved, CACurrentMediaTime() - grip.at < 0.4 { tapped(grip.toy) }
    }
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    for touch in touches { if let grip = grips.removeValue(forKey: touch) { drop(grip, at: grip.from) } }
  }

  private func drop(_ grip: Grip, at p: CGPoint, speed: CGPoint = .zero) {
    let toy = grip.toy
    toy.body.isAnchored = false
    if !isStill {
      swell(toy, 1)
      // A throw keeps the finger's speed, up to what the walls can stop.
      let k = min(1, 2600 / max(1, hypot(speed.x, speed.y)))
      push(toy, CGPoint(x: speed.x * k, y: speed.y * k), spin: max(-6, min(6, speed.x * k / 260)), isThrow: true)
    }
    lastHand = CACurrentMediaTime()
    onHold?(p, false)
  }

  private func letGo() {
    for grip in grips.values { drop(grip, at: grip.from) }
    grips = [:]
  }

  private func swell(_ toy: Toy, _ scale: CGFloat) {
    UIView.animate(withDuration: 0.3, delay: 0, usingSpringWithDamping: 0.6, initialSpringVelocity: 0,
                   options: [.allowUserInteraction, .beginFromCurrentState]) {
      toy.face.transform = CGAffineTransform(scaleX: scale, y: scale)
    }
  }

  fileprivate func tapped(_ toy: Toy) {
    light.impactOccurred()
    hop(toy, by: 460)
    onTap?(toy.id)
  }

  // MARK: The clock, and how the phone is held

  override func didMoveToWindow() {
    super.didMoveToWindow()
    wake()
    guard window == nil else { return }
    // It never comes back, and the physics would go on without being seen.
    onHold = nil
    for toy in toys {
      release(toy)
      toy.removeFromSuperview()
    }
    animator.removeAllBehaviors()
  }

  private func wake() {
    clock?.invalidate()
    clock = nil
    motion.stopDeviceMotionUpdates()
    guard window != nil, !isStill, !isPaused else { return }
    clock = CADisplayLink(target: Weak(self), selector: #selector(Weak.tick))
    clock?.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
    clock?.add(to: .main, forMode: .common)
    if motion.isDeviceMotionAvailable {
      motion.deviceMotionUpdateInterval = 1 / 30
      motion.startDeviceMotionUpdates()
    }
  }

  fileprivate func tick(_ dt: CGFloat) {
    for toy in toys {
      guard let ball = toy.ball else { continue }
      ball.step(dt, turned: toy.turned, push: toy.body.linearVelocity(for: toy).x)
    }
    guard let held = motion.deviceMotion else { return }
    // Down is always a little down, or everything would drift about when the phone lies on a table.
    let next = CGVector(dx: held.gravity.x, dy: max(0.35, -held.gravity.y))
    let now = gravity.gravityDirection
    if hypot(next.dx - now.dx / 1.7, next.dy - now.dy / 1.7) > 0.03 {
      gravity.gravityDirection = CGVector(dx: next.dx * 1.7, dy: next.dy * 1.7)
    }
    let push = held.userAcceleration, time = CACurrentMediaTime()
    if hypot(push.x, hypot(push.y, push.z)) > 1.3, time - lastShake > 0.35 {
      lastShake = time
      jolt()
    }
  }

  /// A display link keeps what it calls, so it calls this instead.
  private final class Weak: NSObject {
    weak var box: PitBox?
    init(_ box: PitBox) { self.box = box }
    @objc func tick(_ clock: CADisplayLink) { box?.tick(min(0.05, clock.targetTimestamp - clock.timestamp)) }
  }
}

/// One of their words on a colour. It is drawn here because a label cuts off scripts that hang lower than the typeface,
/// such as Telugu.
private final class Pill: UIView {
  private let line: CTLine
  private let start: CGPoint

  init(_ text: String, size: CGFloat, ink: UIColor, colour: UIColor, widest: CGFloat) {
    func set(_ text: String, _ size: CGFloat) -> (CTLine, UIFont, CGFloat) {
      let font = Typeface.font(size: size, weight: 900, stretch: 62)
      let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: [
        .font: font, .kern: -0.02 * size, NSAttributedString.Key(kCTForegroundColorAttributeName as String): ink.cgColor,
      ]))
      return (line, font, CTLineGetTypographicBounds(line, nil, nil, nil))
    }
    let side: CGFloat = 0.43
    var size = size
    var (line, font, wide) = set(text, size)
    // A long word gets smaller, down to half, and after that it is cut short.
    if wide + side * 2 * size > widest {
      size *= max(0.5, widest / (wide + side * 2 * size))
      (line, font, wide) = set(text, size)
      let room = widest - side * 2 * size
      if wide > room + 1, let cut = CTLineCreateTruncatedLine(line, room, .end, set("…", size).0) {
        line = cut
        wide = CTLineGetTypographicBounds(cut, nil, nil, nil)
      }
    }
    var high = size * 1.32
    var base = (high - font.lineHeight) / 2 + font.ascender
    let drawn = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds), margin = size * 0.15
    let over = max(0, margin - (base - drawn.maxY))
    base += over
    high = max(high + over, base - drawn.minY + margin).rounded()
    let across = max(high, (wide + side * 2 * size).rounded())
    self.line = line
    start = CGPoint(x: (across - wide) / 2, y: base)
    super.init(frame: CGRect(x: 0, y: 0, width: across, height: high))
    backgroundColor = colour
    clipsToBounds = true
    layer.cornerRadius = high / 2
    isUserInteractionEnabled = false
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  override func draw(_ rect: CGRect) {
    guard let context = UIGraphicsGetCurrentContext() else { return }
    context.textMatrix = .identity
    context.translateBy(x: start.x, y: start.y)
    context.scaleBy(x: 1, y: -1)
    context.textPosition = .zero
    CTLineDraw(line, context)
  }
}
