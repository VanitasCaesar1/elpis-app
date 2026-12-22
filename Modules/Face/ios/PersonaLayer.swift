// Draws a `PersonaScene` with Core Animation: the layers, gradients and fade of Persona's SVG.
// Shapes and gradients live in drawing units under one scaled `figure` layer, so posing the
// figure never rebuilds a path. Blurs are approximated, or dropped where they can't be seen.

import CoreGraphics
import Foundation
import QuartzCore

private func color(_ rgb: UInt32, _ alpha: CGFloat = 1) -> CGColor {
  CGColor(
    srgbRed: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
    blue: CGFloat(rgb & 255) / 255, alpha: alpha)
}

/// The light palette.
private enum Palette {
  static let eye: UInt32 = 0xffffff
  static let eyeLight: UInt32 = 0xff4f66
  static let headTop: UInt32 = 0xd6b6cf
  static let headMid: UInt32 = 0xc47aa2
  static let headEye: UInt32 = 0xf56c70
  static let headLow: UInt32 = 0xff8a3e
  static let headChin: UInt32 = 0xffd422
  static let aura: UInt32 = 0xffb3a8
  static let mote: UInt32 = 0xf58aa0
  static let rimMid: UInt32 = 0xffd6d6
  static let neck: UInt32 = 0xff8a32
  static let neckEdge: UInt32 = 0xffe066
  static let shoulderEdge: UInt32 = 0xece6f8
  static let chestWarm: UInt32 = 0xd27d6e
  static let dusk: UInt32 = 0xb89a92
  static let slate: UInt32 = 0xadb5c0
  static let lavender: UInt32 = 0x9e90d0
  static let periwinkle: UInt32 = 0xa3bde2
  static let sage: UInt32 = 0xc6c47a
  static let mist: UInt32 = 0xcde2de
}

private typealias Stop = (at: Double, rgb: UInt32, alpha: CGFloat)

/// The area in drawing units that holds everything drawn, blurs included.
private let canvas = CGRect(x: -120, y: -120, width: 1120, height: 1240)

/// The figure's square in the drawing: x 70 to 810, y 10 to 750.
private let square = CGRect(x: 70, y: 10, width: 740, height: 740)

/// A layer whose own coordinates are the drawing's.
private func align(_ layer: CALayer, to frame: CGRect) {
  layer.anchorPoint = .zero
  layer.bounds = frame
  layer.position = frame.origin
}

private func gradient(_ stops: [Stop], type: CAGradientLayerType = .axial) -> CAGradientLayer {
  let layer = CAGradientLayer()
  layer.type = type
  layer.colors = stops.map { color($0.rgb, $0.alpha) }
  layer.locations = stops.map { NSNumber(value: $0.at) }
  return layer
}

/// An `objectBoundingBox` radial gradient: centre and radius as fractions of the painted box.
private func radial(_ cx: Double, _ cy: Double, _ r: Double, _ stops: [Stop]) -> CAGradientLayer {
  let layer = gradient(stops, type: .radial)
  layer.startPoint = CGPoint(x: cx, y: cy)
  layer.endPoint = CGPoint(x: cx + r, y: cy + r)
  return layer
}

/// A top to bottom `objectBoundingBox` gradient.
private func down(_ stops: [Stop]) -> CAGradientLayer {
  let layer = gradient(stops)
  layer.startPoint = CGPoint(x: 0.5, y: 0)
  layer.endPoint = CGPoint(x: 0.5, y: 1)
  return layer
}

/// Stops of one colour fading out.
private func fade(_ rgb: UInt32, _ alphas: [(Double, CGFloat)]) -> [Stop] {
  alphas.map { ($0.0, rgb, $0.1) }
}

/// Small blurred circles as radial gradients: a blurred disc's peak and reach, with no offscreen pass.
private struct SoftDots {
  let layer = CALayer()
  private let dots: [CAGradientLayer]
  private let rgb: UInt32
  private let sigma: Double

