internal import Foundation
internal import Network
internal import WebKit

#if os(macOS)
  internal import AppKit
  typealias PageBaseView = NSView
#else
  internal import UIKit
  typealias PageBaseView = UIView
#endif

/// One screen written by an AI, in a web view that can reach nothing but this object.
/// Everything inside is treated as hostile.
final class PageEngineView: PageBaseView {
  var onMessage: ((String) -> Void)?
  var onLoaded: (() -> Void)?
  var onGone: ((String) -> Void)?

  static let scheme = "elpis-page"
  /// Where connections are sent to die. The harness points it at its own listener to see what goes there.
  static var proxyPort: UInt16 = 1
  private static let longestMessage = 400_000
  private static let messagesPerSecond = 240
  /// How far apart the page's saves are passed on. Only the newest one waiting is kept.
  private static let saveEveryMilliseconds = 125
  /// Trying to send more than this within one spell ends the page.
  private static let spellMilliseconds = 5_000
  private static let messagesPerSpell = 2_000
  private static let charactersPerSpell = 20_000_000
  /// How long a page stays in the view tree after going off screen, so a quick look away costs nothing.
  private static let restNanoseconds: UInt64 = 4_000_000_000
  private static let beatNanoseconds: UInt64 = 2_000_000_000
  /// Counted in beats rather than seconds, so a stall of the app's own thread is not blamed on the page.
  private static let missedBeatsAllowed = 3
  private static var fonts: [String: Data] = [:]
  /// Host checks run apart from the page, which cannot replace the timers or promises they use.
  private static let hostWorld = WKContentWorld.world(name: "elpis-host")

  private(set) var web: WKWebView?
  private var snapshot: PageBaseView?
  private var expected: URL?
  private var navigation: WKNavigation?
  private var generation = 0
  private var isReady = false
  private var queue: [String] = []
  private var second: TimeInterval = 0
  private var heard = 0
  private var heartbeat: Task<Void, Never>?
  private var probe = 0
  private var waiting = false
  private var missed = 0
  private var isAway = false
  private var isClosed = false
  private var isInUse = true
  private var isOnScreen = true
  /// The web view is kept but out of the view tree, where WebKit may suspend its process.
  private var isResting = false
  private var rest: Task<Void, Never>?
  private var touched = -TimeInterval.infinity

  override init(frame: CGRect) {
    super.init(frame: frame)
    #if os(iOS)
      addGestureRecognizer(TouchClock { [weak self] in
        self?.touched = ProcessInfo.processInfo.systemUptime
      })
      isAway = UIApplication.shared.applicationState != .active
      let center = NotificationCenter.default
      center.addObserver(
        self, selector: #selector(leave), name: UIApplication.willResignActiveNotification,
        object: nil)
      center.addObserver(
        self, selector: #selector(comeBack), name: UIApplication.didBecomeActiveNotification,
        object: nil)
    #endif
  }

  required init?(coder: NSCoder) { nil }

  deinit {
    heartbeat?.cancel()
    rest?.cancel()
    if waiting { web.map(Self.endProcess) }
  }

  /// A page that isn't answering goes on burning a core after its view is gone. Only WebKit's private
  /// call ends its process, so it is asked for by name and skipped if it ever goes away.
  private static func endProcess(of web: WKWebView) {
    let end = NSSelectorFromString("_killWebContentProcessAndResetState")
    if web.responds(to: end) { web.perform(end) }
  }

  static func setFont(name: String, data: Data) {
    fonts["/\(name).woff2"] = data
  }

  private static var kindling: WKWebView?

  /// Starts WebKit before it is needed, with an empty page that is let go once a real one could be up.
  static func warm() {
    guard kindling == nil else { return }
    PageRules.whenReady { _ in }
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = deadStore()
    let web = WKWebView(frame: .zero, configuration: configuration)
    web.loadHTMLString("", baseURL: nil)
    kindling = web
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { kindling = nil }
  }

