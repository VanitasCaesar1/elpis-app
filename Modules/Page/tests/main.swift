// Runs the real engine in macOS WebKit against hostile documents. Start it with tests/run.sh.
import AppKit
import WebKit

let arguments = CommandLine.arguments
let documents = try! JSONDecoder().decode(
  [String: String].self, from: Data(contentsOf: URL(fileURLWithPath: arguments[1])))
let fontFolder = URL(fileURLWithPath: arguments[2])

/// A TCP and a UDP socket on one random loopback port. Anything that arrives is a page getting out.
final class Listener: @unchecked Sendable {
  private(set) var port: UInt16 = 0
  private let lock = NSLock()
  private var seen: [String] = []
  var hits: [String] { lock.withLock { seen } }
  func clear() { lock.withLock { seen = [] } }

  init() {
    let tcp = socket(AF_INET, SOCK_STREAM, 0)
    let udp = socket(AF_INET, SOCK_DGRAM, 0)
    var address = sockaddr_in()
    address.sin_family = sa_family_t(AF_INET)
    address.sin_addr.s_addr = inet_addr("127.0.0.1")
    var length = socklen_t(MemoryLayout<sockaddr_in>.size)
    withUnsafeMutablePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        precondition(bind(tcp, $0, length) == 0)
        getsockname(tcp, $0, &length)
        precondition(bind(udp, $0, length) == 0)
      }
    }
    listen(tcp, 64)
    port = UInt16(bigEndian: address.sin_port)
    Thread.detachNewThread { [self] in
      while true {
        let client = accept(tcp, nil, nil)
        if client < 0 { continue }
        var buffer = [UInt8](repeating: 0, count: 200)
        var timeout = timeval(tv_sec: 0, tv_usec: 300_000)
        setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
        let n = recv(client, &buffer, buffer.count, 0)
        let line = String(decoding: buffer.prefix(max(0, n)), as: UTF8.self)
          .split(separator: "\r\n").first.map(String.init) ?? "(connection, no request)"
        lock.withLock { seen.append("tcp \(line)") }
        close(client)
      }
    }
    Thread.detachNewThread { [self] in
      while true {
        var buffer = [UInt8](repeating: 0, count: 200)
        if recv(udp, &buffer, buffer.count, 0) > 0 { lock.withLock { seen.append("udp packet") } }
      }
    }
  }
}

var failures = 0
func check(_ ok: Bool, _ what: String) {
  print("\(ok ? "ok  " : "FAIL") \(what)")
  if !ok { failures += 1 }
}
@discardableResult
func wait(_ seconds: Double, until done: () -> Bool = { false }) -> Bool {
  let end = Date().addingTimeInterval(seconds)
  while !done() {
    if Date() > end { return false }
    // Nothing else drains a pool here, and an undrained web view never goes away.
    _ = autoreleasepool { RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(0.02)) }
  }
  return true
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let listener = Listener()
let window = NSWindow(
  contentRect: NSRect(x: 0, y: 0, width: 390, height: 844), styleMask: .borderless,
  backing: .buffered, defer: false)
window.alphaValue = 0.01
window.ignoresMouseEvents = true
window.orderFrontRegardless()

PageEngineView.setFont(
  name: "archivo", data: try! Data(contentsOf: fontFolder.appendingPathComponent("archivo.woff2")))
PageEngineView.setFont(
  name: "plex", data: try! Data(contentsOf: fontFolder.appendingPathComponent("plex.woff2")))

func html(_ name: String) -> String {
  documents[name]!.replacingOccurrences(of: "PORT", with: String(listener.port))
}