  init(count: Int, rgb: UInt32, sigma: Double) {
    self.rgb = rgb
    self.sigma = sigma
    dots = (0..<count).map { _ in radial(0.5, 0.5, 0.5, []) }
    align(layer, to: canvas)
    // Each dot takes the group's opacity on its own, which spares an offscreen pass.
    layer.allowsGroupOpacity = false
    dots.forEach(layer.addSublayer)
  }

  func draw(_ circles: [Dot]) {
    for (index, dot) in dots.enumerated() {
      dot.isHidden = index >= circles.count
      if dot.isHidden { continue }
      let c = circles[index]
      let reach = c.r + 2 * sigma
      let peak = 1 - exp(-c.r * c.r / (2 * sigma * sigma))
      let stops: [(Double, Double)] = [(0, 1), (c.r / reach, 0.45), ((c.r + sigma) / reach, 0.15), (1, 0)]
      dot.colors = stops.map { color(rgb, peak * $0.1) }
      dot.locations = stops.map { NSNumber(value: $0.0) }
      align(dot, to: CGRect(x: c.x - reach, y: c.y - reach, width: reach * 2, height: reach * 2))
    }
  }
}

final class PersonaLayer {
  /// Sized to the view; clips the figure to the view's corners.
  let root = CALayer()

  private let figure = CALayer()
  private var shapes: [CAShapeLayer] = []

  private let aura = radial(
    0.5, 0.5, 0.5,
    fade(Palette.aura, [(0, 0.85), (0.25, 0.6), (0.45, 0.34), (0.65, 0.14), (0.82, 0.04), (1, 0)]))

  private let body = CALayer()
  private let bodyMask = CAShapeLayer()
  private let bodyFills: [CAGradientLayer] = [
    down([
      (0, Palette.neck, 1), (0.33, Palette.neck, 1), (0.47, Palette.chestWarm, 1),
      (0.61, Palette.dusk, 1), (0.73, Palette.slate, 1), (0.88, Palette.mist, 1),
      (1, Palette.mist, 1),
    ]),
    radial(
      0.18, 0.62, 0.44,
      [
        (0, Palette.lavender, 0.95), (0.45, Palette.lavender, 0.65),
        (0.75, Palette.periwinkle, 0.3), (1, Palette.periwinkle, 0),
      ]),
    radial(
      0.82, 0.62, 0.4,
      [(0, Palette.lavender, 0.5), (0.5, Palette.periwinkle, 0.3), (1, Palette.periwinkle, 0)]),
    radial(0.63, 0.62, 0.3, fade(Palette.sage, [(0, 0.95), (0.5, 0.45), (1, 0)])),
    radial(0.22, 0.82, 0.34, fade(Palette.periwinkle, [(0, 0.85), (0.5, 0.4), (1, 0)])),
    radial(
      0.5, 0.4, 0.36,
      [
        (0, Palette.neck, 0.95), (0.45, Palette.neck, 0.6), (0.8, Palette.chestWarm, 0.15),
        (1, Palette.chestWarm, 0),
      ]),
  ]

  /// The light just inside the body's edge. Its mask is strokes stacked to fall off like the blur.
  private let edge = gradient([
    (0, Palette.neckEdge, 0.75), (0.28, Palette.neckEdge, 0.75), (0.42, Palette.shoulderEdge, 1),
    (0.62, Palette.shoulderEdge, 0.7), (0.8, Palette.shoulderEdge, 0.15),
    (1, Palette.shoulderEdge, 0),
  ])
  private let edgeMask = CALayer()
  private var edgeStrokes: [CAShapeLayer] = []
  /// A third as many, for when the figure is small.
  private var fewStrokes: [CAShapeLayer] = []
  /// No wider than a thumb, where the finest detail can't be seen.
  private(set) var isSmall = false

  private let orbitBack = CAShapeLayer()