  func load(html: String) {
    guard !isClosed else { return }
    let replaces = web != nil || expected != nil
    generation += 1
    let mine = generation
    if replaces { queue.removeAll() }
    discard(keepingPicture: true)
    let url = URL(string: "\(Self.scheme)://p\(UUID().uuidString.lowercased())/")!
    expected = url
    PageRules.whenReady { [weak self] rules in
      guard let self, self.generation == mine else { return }
      guard let rules else { return self.fail("crashed") }
      self.start(html: html, url: url, rules: rules)
    }
  }

  func post(json: String) {
    guard !isClosed else { return }
    if isReady, !isResting { return send(json) }
    // Each kind of message says how things are now, so a newer one replaces the one still waiting.
    let kind = json.prefix { $0 != "," }
    queue.removeAll { $0.prefix { $0 != "," } == kind }
    queue.append(json)
  }

  /// For a view that is going for good. Without this its page plays on until JavaScript collects it.
  func close() {
    isClosed = true
    generation += 1
    queue.removeAll()
    onMessage = nil
    onLoaded = nil
    onGone = nil
    web?.setAllMediaPlaybackSuspended(true, completionHandler: nil)
    discard(keepingPicture: false)
  }

  /// `isInUse` is whether its sound may play, `isOnScreen` whether anyone could see it.
  func setPresence(isInUse: Bool, isOnScreen: Bool) {
    if isInUse != self.isInUse {
      self.isInUse = isInUse
      web?.setAllMediaPlaybackSuspended(!isInUse, completionHandler: nil)
    }
    guard isOnScreen != self.isOnScreen else { return }
    self.isOnScreen = isOnScreen
    if isOnScreen { wake() } else { restSoon() }
  }

  /// Infinite until the first touch. VoiceOver and Switch Control press things without one.
  var secondsSinceTouch: Double {
    #if os(iOS)
      if UIAccessibility.isVoiceOverRunning || UIAccessibility.isSwitchControlRunning { return 0 }
    #endif
    return ProcessInfo.processInfo.systemUptime - touched
  }

  private func restSoon() {
    rest?.cancel()
    // A page still loading stays put until it has, and asks again then.
    guard !isOnScreen, isReady, !isResting else { return }
    rest = Task { @MainActor [weak self] in
      try? await Task.sleep(nanoseconds: PageEngineView.restNanoseconds)
      guard !Task.isCancelled, let self, let web = self.web else { return }
      self.isResting = true
      self.dropPicture()
      web.removeFromSuperview()
      self.stopHeartbeat()
    }
  }

  private func wake() {
    rest?.cancel()
    guard isResting, let web else { return }
    isResting = false
    attach(web)
    sendQueued()
    updateHeartbeat()
  }

  private func attach(_ web: WKWebView) {
    #if os(iOS)
      fit(web)
      insertSubview(web, at: 0)
    #else
      web.frame = bounds
      addSubview(web)
    #endif
  }

  /// A new document doesn't keep the suspension, and WebKit ignores being told the same thing twice.
  private func hushIfUnused(_ web: WKWebView) {
    guard !isInUse else { return }
    web.setAllMediaPlaybackSuspended(false, completionHandler: nil)
    web.setAllMediaPlaybackSuspended(true, completionHandler: nil)
  }

  private func sendQueued() {
    let waitingMessages = queue
    queue.removeAll()
    waitingMessages.forEach(send)
  }

  /// Keeps nothing, and sends what WebKit opens on its own, like the connection it makes ahead of a
  /// link the rules then block, to a proxy that isn't there. The system never proxies loopback.
  private static func deadStore() -> WKWebsiteDataStore {
    let store = WKWebsiteDataStore.nonPersistent()
    // NitroUI builds its packages for iOS 16. The app itself asks for 18.4, so this is always there.
    guard #available(iOS 17, macOS 14, *) else { preconditionFailure("Elpis needs iOS 18.4") }
    var proxy = ProxyConfiguration(
      socksv5Proxy: .hostPort(host: "127.0.0.1", port: .init(integerLiteral: proxyPort)))
    proxy.allowFailover = false
    store.proxyConfigurations = [proxy]
    return store
  }