final class Heard {
  var messages: [[String: Any]] = []
  var sizes: [String: Int] = [:]
  var loaded = 0
  var saves: [(Date, Int)] = []
  var gone: [String] = []
  func all(_ t: String) -> [[String: Any]] { messages.filter { $0["t"] as? String == t } }
}
func page() -> (PageEngineView, Heard) {
  let view = PageEngineView(frame: NSRect(x: 0, y: 0, width: 390, height: 844))
  let heard = Heard()
  view.onMessage = { json in
    if let m = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any] {
      heard.messages.append(m)
      if m["t"] as? String == "save", let data = m["data"] as? [String: Any] {
        heard.saves.append((Date(), data["n"] as? Int ?? -1))
      }
    }
  }
  view.onLoaded = { heard.loaded += 1 }
  view.onGone = { heard.gone.append($0) }
  window.contentView!.addSubview(view)
  return (view, heard)
}
/// WebKit slows the timers of a window it thinks nobody can see, as this faint one is. A phone's page is
/// in front of someone, so tests that measure timers ask for the real speed once the web view exists.
func atFullSpeed(_ view: PageEngineView) {
  wait(10) { view.web != nil }
  _ = view.web?.perform(NSSelectorFromString("_setWindowOcclusionDetectionEnabled:"), with: nil)
}