  private let head = CALayer()
  private let headMask = CAShapeLayer()
  private let headBase = down([
    (0, Palette.headTop, 1), (0.15, Palette.headMid, 1), (0.45, Palette.headEye, 1),
    (0.55, Palette.headEye, 1), (0.75, Palette.headLow, 1), (1, Palette.headChin, 1),
  ])
  private let faceGlow = radial(
    0.5, 0.5, 0.5, fade(Palette.eyeLight, [(0, 0.7), (0.45, 0.42), (0.75, 0.14), (1, 0)]))
  private let faceMask = CAShapeLayer()
  private let headRim = radial(
    0.5, 0.44, 0.58, fade(Palette.rimMid, [(0, 0), (0.6, 0), (0.82, 0.32), (1, 0.8)]))
  private let headJaw = radial(0.5, 1, 0.36, fade(Palette.headChin, [(0, 1), (0.5, 0.5), (1, 0)]))

  // Each bloom fades to nothing at the oval it is drawn on, so it needs no mask.
  private let blooms: [CAGradientLayer] = (0..<2).map { _ in
    radial(0.5, 0.5, 0.5, fade(Palette.eye, [(0, 0.9), (0.5, 0.7), (0.72, 0.26), (1, 0)]))
  }
  private let eyes = CAShapeLayer()
  // Three loading dots in front at most, or the notification's one.
  private let extrasGlow = SoftDots(count: 4, rgb: Palette.eyeLight, sigma: 8)
  private let extras = CAShapeLayer()
  private let motes = SoftDots(count: 6, rgb: Palette.mote, sigma: 2)

  private let melt = gradient([(0, 0, 1), (0.66, 0, 1), (1, 0, 0)])
  private var scale: CGFloat = 0

  init() {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }

    root.masksToBounds = true
    root.cornerCurve = .continuous
    melt.startPoint = CGPoint(x: 0, y: 0.5)
    melt.endPoint = CGPoint(x: 1, y: 0.5)

    // The mask the whole drawing is painted through: the chest eases out to nothing.
    let mask = gradient(
      fade(0xffffff, [(0, 1), (0.25, 0.9), (0.5, 0.62), (0.75, 0.2), (0.9, 0.04), (1, 0)]))
    align(mask, to: canvas)
    mask.startPoint = CGPoint(x: 0.5, y: (700 - canvas.minY) / canvas.height)
    mask.endPoint = CGPoint(x: 0.5, y: (930 - canvas.minY) / canvas.height)
    align(figure, to: canvas)
    figure.mask = mask
    root.addSublayer(figure)

    align(body, to: canvas)
    body.mask = register(bodyMask)
    bodyFills.forEach(body.addSublayer)

    align(edgeMask, to: canvas)
    edgeStrokes = edgeBlur(step: 2)
    fewStrokes = edgeBlur(step: 6)
    fewStrokes.forEach { $0.isHidden = true }
    (edgeStrokes + fewStrokes).forEach(edgeMask.addSublayer)
    edge.mask = edgeMask
    edge.opacity = 0.6

    orbitBack.fillColor = color(Palette.eye)
    orbitBack.opacity = 0.55

    align(head, to: canvas)
    head.mask = register(headMask)
    faceGlow.mask = register(faceMask)
    [headBase, faceGlow, headRim, headJaw].forEach(head.addSublayer)

    eyes.fillColor = color(Palette.eye)

    extras.fillColor = color(Palette.eye)
    motes.layer.opacity = 0.85