  private func start(html: String, url: URL, rules: WKContentRuleList) {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = Self.deadStore()
    configuration.setURLSchemeHandler(
      PageFiles(page: url, html: Data(html.utf8), fonts: Self.fonts), forURLScheme: Self.scheme)
    configuration.defaultWebpagePreferences.allowsContentJavaScript = true
    configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
    configuration.preferences.isFraudulentWebsiteWarningEnabled = false
    configuration.preferences.isElementFullscreenEnabled = false
    configuration.mediaTypesRequiringUserActionForPlayback = []
    configuration.allowsAirPlayForMediaPlayback = false
    #if os(iOS)
      configuration.allowsInlineMediaPlayback = true
      configuration.allowsPictureInPictureMediaPlayback = false
      configuration.dataDetectorTypes = []
    #endif
    let content = WKUserContentController()
    content.add(rules)
    content.addUserScript(
      WKUserScript(source: Self.lockdown, injectionTime: .atDocumentStart, forMainFrameOnly: false))
    // Only the host's world can reach the app, so what a page sends is measured before it is copied out.
    content.addUserScript(
      WKUserScript(
        source: Self.guardScript, injectionTime: .atDocumentStart, forMainFrameOnly: true,
        in: Self.hostWorld))
    content.add(PageInbox(self), contentWorld: Self.hostWorld, name: "elpis")
    configuration.userContentController = content

    let web = WKWebView(frame: bounds, configuration: configuration)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsLinkPreview = false
    web.allowsBackForwardNavigationGestures = false
    #if DEBUG
      if #available(iOS 16.4, macOS 13.3, *) { web.isInspectable = true }
    #endif
    web.underPageBackgroundColor = .clear
    #if os(iOS)
      web.isOpaque = false
      web.backgroundColor = .clear
      let scroll = web.scrollView
      scroll.backgroundColor = .clear
      scroll.contentInsetAdjustmentBehavior = .never
      scroll.showsVerticalScrollIndicator = false
      scroll.showsHorizontalScrollIndicator = false
      scroll.alwaysBounceVertical = false
      scroll.alwaysBounceHorizontal = false
      scroll.delaysContentTouches = false
      scroll.pinchGestureRecognizer?.isEnabled = false
      scroll.delegate = self
    #endif
    attach(web)
    self.web = web
    waiting = false
    navigation = web.load(URLRequest(url: url))
    updateHeartbeat()
  }

  /// The page's own rules don't cover these, so every frame loses them before any of its script runs.
  private static let lockdown = """
    for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCIceCandidate', 'WebTransport'])
      Object.defineProperty(window, name, { value: undefined })
    for (const name of ['share', 'clipboard', 'geolocation'])
      Object.defineProperty(Navigator.prototype, name, { value: undefined })
    """

  /// Runs in the host's world, where the page can replace none of what it uses. The page asks with an
  /// `elpis-post` event, and a string is the one thing its detail can carry that costs nothing to check.
  /// `false` sent on to the app means the page is flooding, `true` that a real key went down in it.
  private static let guardScript = """
    (() => {
      const handler = window.webkit.messageHandlers.elpis
      const post = handler.postMessage.bind(handler)
      const now = performance.now.bind(performance)
      let spell = 0, count = 0, size = 0, second = 0, heard = 0
      let save = null, saved = -1e9, timer = 0, full = -1e9
      const flush = () => {
        clearTimeout(timer)
        timer = 0
        if (save === null) return
        const json = save
        save = null
        saved = now()
        post(json)
      }
      addEventListener('elpis-post', e => {
        const json = e.detail, at = now()
        if (at - spell >= \(spellMilliseconds)) { spell = at; count = size = 0 }
        count++
        if (typeof json === 'string') size += json.length
        if (count > \(messagesPerSpell) || size > \(charactersPerSpell)) return post(false)
        if (typeof json !== 'string') return
        if (json.length > \(longestMessage)) {
          if (at - full < 1000 || !json.startsWith('{"t":"save"')) return
          full = at
          return post('{"t":"full"}')
        }
        let type
        try { type = JSON.parse(json)?.t } catch { return }
        if (type === 'save') {
          // Only the newest of these is passed on, so a drag that saves as it goes costs what one does.
          size -= json.length
          save = json
          const wait = saved + \(saveEveryMilliseconds) - at
          if (wait <= 0) flush()
          else timer ||= setTimeout(flush, wait)
          return
        }
        if (at - second >= 1000) { second = at; heard = 0 }
        if (++heard <= \(messagesPerSecond)) post(json)
      }, true)
      // The keyboard's keys are outside the page's view, where no touch on them would be seen.
      addEventListener('keydown', e => { if (e.isTrusted) post(true) }, true)
      // The page can make events of these names too, which must not hurry a save.
      for (const name of ['pagehide', 'visibilitychange'])
        addEventListener(name, e => { if (e.isTrusted) flush() }, true)
    })()
    """

