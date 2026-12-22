import CoreGraphics
import Foundation

/// Reads the `d` of an SVG path. The text may have been written by a model, so anything it can't
/// read ends the path there, and nothing in it can cost more than a bounded amount of work.
struct PathReader {
  private let text: [UInt8]
  private var at = 0
  private let path = CGMutablePath()
  private var here = CGPoint.zero, start = CGPoint.zero
  private var lastCubic: CGPoint?, lastQuad: CGPoint?

  static func read(_ d: String) -> CGPath {
    var reader = PathReader(d)
    reader.run()
    return reader.path
  }

  private init(_ d: String) { text = Array(d.utf8.prefix(20_000)) }

  private mutating func run() {
    var command: UInt8 = 0
    while true {
      skip()
      guard at < text.count else { return }
      if isLetter(text[at]) {
        command = text[at]
        at += 1
      } else if command == 0 || command == 90 || command == 122 {
        return
      } else if command == 77 {
        command = 76 // more points after an M are lines
      } else if command == 109 {
        command = 108
      }
      guard step(command) else { return }
    }
  }

  private mutating func step(_ command: UInt8) -> Bool {
    let isRelative = command >= 97
    let base = isRelative ? here : .zero
    let upper = isRelative ? command - 32 : command
    if upper != 77, path.isEmpty { return false }
    var cubic: CGPoint?, quad: CGPoint?
    defer { lastCubic = cubic; lastQuad = quad }
    switch upper {
    case 77: // M
      guard let p = point(base) else { return false }
      path.move(to: p); here = p; start = p
    case 76: // L
      guard let p = point(base) else { return false }
      path.addLine(to: p); here = p
    case 72: // H
      guard let x = number() else { return false }
      here.x = base.x + x; path.addLine(to: here)
    case 86: // V
      guard let y = number() else { return false }
      here.y = base.y + y; path.addLine(to: here)
    case 67: // C
      guard let a = point(base), let b = point(base), let p = point(base) else { return false }
      path.addCurve(to: p, control1: a, control2: b); here = p; cubic = b
    case 83: // S
      guard let b = point(base), let p = point(base) else { return false }
      path.addCurve(to: p, control1: mirror(lastCubic), control2: b); here = p; cubic = b
    case 81: // Q
      guard let a = point(base), let p = point(base) else { return false }
      path.addQuadCurve(to: p, control: a); here = p; quad = a
    case 84: // T
      let a = mirror(lastQuad)
      guard let p = point(base) else { return false }
      path.addQuadCurve(to: p, control: a); here = p; quad = a
    case 65: // A
      guard let rx = number(), let ry = number(), let turn = number(), let large = flag(), let sweep = flag(),
            let p = point(base) else { return false }
      arc(to: p, rx: abs(rx), ry: abs(ry), turn: turn * .pi / 180, isLarge: large, isSweep: sweep); here = p
    case 90: // Z
      path.closeSubpath(); here = start
    default: return false
    }
    return true
  }

  private func mirror(_ p: CGPoint?) -> CGPoint {
    p.map { CGPoint(x: 2 * here.x - $0.x, y: 2 * here.y - $0.y) } ?? here
  }

  private mutating func arc(to end: CGPoint, rx: CGFloat, ry: CGFloat, turn: CGFloat, isLarge: Bool, isSweep: Bool) {
    guard rx > 0.0001, ry > 0.0001, here != end else { return path.addLine(to: end) }
    let c = cos(turn), s = sin(turn)
    let dx = (here.x - end.x) / 2, dy = (here.y - end.y) / 2
    let x = c * dx + s * dy, y = -s * dx + c * dy
    let grow = max(1, (x * x / (rx * rx) + y * y / (ry * ry)).squareRoot())
    let a = rx * grow, b = ry * grow
    let under = a * a * y * y + b * b * x * x
    let k = (isLarge == isSweep ? -1 : 1) * max(0, (a * a * b * b - under) / under).squareRoot()
    let cx = k * a * y / b, cy = -k * b * x / a
    let from = atan2((y - cy) / b, (x - cx) / a)
    var sweep = atan2((-y - cy) / b, (-x - cx) / a) - from
    if isSweep, sweep < 0 { sweep += 2 * .pi } else if !isSweep, sweep > 0 { sweep -= 2 * .pi }
    let middle = CGPoint(x: c * cx - s * cy + (here.x + end.x) / 2, y: s * cx + c * cy + (here.y + end.y) / 2)
    let frame = CGAffineTransform(a: a * c, b: a * s, c: -b * s, d: b * c, tx: middle.x, ty: middle.y)
    path.addRelativeArc(center: .zero, radius: 1, startAngle: from, delta: sweep, transform: frame)
  }

  private func isLetter(_ c: UInt8) -> Bool { (65...90).contains(c) || (97...122).contains(c) }

  private mutating func skip() {
    while at < text.count, text[at] == 44 || text[at] <= 32 { at += 1 }
  }

  private mutating func flag() -> Bool? {
    skip()
    guard at < text.count, text[at] == 48 || text[at] == 49 else { return nil }
    at += 1
    return text[at - 1] == 49
  }

  private mutating func point(_ base: CGPoint) -> CGPoint? {
    guard let x = number(), let y = number() else { return nil }
    return CGPoint(x: base.x + x, y: base.y + y)
  }

  private mutating func number() -> CGFloat? {
    skip()
    let from = at
    var hasDot = false, hasDigit = false
    if at < text.count, text[at] == 43 || text[at] == 45 { at += 1 }
    while at < text.count {
      let c = text[at]
      if (48...57).contains(c) { hasDigit = true } else if c == 46, !hasDot { hasDot = true } else { break }
      at += 1
    }
    guard hasDigit else { return nil }
    if at < text.count, text[at] == 101 || text[at] == 69 {
      let mark = at
      at += 1
      if at < text.count, text[at] == 43 || text[at] == 45 { at += 1 }
      let digits = at
      while at < text.count, (48...57).contains(text[at]) { at += 1 }
      if at == digits { at = mark }
    }
    guard let value = Double(String(decoding: text[from..<at], as: UTF8.self)), abs(value) < 100_000 else { return nil }
    return CGFloat(value)
  }
}
