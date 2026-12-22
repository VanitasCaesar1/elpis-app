import NaturalLanguage
internal import AVFAudio
internal import NitroModules
internal import NitroUIRenderer
internal import Security
internal import UIKit

final class HybridKit: HybridKitSpec {
  static func installFont(base64: String) throws {
    guard let data = Data(base64Encoded: base64) else { throw RuntimeError("The font isn't valid base64.") }
    Typeface.install(data)
  }

  static func haptic(kind: String) throws { Haptics.play(kind) }

  static func warmKeyboard() throws {
    guard let window = UIApplication.shared.connectedScenes.lazy.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first else { return }
    // Someone is typing already, perhaps in a screen of their own, so there is nothing left to load.
    guard window.traitCollection.userInterfaceIdiom == .phone, !isTyping(in: window) else { return }
    let field = UITextField()
    field.isAccessibilityElement = false
    window.addSubview(field)
    // Taken back in the same breath, so nothing is seen of it.
    UIView.performWithoutAnimation {
      field.becomeFirstResponder()
      field.resignFirstResponder()
    }
    field.removeFromSuperview()
  }

  private static func isTyping(in view: UIView) -> Bool {
    view.isFirstResponder || view.subviews.contains(where: isTyping)
  }

  static func lift(view: any HybridViewSpec, level: Double) throws { view.view.layer.zPosition = level }

  private static var clock = UIStatusBarStyle.default
  private static var isTaught = false

  static func setClock(isDark: Bool) throws {
    clock = isDark ? .darkContent : .lightContent
    // The first call comes before the window has its controller.
    DispatchQueue.main.async {
      let windows = UIApplication.shared.connectedScenes.lazy.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
      guard let root = windows.compactMap(\.rootViewController).first else { return }
      if !isTaught {
        // NitroUI's controller doesn't say which it wants, so it is taught to.
        let answer: @convention(block) (AnyObject) -> Int = { _ in clock.rawValue }
        isTaught = class_addMethod(type(of: root), #selector(getter: UIViewController.preferredStatusBarStyle), imp_implementationWithBlock(answer), "q@:")
      }
      UIView.animate(withDuration: 0.25) { root.setNeedsStatusBarAppearanceUpdate() }
    }
  }

  static func letSoundPlay() throws {
    try AVAudioSession.sharedInstance().setCategory(.playback, options: .mixWithOthers)
  }

  // MARK: Working with Claude

  static func secret(name: String) throws -> String {
    if let given = ProcessInfo.processInfo.environment[name], !given.isEmpty {
      unsetenv(name)
      Vault.write(given, name)
      return given
    }
    return Vault.read(name) ?? ""
  }

  private static var isBusy = false
  private static var extraTime = UIBackgroundTaskIdentifier.invalid
  private static var comings: [NSObjectProtocol] = []

  static func keepGoing(isBusy: Bool) throws {
    self.isBusy = isBusy
    UIApplication.shared.isIdleTimerDisabled = isBusy
    if !isBusy { endExtraTime() }
    // The next thing in line can start while the app is already behind another.
    else if UIApplication.shared.applicationState == .background { beginExtraTime() }
    guard comings.isEmpty else { return }
    let center = NotificationCenter.default
    comings = [
      center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { _ in
        MainActor.assumeIsolated {
          if self.isBusy { beginExtraTime() }
        }
      },
      center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { _ in
        MainActor.assumeIsolated { endExtraTime() }
      },
    ]
  }

  private static func beginExtraTime() {
    guard extraTime == .invalid else { return }
    extraTime = UIApplication.shared.beginBackgroundTask(withName: "Making an app") { endExtraTime() }
  }

  private static func endExtraTime() {
    guard extraTime != .invalid else { return }
    UIApplication.shared.endBackgroundTask(extraTime)
    extraTime = .invalid
  }

  // MARK: Measuring

  static func vitals() throws -> [Double] {
    var use = rusage()
    getrusage(RUSAGE_SELF, &use)
    let cpu = Double(use.ru_utime.tv_sec + use.ru_stime.tv_sec) + Double(use.ru_utime.tv_usec + use.ru_stime.tv_usec) / 1e6
    var info = kinfo_proc(), size = MemoryLayout<kinfo_proc>.stride
    var name = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
    sysctl(&name, 4, &info, &size, nil, 0)
    let began = info.kp_proc.p_starttime
    let age = Date().timeIntervalSince1970 - Double(began.tv_sec) - Double(began.tv_usec) / 1e6
    var memory = task_vm_info_data_t(), count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / 4)
    _ = withUnsafeMutablePointer(to: &memory) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) }
    }
    return [cpu, age, Double(memory.phys_footprint) / 1_048_576]
  }

  // MARK: Reduce Motion

  private static var motionObserver: NSObjectProtocol?
  static var reducesMotion: Bool { UIAccessibility.isReduceMotionEnabled }

  static func setOnReducesMotion(callback: (any Callback<Bool, Void>)?) throws {
    if let motionObserver { NotificationCenter.default.removeObserver(motionObserver) }
    motionObserver = callback.map { callback in
      NotificationCenter.default.addObserver(forName: UIAccessibility.reduceMotionStatusDidChangeNotification,
                                             object: nil, queue: .main) { _ in
        callback.callAndForget(UIAccessibility.isReduceMotionEnabled)
      }
    }
  }

  // MARK: VoiceOver

  static var isAssisted: Bool { UIAccessibility.isVoiceOverRunning || UIAccessibility.isSwitchControlRunning }

  static func announce(text: String) throws {
    // Said politely, so it waits for whatever the person is listening to.
    let words = NSAttributedString(string: text, attributes: [.accessibilitySpeechQueueAnnouncement: true])
    UIAccessibility.post(notification: .announcement, argument: words)
  }

  static func moveVoiceOver(view: (any HybridViewSpec)?) throws {
    UIAccessibility.post(notification: .screenChanged, argument: view?.view)
  }

  static func hush(view: any HybridViewSpec, isHushed: Bool) throws {
    view.view.accessibilityElementsHidden = isHushed
  }

  // MARK: Words

  static func wordsOf(text: String) throws -> [String] {
    let tokenizer = NLTokenizer(unit: .word)
    tokenizer.string = text
    return tokenizer.tokens(for: text.startIndex..<text.endIndex).map { String(text[$0]) }
  }

  // MARK: Chat

  static func tame(scroll: any HybridViewSpec) throws {
    guard let scroll = scroll.view as? UIScrollView else { return }
    scroll.delaysContentTouches = false
    scroll.keyboardDismissMode = .interactive
  }

  private static let held = NSHashTable<UIScrollView>.weakObjects()

  static func follow(scroll: any HybridViewSpec, newest: any HybridViewSpec, top: Double, isNew: Bool) throws {
    guard let scroll = scroll.view as? UIScrollView else { return }
    let last: UIView = newest.view
    if isNew { held.remove(scroll) }
    if scroll.isTracking || scroll.isDragging || scroll.isDecelerating { held.add(scroll) }
    if scroll.contentInset.top != top { scroll.contentInset.top = top }
    guard !held.contains(scroll), last.isDescendant(of: scroll) else { return }
    let end = scroll.contentSize.height - scroll.bounds.height
    let place = last.convert(last.bounds, to: scroll)
    let room = scroll.bounds.height - top
    let isTall = place.height + 24 > room
    let y = max(-top, isTall ? min(end, place.minY - 16 - top) : end)
    if abs(scroll.contentOffset.y - y) > 0.25 { scroll.contentOffset.y = y }
  }
}