  private func discard(keepingPicture: Bool) {
    #if os(iOS)
      // A still of the old screen stands in until the new one has painted.
      if keepingPicture, isReady, !waiting, !isResting, snapshot == nil,
        let picture = web?.snapshotView(afterScreenUpdates: false)
      {
        picture.frame = bounds
        picture.isUserInteractionEnabled = false
        addSubview(picture)
        snapshot = picture
      }
    #endif
    if !keepingPicture { dropPicture() }
    let old = web
    web = nil
    if waiting { old.map(Self.endProcess) }
    old?.stopLoading()
    old?.removeFromSuperview()
    navigation = nil
    expected = nil
    isReady = false
    rest?.cancel()
    isResting = false
    stopHeartbeat()
  }

  private func dropPicture() {
    snapshot?.removeFromSuperview()
    snapshot = nil
  }

  private func fail(_ why: String) {
    generation += 1
    queue.removeAll()
    discard(keepingPicture: false)
    onGone?(why)
  }

  private func send(_ json: String) {
    web?.callAsyncJavaScript(
      "window.elpisReceive?.(json)", arguments: ["json": json], in: nil, in: .page,
      completionHandler: nil)
  }

  private func painted(_ web: WKWebView) {
    // A view that isn't on screen draws no frames, so the wait has a limit.
    web.callAsyncJavaScript(
      "await new Promise(done => { requestAnimationFrame(() => setTimeout(done, 0)); setTimeout(done, 250) })",
      arguments: [:], in: nil, in: Self.hostWorld
    ) { [weak self, weak web] result in
      guard let self, let web, web === self.web, case .success = result else { return }
      self.dropPicture()
      self.onLoaded?()
      self.restSoon()
    }
  }

  fileprivate func receive(_ message: WKScriptMessage) {
    guard message.webView === web, message.frameInfo.isMainFrame else { return }
    if message.body as? Bool == true {
      touched = ProcessInfo.processInfo.systemUptime
      return
    }
    // The guard sends only strings of a size it has checked, or word that the page is flooding.
    guard let body = message.body as? String, (body as NSString).length <= Self.longestMessage else {
      return fail("hung")
    }
    let now = ProcessInfo.processInfo.systemUptime
    if now - second >= 1 {
      second = now
      heard = 0
    }
    heard += 1
    // Twice the guard's limit and some, so a second counted from another start never costs a save.
    guard heard <= Self.messagesPerSecond * 2 + 20 else { return }
    onMessage?(body)
  }

  private func updateHeartbeat() {
    guard web != nil, window != nil, !isAway, !isResting else { return stopHeartbeat() }
    guard heartbeat == nil else { return }
    waiting = false
    heartbeat = Task { @MainActor [weak self] in
      while !Task.isCancelled {
        self?.beat()
        try? await Task.sleep(nanoseconds: PageEngineView.beatNanoseconds)
      }
    }
  }