    [aura, body, edge, register(orbitBack), head, blooms[0], blooms[1], register(eyes), extrasGlow.layer,
     register(extras), motes.layer].forEach(figure.addSublayer)
  }

  private func register(_ shape: CAShapeLayer) -> CAShapeLayer {
    shapes.append(shape)
    return shape
  }

  /// The edge is a 22 wide stroke under a Gaussian blur of 9. Strokes of growing width, stacked so
  /// their alphas add up to the blurred profile, stand in for it.
  private func edgeBlur(step: Double) -> [CAShapeLayer] {
    let phi = { (x: Double) in (1 + erf(x / 2.0.squareRoot())) / 2 }
    var clear = 1.0
    return stride(from: 31.0, through: 3, by: -step).map { width in
      let d = width - step / 2
      let wanted = phi((d + 11) / 9) - phi((d - 11) / 9)
      let alpha = max(0, 1 - (1 - wanted) / clear)
      clear *= 1 - alpha
      let shape = register(CAShapeLayer())
      shape.fillColor = nil
      shape.strokeColor = color(0, alpha)
      shape.lineWidth = width * 2
      shape.lineJoin = .round
      shape.lineCap = .round
      return shape
    }
  }

  func draw(_ scene: PersonaScene) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }

    let glow = { (opacity: Double) in Float(min(1, opacity * scene.glow / 0.75)) }

    align(aura, to: scene.aura.boundingBoxOfPath)
    aura.opacity = glow(0.75)

    let bodyBox = scene.body.boundingBoxOfPath
    bodyMask.path = scene.body
    bodyFills.forEach { align($0, to: bodyBox) }

    // The gradient is measured on the path's box, but the layer must also cover the soft edge.
    let box = scene.edge.boundingBoxOfPath
    let spread: CGFloat = 30
    let painted = box.insetBy(dx: -spread, dy: -spread)
    align(edge, to: painted)
    edge.startPoint = CGPoint(x: 0.5, y: spread / painted.height)
    edge.endPoint = CGPoint(x: 0.5, y: 1 - spread / painted.height)
    (isSmall ? fewStrokes : edgeStrokes).forEach { $0.path = scene.edge }

    orbitBack.path = scene.orbitBack

    let headBox = scene.head.boundingBoxOfPath
    headMask.path = scene.head
    align(headBase, to: headBox)
    align(headRim, to: headBox)
    align(headJaw, to: headBox)
    align(faceGlow, to: scene.face.boundingBoxOfPath)
    faceMask.path = scene.face
    faceGlow.opacity = glow(0.75)

    for (bloom, path) in zip(blooms, [scene.bloomL, scene.bloomR]) {
      align(bloom, to: path.boundingBoxOfPath)
      bloom.opacity = glow(0.75)
    }
    eyes.path = scene.eyes

    extras.path = scene.extras
    extrasGlow.draw(scene.extraDots)
    extrasGlow.layer.opacity = glow(0.7)
    motes.draw(scene.moteDots)
  }

  /// Places the figure's square `size` points wide, centred across `bounds`, `drop` below its top,
  /// and cuts the bounds' bottom corners. Cheap enough to call on every frame of a transition. Returns whether
  /// it needs drawing again, now that it is small or no longer is.
  @discardableResult
  func pose(
    in bounds: CGRect, size: CGFloat, drop: CGFloat, cornerRadius: CGFloat, melts: Bool,
    screenScale: CGFloat
  ) -> Bool {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }

    root.frame = bounds
    root.cornerRadius = cornerRadius
    root.maskedCorners =
      melts ? [.layerMinXMaxYCorner] : [.layerMinXMaxYCorner, .layerMaxXMaxYCorner]
    if melts {
      melt.frame = root.bounds
      root.mask = melt
    } else {
      root.mask = nil
    }

    let k = size / square.width
    figure.position = CGPoint(
      x: (bounds.width - size) / 2 + (canvas.minX - square.minX) * k,
      y: drop + (canvas.minY - square.minY) * k)
    figure.transform = CATransform3DMakeScale(k, k, 1)

    // Shapes rasterise in their own units, so their scale has to follow the figure's.
    let next = max(0.1, k * screenScale)
    if next != scale {
      scale = next
      shapes.forEach { $0.contentsScale = next }
    }

    let wasSmall = isSmall
    isSmall = size < 150
    if isSmall != wasSmall {
      edgeStrokes.forEach { $0.isHidden = isSmall }
      fewStrokes.forEach { $0.isHidden = !isSmall }
    }
    return isSmall != wasSmall
  }
}