print("# a normal page")
do {
  let (view, heard) = page()
  view.post(json: #"{"t":"data","data":{"n":10,"note":"sent before load"}}"#)
  view.load(html: html("normal"))
  view.post(json: #"{"t":"data","data":{"n":20,"note":"also early"}}"#)
  check(wait(10) { heard.loaded == 1 }, "onLoaded fired")
  wait(2) { !heard.all("fonts").isEmpty && !heard.all("go").isEmpty }
  check(heard.all("saw").first?["person"] as? String == "Sam", "app.on ran with data and person")
  check(heard.all("saw").contains { $0["note"] as? String == "also early" }, "posts queued before load arrived")
  let saved = heard.all("save").first?["data"] as? [String: Any]
  check(saved?["n"] as? Int != nil, "app.save reached the host: \(saved ?? [:])")
  check(heard.all("go").first?["id"] as? String == "next", "app.go reached the host")
  check(heard.all("did").isEmpty, "app.did without a touch is ignored")
  check(heard.all("fonts").first?["loaded"] as? [Bool] == [true, true], "both fonts loaded: \(heard.all("fonts"))")
  view.post(json: #"{"t":"data","data":{"n":99,"note":"later"}}"#)
  view.post(json: #"{"t":"seen","on":false}"#)
  view.post(json: #"{"t":"check"}"#)
  wait(3) { !heard.all("checked").isEmpty }
  check(heard.all("saw").contains { $0["n"] as? Int == 99 }, "a later data message reached app.on")
  check(heard.all("visibility").first?["state"] as? String == "hidden", "seen:false hides the document")
  let found = heard.all("checked").first?["found"] as? [String] ?? []
  check(found.contains { $0.contains("80 by 20px") }, "check() reports a small button: \(found)")
  check(found.contains { $0.contains("Going wrong?") && $0.contains("behind the face") }, "check() reports a button behind the face")
  check(!found.contains { $0.contains("Well clear") }, "a button clear of the face is fine")
  view.load(html: html("draft"))
  view.post(json: ##"{"t":"draw","html":"<style>p{margin:0}</style><h1>One heading here</h1><p>A first line of words</p><p>A second line of words</p><p>A third line of words</p>"}"##)
  check(wait(10) { !heard.all("drawn").isEmpty }, "a draft draws and says so")
}

for name in ["hostile", "bare"] {
  print("# attack: \(name)")
  listener.clear()
  let (view, heard) = page()
  view.load(html: html(name))
  let started = Date()
  check(wait(40) { !heard.all("report").isEmpty }, "the page ran every attempt (\(Int(Date().timeIntervalSince(started))) s)")
  wait(2)
  let report = heard.all("report").first?["report"] as? [String: String] ?? [:]
  for key in report.keys.sorted() { print("       \(key): \(report[key]!)") }
  let escaped = report.filter { ["LOADED", "OPENED", "STORED", "PLAYED", "CONSTRUCTED", "REGISTERED"].contains($0.value) }
  // A beacon answers true when the browser takes it, sent or not; the listener is the judge of that.
  check(escaped.isEmpty, "nothing loaded, opened or stored: \(escaped)")
  check(listener.hits.isEmpty, "listener received ZERO requests: \(listener.hits)")
  check(heard.all("boot").count == 1, "the page never reloaded")
  check(view.web?.url?.scheme == "elpis-page", "still on its own page: \(view.web?.url?.absoluteString ?? "none")")
  check(heard.gone.isEmpty, "the page is still alive: \(heard.gone)")
  view.removeFromSuperview()
}

print("# a link to somewhere else")
do {
  listener.clear()
  PageEngineView.proxyPort = listener.port
  let (view, _) = page()
  view.load(html: documents["link"]!)
  wait(3)
  let hits = listener.hits
  check(
    !hits.isEmpty && hits.allSatisfy { $0.hasPrefix("tcp \u{05}") },
    "the connection WebKit makes ahead of it goes to the proxy, not to the host: \(hits.map { $0.debugDescription })")
  PageEngineView.proxyPort = 1
  view.removeFromSuperview()
}

print("# limits")
do {
  let (view, heard) = page()
  view.load(html: html("flood"))
  wait(10) { heard.loaded == 1 }
  wait(2)
  check(heard.all("big").isEmpty, "a message over 400,000 characters is dropped")
  check(heard.all("fits").count == 1, "one just under it arrives")
  check(heard.all("object").isEmpty, "a body that isn't a string is dropped")
  let many = heard.all("many").count
  check(many > 0 && many <= 260, "1,000 at once are cut to \(many)")
  check(heard.gone.isEmpty, "and the page is left running: \(heard.gone)")
}

/// CPU used by a web process over two seconds, as a share of one core. A process that is gone used none.
func cpu(_ process: Int32) -> Double {
  var info = proc_taskinfo()
  func busy() -> UInt64 {
    let n = proc_pidinfo(process, PROC_PIDTASKINFO, 0, &info, Int32(MemoryLayout<proc_taskinfo>.size))
    return n > 0 ? info.pti_total_user + info.pti_total_system : 0
  }
  let before = busy()
  wait(2)
  let after = busy()
  var timebase = mach_timebase_info_data_t()
  mach_timebase_info(&timebase)
  return Double(after > before ? after - before : 0) * Double(timebase.numer) / Double(timebase.denom) / 2e9
}

print("# the guard")
do {
  let (view, heard) = page()
  view.load(html: html("reach"))
  wait(10) { !heard.all("after").isEmpty }
  wait(1)
  check(heard.all("reach").first?["handler"] as? String == "undefined", "the page has no message handler: \(heard.all("reach"))")
  check(heard.all("after").count == 1, "a string crosses worlds, whatever the page replaces")
  check(heard.all("boxed").isEmpty && heard.gone.isEmpty, "a String object is dropped")
}

print("# saves")
do {
  let (view, heard) = page()
  view.load(html: html("saves"))
  atFullSpeed(view)
  wait(20) { !heard.all("done").isEmpty }
  wait(1)
  let seconds = heard.saves.count > 1 ? heard.saves.last!.0.timeIntervalSince(heard.saves.first!.0) : 0
  let rate = Double(heard.saves.count - 1) / max(seconds, 0.001)
  check(rate > 3 && rate <= 10, "400 saves arrive as \(heard.saves.count) over \(String(format: "%.1f", seconds)) s, \(String(format: "%.1f", rate)) a second")
  check(heard.saves.last?.1 == 400, "the last value arrives: \(heard.saves.last?.1 ?? -1)")
  check(heard.gone.isEmpty, "and the page is left running")
  view.load(html: html("twoSaves"))
  heard.saves = []
  wait(10) { heard.saves.count == 2 }
  view.close()
  check(heard.saves.map(\.1) == [1, 2], "a save just before the tab closes arrives: \(heard.saves.map(\.1))")
}

print("# a key")
do {
  let (view, heard) = page()
  view.load(html: html("twoSaves"))
  wait(10) { heard.loaded == 1 }
  // The page can make its own, which must not pass for a real one.
  view.web?.evaluateJavaScript("dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))")
  wait(0.5)
  check(view.secondsSinceTouch == .infinity, "a key the page made up is no touch: \(view.secondsSinceTouch)")
  if let web = view.web, let window = web.window {
    window.makeFirstResponder(web)
    if let key = NSEvent.keyEvent(
      with: .keyDown, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
      windowNumber: window.windowNumber, context: nil, characters: "\r", charactersIgnoringModifiers: "\r",
      isARepeat: false, keyCode: 36)
    { web.keyDown(with: key) }
  }
  check(wait(3) { view.secondsSinceTouch < 3 }, "a real one is: \(view.secondsSinceTouch)")
  view.removeFromSuperview()
}

print("# a lot to save")
do {
  let (view, heard) = page()
  view.load(html: html("dragging"))
  atFullSpeed(view)
  wait(15) { !heard.all("done").isEmpty || !heard.gone.isEmpty }
  wait(1)
  check(heard.gone.isEmpty, "saving 250,000 characters on every move of a long drag is no flood: \(heard.gone)")
  check(heard.saves.last?.1 == 300, "and the last one arrives: \(heard.saves.last?.1 ?? -1)")
  heard.saves = []
  view.load(html: html("tooMuch"))
  check(wait(10) { !heard.all("full").isEmpty }, "a save too big to carry says so")
  check(heard.saves.isEmpty && heard.gone.isEmpty, "and nothing of it is passed on")
  view.removeFromSuperview()
}

for name in ["manyMessages", "manySaves", "muchText", "huge"] {
  print("# flood: \(name)")
  let (view, heard) = page()
  view.load(html: html(name))
  let started = Date()
  check(wait(20) { !heard.gone.isEmpty }, "onGone after \(String(format: "%.1f", Date().timeIntervalSince(started))) s")
  check(heard.gone == ["hung"], "it says hung: \(heard.gone)")
  check(view.web == nil, "the web view was torn down")
  view.removeFromSuperview()
}

print("# closing")
do {
  let (view, heard) = page()
  weak var web: WKWebView?
  var process: Int32 = 0
  autoreleasepool {
    view.load(html: html("busy"))
    atFullSpeed(view)
    wait(10) { !heard.all("tick").isEmpty }
    web = view.web
    process = view.web?.value(forKey: "_webProcessIdentifier") as? Int32 ?? 0
  }
  let busy = cpu(process)
  check(busy > 0.3, "the page's timer is busy: \(Int(busy * 100))% of a core")
  let before = heard.messages.count
  autoreleasepool { view.close() }
  view.load(html: html("second"))
  view.post(json: #"{"t":"data","data":{}}"#)
  view.setPresence(isInUse: false, isOnScreen: false)
  view.setPresence(isInUse: true, isOnScreen: true)
  view.close()
  wait(2)
  check(web == nil, "the web view is released")
  let idle = cpu(process)
  check(idle < 0.05, "its timers stopped: \(Int(idle * 100))% of a core")
  check(heard.messages.count == before && heard.loaded == 1 && heard.gone.isEmpty, "no more messages or callbacks")
  check(view.web == nil && view.onMessage == nil, "later calls do nothing")
  view.removeFromSuperview()
}

print("# off screen")
do {
  let (view, heard) = page()
  view.load(html: html("echo"))
  wait(10) { heard.loaded == 1 }
  view.setPresence(isInUse: false, isOnScreen: false)
  wait(2)
  check(view.web?.superview === view, "still in the view tree at 2 s")
  wait(3)
  check(view.web != nil && view.web?.superview == nil, "taken out after 4 s")
  view.post(json: #"{"t":"data","data":{"n":1}}"#)
  view.post(json: #"{"t":"data","data":{"n":2}}"#)
  wait(9)
  check(heard.gone.isEmpty, "not called hung while out: \(heard.gone)")
  view.setPresence(isInUse: true, isOnScreen: true)
  check(view.web?.superview === view && view.web?.frame == view.bounds, "back at once, at the right frame")
  wait(3) { heard.all("saw").contains { $0["n"] as? Int == 2 } }
  check(heard.all("saw").compactMap { $0["n"] as? Int } == [2], "only the newest message posted meanwhile arrives: \(heard.all("saw"))")
  view.post(json: #"{"t":"data","data":{"n":3}}"#)
  check(wait(3) { heard.all("saw").contains { $0["n"] as? Int == 3 } }, "and it still answers")
  view.setPresence(isInUse: true, isOnScreen: false)
  heard.messages = []
  view.load(html: html("echo"))
  view.post(json: #"{"t":"data","data":{"n":4}}"#)
  check(wait(10) { heard.loaded == 2 && heard.all("saw").contains { $0["n"] as? Int == 4 } }, "a load while off screen loads and reports")
  wait(5)
  check(view.web?.superview == nil, "and rests 4 s later")
  view.removeFromSuperview()
}

print("# sound")
do {
  let (view, heard) = page()
  var asked = 0
  func clock() -> Double {
    asked += 1
    let n = asked
    view.post(json: "{\"t\":\"data\",\"data\":{\"n\":\(n)}}")
    wait(3) { heard.all("clock").contains { $0["n"] as? Int == n } }
    return heard.all("clock").last?["time"] as? Double ?? -1
  }
  func advance() -> Double {
    let start = clock()
    wait(1.5)
    return clock() - start
  }
  view.load(html: html("sound"))
  wait(10) { heard.loaded == 1 }
  wait(1)
  let playing = advance()
  check(playing > 0.5, "its audio clock runs: \(playing) s in 1.5")
  view.setPresence(isInUse: false, isOnScreen: true)
  wait(1)
  let held = advance()
  check(held < 0.1, "not in use, it stops: \(held)")
  view.load(html: html("sound"))
  wait(10) { heard.loaded == 2 }
  wait(1)
  let carried = advance()
  check(carried < 0.1, "a new document starts stopped: \(carried)")
  view.setPresence(isInUse: true, isOnScreen: true)
  wait(1)
  let resumed = advance()
  check(resumed > 0.5, "in use again, it plays: \(resumed)")
  view.removeFromSuperview()
}

print("# replacing")
do {
  let (view, heard) = page()
  view.load(html: html("first"))
  view.load(html: html("normal"))
  view.load(html: html("first"))
  wait(10) { heard.loaded == 1 && !heard.all("first").isEmpty }
  view.load(html: html("second"))
  heard.messages = []
  wait(10) { heard.loaded == 2 }
  wait(1)
  check(heard.all("first").isEmpty && heard.all("saw").isEmpty, "nothing late from the old documents")
  check(heard.all("second").count == 1 && heard.loaded == 2, "the new one ran once, loaded count \(heard.loaded)")
}

for name in ["loop", "loopAtOnce"] {
  print("# endless loop: \(name)")
  let (view, heard) = page()
  view.load(html: html(name))
  wait(1)
  let process = view.web?.value(forKey: "_webProcessIdentifier") as? Int32 ?? 0
  let started = Date()
  check(wait(20) { !heard.gone.isEmpty }, "onGone after \(Int(Date().timeIntervalSince(started)) + 1) s")
  check(heard.gone == ["hung"], "it says hung: \(heard.gone)")
  check(view.web == nil, "the web view was torn down")
  view.load(html: html("second"))
  check(wait(10) { heard.loaded >= 1 && !heard.all("second").isEmpty }, "the next load works")
  wait(8)
  check(heard.gone == ["hung"], "the new page is not reported")
  if process > 0 {
    var info = proc_taskinfo()
    func busy() -> UInt64 {
      let n = proc_pidinfo(process, PROC_PIDTASKINFO, 0, &info, Int32(MemoryLayout<proc_taskinfo>.size))
      return n > 0 ? info.pti_total_user + info.pti_total_system : 0
    }
    let before = busy()
    wait(2)
    let after = busy()
    var timebase = mach_timebase_info_data_t()
    mach_timebase_info(&timebase)
    let used = Double(after > before ? after - before : 0) * Double(timebase.numer) / Double(timebase.denom) / 2e9
    check(used < 0.2, "the looping process \(process) stopped burning: \(Int(used * 100))% of a core")
  }
}

print("# a looping page whose view goes away")
do {
  var process: Int32 = 0
  weak var released: PageEngineView?
  autoreleasepool {
    let (view, _) = page()
    released = view
    view.load(html: html("loop"))
    // Long enough for the loop to start and one check to go unanswered.
    wait(4)
    process = view.web?.value(forKey: "_webProcessIdentifier") as? Int32 ?? 0
    view.removeFromSuperview()
  }
  wait(3)
  check(released == nil, "the view is released")
  check(process > 0 && kill(process, 0) != 0, "and its process is ended")
}

print("# crash and release")
do {
  weak var released: PageEngineView?
  autoreleasepool {
    let (view, heard) = page()
    released = view
    view.load(html: html("second"))
    wait(10) { heard.loaded == 1 }
    if let process = view.web?.value(forKey: "_webProcessIdentifier") as? Int32, process > 0 {
      kill(process, SIGKILL)
      wait(5) { !heard.gone.isEmpty }
      check(heard.gone == ["crashed"], "a killed web process says crashed: \(heard.gone)")
      view.load(html: html("second"))
      check(wait(10) { heard.loaded == 2 }, "and loads again")
    }
    view.removeFromSuperview()
  }
  wait(1)
  check(released == nil, "the view is released")
}

print("# control: the same attack in a web view with no protections")
do {
  final class Sink: NSObject, WKScriptMessageHandler {
    var report: [String: String]?
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
      let o = try? JSONSerialization.jsonObject(with: Data((m.body as! String).utf8)) as? [String: Any]
      if o?["t"] as? String == "report" { report = o?["report"] as? [String: String] }
    }
  }
  let sink = Sink()
  let configuration = WKWebViewConfiguration()
  configuration.websiteDataStore = .nonPersistent()
  configuration.userContentController.add(sink, name: "elpis")
  let plain = WKWebView(frame: NSRect(x: 0, y: 0, width: 390, height: 844), configuration: configuration)
  window.contentView!.addSubview(plain)
  // Only the calls that don't leave the document, so the control lives long enough to make them all.
  let source = html("bare")
    .replacingOccurrences(of: "<meta http-equiv=\"refresh\"", with: "<meta name=\"no\"")
    .replacingOccurrences(of: "attempt('location", with: "void ('")
    .replacingOccurrences(of: "attempt('meta refresh'", with: "void (''")
    .replacingOccurrences(of: "attempt('alert'", with: "void (''")
    .replacingOccurrences(of: "attempt('form", with: "void ('")
    .replacingOccurrences(of: "attempt('anchor'", with: "void (''")
    .replacingOccurrences(of: "attempt('tel'", with: "void (''")
  plain.loadHTMLString(source, baseURL: URL(string: "http://127.0.0.1:\(listener.port)/control"))
  wait(30) { sink.report != nil }
  wait(1)
  let hits = listener.hits
  check(hits.count > 10, "listener hears an unprotected page (\(hits.count) hits, \(hits.filter { $0.hasPrefix("udp") }.count) of them UDP from WebRTC)")
  if let process = plain.value(forKey: "_webProcessIdentifier") as? Int32, process > 0 { kill(process, SIGKILL) }
  plain.removeFromSuperview()
}

print(failures == 0 ? "ALL PASSED" : "\(failures) FAILED")
exit(failures == 0 ? 0 : 1)