  private func stopHeartbeat() {
    heartbeat?.cancel()
    heartbeat = nil
    probe += 1
    missed = 0
  }

  private func beat() {
    guard let web else { return }
    if waiting {
      missed += 1
      if missed >= Self.missedBeatsAllowed { fail("hung") }
      return
    }
    waiting = true
    probe += 1
    let mine = probe
    web.callAsyncJavaScript("return 1", arguments: [:], in: nil, in: Self.hostWorld) {
      [weak self] _ in
      guard let self, self.probe == mine else { return }
      self.waiting = false
      self.missed = 0
    }
  }

  @objc private func leave() {
    isAway = true
    updateHeartbeat()
  }

  @objc private func comeBack() {
    isAway = false
    // Checks sent before the app was put away say nothing about the page now.
    stopHeartbeat()
    updateHeartbeat()
  }

  #if os(iOS)
    /// Screens are drawn for a phone 390 by 844. Phones differ from that shape by half a percent, which
    /// would leave a sliver bare at the bottom, so the page is laid out at 844 and stretched over it.
    private func fit(_ web: WKWebView) {
      let height = bounds.width * 844 / 390
      let stretch = height > 0 ? bounds.height / height : 1
      let isClose = abs(stretch - 1) < 0.02
      web.transform = .identity
      web.frame = CGRect(x: 0, y: 0, width: bounds.width, height: isClose ? height : bounds.height)
      guard isClose else { return }
      web.center = CGPoint(x: bounds.midX, y: bounds.midY)
      web.transform = CGAffineTransform(scaleX: 1, y: stretch)
    }
  #endif

  #if os(macOS)
    override func viewDidMoveToWindow() {
      super.viewDidMoveToWindow()
      updateHeartbeat()
    }

    override func layout() {
      super.layout()
      web?.frame = bounds
    }
  #else
    override func didMoveToWindow() {
      super.didMoveToWindow()
      updateHeartbeat()
    }

    override func layoutSubviews() {
      super.layoutSubviews()
      if let web { fit(web) }
      snapshot?.frame = bounds
    }
  #endif
}

extension PageEngineView: WKNavigationDelegate {
  /// The only navigation there is: the one this view started, once.
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void
  ) {
    guard webView === web, action.targetFrame?.isMainFrame == true, let expected,
      action.request.url == expected
    else { return decisionHandler(.cancel) }
    self.expected = nil
    decisionHandler(.allow)
  }

  // Before the page's scripts can start any sound, and again once they all have.
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    guard webView === web, navigation === self.navigation else { return }
    hushIfUnused(webView)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard webView === web, navigation === self.navigation else { return }
    hushIfUnused(webView)
    isReady = true
    sendQueued()
    painted(webView)
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    guard webView === web, navigation === self.navigation else { return }
    fail("crashed")
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    guard webView === web, navigation === self.navigation else { return }
    fail("crashed")
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    guard webView === web else { return }
    fail("crashed")
  }
}

extension PageEngineView: WKUIDelegate {
  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? { nil }

  func webView(
    _ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor @Sendable () -> Void
  ) { completionHandler() }

  func webView(
    _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor @Sendable (Bool) -> Void
  ) { completionHandler(false) }

  func webView(
    _ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
    defaultText: String?, initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor @Sendable (String?) -> Void
  ) { completionHandler(nil) }

  func webView(
    _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
    decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void
  ) { decisionHandler(.deny) }

  #if os(iOS)
    func webView(
      _ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin,
      initiatedByFrame frame: WKFrameInfo,
      decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void
    ) { decisionHandler(.deny) }

    /// A file picker would offer the camera and the photo library.
    @available(iOS 18.4, *)
    func webView(
      _ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
      initiatedByFrame frame: WKFrameInfo,
      completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void
    ) { completionHandler(nil) }

    func webView(
      _ webView: WKWebView, contextMenuConfigurationForElement element: WKContextMenuElementInfo,
      completionHandler: @escaping @MainActor @Sendable (UIContextMenuConfiguration?) -> Void
    ) { completionHandler(nil) }
  #endif
}

