// Compares the Swift scene with golden.ts's output, checks the motion, and times a frame.
// Usage: check <golden.json>

import CoreGraphics
import Foundation

private var failures = 0
private func expect(_ ok: Bool, _ message: @autoclosure () -> String) {
  if ok { return }
  failures += 1
  if failures <= 20 { print("FAIL \(message())") }
}

private func number(_ value: Any?) -> Double { (value as? NSNumber)?.doubleValue ?? 0 }

private func eye(_ json: Any?) -> EyePose {
  let j = json as! [String: Any]
  return EyePose(
    open: number(j["open"]), size: number(j["size"]), smile: number(j["smile"]),
    inner: number(j["inner"]), outer: number(j["outer"]), flat: number(j["flat"]))
}

private func sceneInput(_ j: [String: Any]) -> SceneInput {
  let f = j["face"] as! [String: Any]
  let face = FacePose(
    left: eye(f["left"]), right: eye(f["right"]), glow: number(f["glow"]), tilt: number(f["tilt"]),
    nod: number(f["nod"]), lookX: number(f["lookX"]), lookY: number(f["lookY"]),
    pulse: number(f["pulse"]), rate: number(f["rate"]), orbit: number(f["orbit"]),
    ping: number(f["ping"]), shut: number(f["shut"]), shake: number(f["shake"]))
  return SceneInput(
    ex: number(j["ex"]), ey: number(j["ey"]), hx: number(j["hx"]), hy: number(j["hy"]),
    bx: number(j["bx"]), by: number(j["by"]), blinkL: number(j["blinkL"]),
    blinkR: number(j["blinkR"]), face: face, phase: number(j["phase"]),
    breath: number(j["breath"]), drift: number(j["drift"]))
}

private func segments(_ path: CGPath) -> [(String, [Double])] {
  var out: [(String, [Double])] = []
  path.applyWithBlock { element in
    let e = element.pointee
    func take(_ kind: String, _ count: Int) {
      out.append((kind, (0..<count).flatMap { [Double(e.points[$0].x), Double(e.points[$0].y)] }))
    }
    switch e.type {
    case .moveToPoint: take("M", 1)
    case .addLineToPoint: take("L", 1)
    case .addQuadCurveToPoint: take("Q", 2)
    case .addCurveToPoint: take("C", 3)
    case .closeSubpath: take("Z", 0)
    @unknown default: take("?", 0)
    }
  }
  return out
}

private func compare(_ file: String) throws {
  let data = try Data(contentsOf: URL(fileURLWithPath: file))
  let cases = try JSONSerialization.jsonObject(with: data) as! [[String: Any]]
  var numbers = 0
  var worst = 0.0
  for c in cases {
    let name = c["name"] as! String
    let scene = computeScene(sceneInput(c["input"] as! [String: Any]), asSource: true)
    expect(abs(scene.glow - number(c["glow"])) < 1e-9, "\(name) glow")
    let paths: [String: CGPath] = [
      "aura": scene.aura, "motes": scene.motes, "body": scene.body, "edge": scene.edge,
      "head": scene.head, "face": scene.face, "bloomL": scene.bloomL, "bloomR": scene.bloomR,
      "eyes": scene.eyes, "orbitBack": scene.orbitBack, "extras": scene.extras,
    ]
    let circles = segments(scene.motes).filter { $0.0 == "M" }.count
    expect(scene.moteDots.count == circles, "\(name) mote dots")
    let golden = c["paths"] as! [String: [[Any]]]
    expect(Set(golden.keys) == Set(paths.keys), "\(name) path names")
    for (key, path) in paths {
      let mine = segments(path)
      let theirs = golden[key] ?? []
      expect(mine.count == theirs.count, "\(name) \(key): \(mine.count) segments, want \(theirs.count)")
      for (index, (a, b)) in zip(mine, theirs).enumerated() {
        let values = b.dropFirst().map { number($0) }
        expect(a.0 == b[0] as! String && a.1.count == values.count, "\(name) \(key) #\(index) kind")
        for (x, y) in zip(a.1, values) {
          numbers += 1
          worst = max(worst, abs(x - y))
          expect(abs(x - y) <= 0.11, "\(name) \(key) #\(index): \(x), want \(y)")
        }
      }
    }
  }
  print("\(cases.count) cases, \(numbers) coordinates, largest difference \(String(format: "%.4f", worst))")
  expect(cases.count >= 60, "only \(cases.count) cases")
}

private func motion() {
  var one = PersonaMotion()
  var many = PersonaMotion()
  one.lookX = 0.8
  many.lookX = 0.8
  for _ in 0..<6 { one.advance(0.05) }
  for _ in 0..<60 { many.advance(0.005) }
  expect(abs(one.input.hx - many.input.hx) < 1e-9, "frame length changes the motion")
  expect(one.input.ex > one.input.bx, "eyes should arrive before the body")

  var stalled = PersonaMotion()
  stalled.lookX = 1
  stalled.advance(30)
  expect(abs(stalled.input.ex) < 1.5, "a stall blew up a spring")

  var settled = PersonaMotion()
  settled.lookX = 0.5
  settled.lean = 0.25
  settled.lookY = -0.4
  expect(settled.feel("happy"), "happy is known")
  expect(!settled.feel("happy"), "the same expression restarts the blend")
  expect(!settled.feel("nonsense"), "unknown names are ignored")
  var shut = 0.0
  for _ in 0..<(4 * 120) {
    settled.advance(1.0 / 120)
    shut = max(shut, settled.input.blinkL)
  }
  let i = settled.input
  expect(abs(i.hx - 0.75) < 0.01 && abs(i.bx - 0.75) < 0.01 && abs(i.hy + 0.4) < 0.01, "not settled")
  expect(abs(i.face.smile - 1) < 0.01, "expression not arrived")
  expect(shut > 0.9, "no blink in four seconds")
  settled.rest()
  expect(settled.input.ex == 0 && settled.input.face.smile == 1 && settled.input.drift == 0, "rest")
  print("motion checked")
}

private extension FacePose {
  var smile: Double { left.smile }
}

private func time() {
  var input = restInput()
  var total = 0
  let names = personaExpressions.keys.sorted()
  let clock = ContinuousClock()
  let inputs: [SceneInput] = (0..<5000).map { n in
    let t = Double(n) / 120
    input.face = personaExpressions[names[(n / 100) % names.count]]!
    input.hx = sin(t)
    input.ex = sin(t * 1.3)
    input.bx = sin(t * 0.7)
    input.hy = cos(t)
    input.phase = t
    input.drift = t
    input.breath = sin(t * 2)
    return input
  }
  let spent = clock.measure {
    for i in inputs { total += computeScene(i).head.isEmpty ? 0 : 1 }
  }
  let ms = Double(spent.components.attoseconds) / 1e15 + Double(spent.components.seconds) * 1000
  print("computeScene: \(String(format: "%.4f", ms / 5000)) ms mean over \(total) calls")
}

@main
private enum Check {
  static func main() throws {
    try compare(CommandLine.arguments[1])
    motion()
    time()
    if failures > 0 {
      print("\(failures) failures")
      exit(1)
    }
    print("all passed")
  }
}