#if os(iOS)
  /// Notes when a finger is on the page. It never recognises anything, so it takes no touch from it.
  private final class TouchClock: UIGestureRecognizer {
    private let touched: () -> Void

    init(_ touched: @escaping () -> Void) {
      self.touched = touched
      super.init(target: nil, action: nil)
      cancelsTouchesInView = false
      delaysTouchesBegan = false
      delaysTouchesEnded = false
    }

    override func canPrevent(_ other: UIGestureRecognizer) -> Bool { false }
    override func canBePrevented(by other: UIGestureRecognizer) -> Bool { false }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) { touched() }
    // A drag or a long hold ends long after it began, and what it does happens then.
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) { touched() }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
      touched()
      if event.touches(for: self)?.allSatisfy({ $0.phase == .ended || $0.phase == .cancelled }) != false {
        state = .failed
      }
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) { state = .failed }
  }

  extension PageEngineView: UIScrollViewDelegate {
    func scrollViewWillBeginZooming(_ scrollView: UIScrollView, with view: UIView?) {
      scrollView.pinchGestureRecognizer?.isEnabled = false
    }
  }
#endif

/// The user content controller keeps its handlers, so it gets one that doesn't keep the view.
private final class PageInbox: NSObject, WKScriptMessageHandler {
  private weak var page: PageEngineView?

  init(_ page: PageEngineView) { self.page = page }

  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    page?.receive(message)
  }
}

/// Serves one document and the fonts from memory.
private final class PageFiles: NSObject, WKURLSchemeHandler {
  private let page: URL
  private let html: Data
  private let fonts: [String: Data]

  /// The header holds whatever the document says. `sandbox` gives the page an origin of its own that
  /// matches nothing, so it has no storage and cannot look inside a frame it makes.
  private static let policy = [
    "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
    "font-src \(PageEngineView.scheme):", "img-src data: blob:", "media-src data: blob:",
    "connect-src 'none'", "frame-src 'none'", "form-action 'none'", "base-uri 'none'",
    "sandbox allow-scripts",
  ].joined(separator: "; ")

  init(page: URL, html: Data, fonts: [String: Data]) {
    self.page = page
    self.html = html
    self.fonts = fonts
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
    var status = 404
    var type = "text/plain"
    var body = Data()
    if url.host == page.host, url.path == "/" {
      (status, type, body) = (200, "text/html; charset=utf-8", html)
    } else if url.host == page.host, let font = fonts[url.path] {
      (status, type, body) = (200, "font/woff2", font)
    }
    var headers = [
      "Content-Type": type, "Content-Length": String(body.count),
      "Content-Security-Policy": Self.policy, "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff", "X-DNS-Prefetch-Control": "off",
      "Cache-Control": "no-store",
    ]
    // Fonts are fetched as cross-origin by a page whose origin matches nothing.
    if type == "font/woff2" { headers["Access-Control-Allow-Origin"] = "*" }
    task.didReceive(
      HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!)
    task.didReceive(body)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

/// The list that blocks the network, compiled once. No page loads without it.
private enum PageRules {
  private static var list: WKContentRuleList?
  private static var waiting: [(WKContentRuleList?) -> Void] = []

  static func whenReady(_ use: @escaping (WKContentRuleList?) -> Void) {
    if let list { return use(list) }
    waiting.append(use)
    guard waiting.count == 1 else { return }
    let rules = ["^https?:", "^wss?:", "^ftp:", "^file:"]
      .map { #"{"trigger":{"url-filter":"\#($0)"},"action":{"type":"block"}}"# }
    WKContentRuleListStore.default().compileContentRuleList(
      forIdentifier: "elpis-page-offline", encodedContentRuleList: "[\(rules.joined(separator: ","))]"
    ) { compiled, error in
      if let error { NSLog("Elpis page rules did not compile: %@", String(describing: error)) }
      list = compiled
      let ready = waiting
      waiting = []
      ready.forEach { $0(compiled) }
    }
  }
}
