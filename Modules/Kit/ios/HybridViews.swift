internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridLooseView: HybridLooseViewSpec {
  typealias AllowedChildrenType = any View

  private let box = LooseBox()
  var view: UIView { box }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  /// Layout has no say in where this one is.
  func setFrame(frame: Frame) throws {}

  func pose(x: Double, y: Double, width: Double, height: Double, scale: Double, radius: Double, opacity: Double) throws {
    box.pose(x: x, y: y, width: width, height: height, scale: scale, radius: radius, opacity: opacity)
  }

  func setShade(opacity: Double, blur: Double, y: Double) throws { box.setShade(opacity: opacity, blur: blur, y: y) }
  func setFade(top: Double) throws { box.setFade(top) }
}

final class HybridPressView: HybridPressViewSpec {
  typealias AllowedChildrenType = any View

  private let box = PressBox()
  var view: UIView { box }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  func setOnPress(callback: (any Callback<(), Void>)?) throws {
    box.onPress = callback.map { callback in { callback.callAndForget(()) } }
  }

  func setOnDown(callback: (any Callback<Bool, Void>)?) throws {
    box.onDown = callback.map { callback in { callback.callAndForget($0) } }
  }

  var label: String {
    get { box.accessibilityLabel ?? "" }
    set { box.accessibilityLabel = newValue }
  }
  var hint: String {
    get { box.accessibilityHint ?? "" }
    set { box.accessibilityHint = newValue.isEmpty ? nil : newValue }
  }
  var role: String { get { box.role } set { box.role = newValue } }
  var isSelected: Bool { get { box.isChosen } set { box.isChosen = newValue } }
  var isDisabled: Bool { get { box.isDisabled } set { box.isDisabled = newValue } }
  var depth: Double { get { box.depth } set { box.depth = newValue } }
  var slide: Double { get { box.slide } set { box.slide = newValue } }
  var haptic: String { get { box.haptic } set { box.haptic = newValue } }
  var reach: Double { get { box.reach } set { box.reach = newValue } }
}

final class HybridGlyphView: HybridGlyphViewSpec {
  typealias AllowedChildrenType = Never

  private let box = GlyphBox()
  var view: UIView { box }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  func setShapes(json: String, width: Double, height: Double) throws {
    box.show(json, size: CGSize(width: width, height: height))
  }
}

final class HybridWordsView: HybridWordsViewSpec {
  typealias AllowedChildrenType = Never

  private let box: WordsBox
  var view: UIView { box }
  let layoutNode: LayoutNode
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    let box = WordsBox()
    self.box = box
    layoutNode = LayoutNode(measure: { width, widthMode, height, heightMode in
      let size = box.measure(width: widthMode == NLMeasureUndefined ? .infinity : CGFloat(width))
      let measuredWidth = widthMode == NLMeasureExactly ? width
        : widthMode == NLMeasureAtMost ? min(width, Float(size.width)) : Float(size.width)
      let measuredHeight = heightMode == NLMeasureExactly ? height
        : heightMode == NLMeasureAtMost ? min(height, Float(size.height)) : Float(size.height)
      return NLSize(width: measuredWidth, height: measuredHeight)
    })
    try super.init()
    box.isAccessibilityElement = true
    box.accessibilityTraits = .staticText
    box.onResize = { [weak self] in self?.invalidateLayout() }
  }

  /// Changing the ink alone keeps the size, so only the style asks for a new layout.
  private func change(_ edit: (inout WordsBox.Style) -> Void) {
    var next = box.style
    edit(&next)
    guard next != box.style else { return }
    box.style = next
    layoutNode.markDirty()
  }

  var text: String { get { box.style.text } set { change { $0.text = newValue } } }
  var size: Double { get { box.style.size } set { change { $0.size = newValue } } }
  var weight: Double { get { box.style.weight } set { change { $0.weight = newValue } } }
  var stretch: Double { get { box.style.stretch } set { change { $0.stretch = newValue } } }
  var tracking: Double { get { box.style.tracking } set { change { $0.tracking = newValue } } }
  var leading: Double { get { box.style.leading } set { change { $0.leading = newValue } } }
  var align: String { get { box.style.align } set { change { $0.align = newValue } } }
  var lines: Double { get { Double(box.style.lines) } set { change { $0.lines = Int(newValue) } } }
  var isBalanced: Bool { get { box.style.isBalanced } set { change { $0.isBalanced = newValue } } }
  var isTabular: Bool { get { box.style.isTabular } set { change { $0.isTabular = newValue } } }
  var growth: Double { get { box.style.growth } set { change { $0.growth = newValue } } }
  var shrink: Double { get { box.style.shrink } set { change { $0.shrink = newValue } } }
  var ink: Double = 255 { didSet { box.ink = UIColor(ink: ink) } }
  var isSpoken: Bool {
    get { box.isAccessibilityElement }
    set { box.isAccessibilityElement = newValue }
  }
  var isHeading: Bool {
    get { box.accessibilityTraits.contains(.header) }
    set { box.accessibilityTraits = newValue ? .header : .staticText }
  }
}

final class HybridFieldView: HybridFieldViewSpec {
  typealias AllowedChildrenType = Never

  private let box = FieldBox()
  var view: UIView { box }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var text: String { box.text ?? "" }
  func setText(text: String) throws { if box.text != text { box.text = text } }
  func focus() throws { box.becomeFirstResponder() }
  func blur() throws { box.resignFirstResponder() }
  var isFocused: Bool { box.isFirstResponder }

  func setOnChange(callback: (any Callback<String, Void>)?) throws {
    box.onChange = callback.map { callback in { callback.callAndForget($0) } }
  }
  func setOnReturn(callback: (any Callback<(), Void>)?) throws {
    box.onReturn = callback.map { callback in { callback.callAndForget(()) } }
  }
  func setOnFocus(callback: (any Callback<Bool, Void>)?) throws {
    box.onFocus = callback.map { callback in { callback.callAndForget($0) } }
  }

  var label: String {
    get { box.accessibilityLabel ?? "" }
    set { box.accessibilityLabel = newValue }
  }
  var placeholder: String { get { box.style.hint } set { box.style.hint = newValue } }
  var size: Double { get { box.style.size } set { box.style.size = newValue } }
  var weight: Double { get { box.style.weight } set { box.style.weight = newValue } }
  var stretch: Double { get { box.style.stretch } set { box.style.stretch = newValue } }
  var tracking: Double { get { box.style.tracking } set { box.style.tracking = newValue } }
  var ink: Double { get { box.style.ink } set { box.style.ink = newValue } }
  var placeholderInk: Double { get { box.style.placeholderInk } set { box.style.placeholderInk = newValue } }
  var limit: Double { get { Double(box.limit) } set { box.limit = Int(newValue) } }
  var isName: Bool { get { box.isName } set { box.isName = newValue } }
  var returnKey: String = "done" {
    didSet { box.returnKeyType = returnKey == "send" ? .send : returnKey == "next" ? .next : .done }
  }
}

final class HybridBallView: HybridBallViewSpec {
  typealias AllowedChildrenType = Never

  private let box = BallBox()
  var view: UIView { box }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  func setIcon(json: String, width: Double, height: Double) throws {
    box.ball.setIcon(json, size: CGSize(width: width, height: height))
  }
  var colour: Double = 255 { didSet { box.ball.colour = UIColor(ink: colour) } }
  var level: Double { get { box.level } set { box.level = newValue } }
  var isStill: Bool { get { box.isStill } set { box.isStill = newValue } }
}

final class HybridPitView: HybridPitViewSpec {
  typealias AllowedChildrenType = Never

  private let box = PitBox()
  var view: UIView { box }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  func stand(x: Double, top: Double, size: Double) throws { box.stand(x: x, top: top, size: size) }
  func hold(x: Double, y: Double, width: Double, height: Double, ball: Double) throws {
    box.hold(width > 0 ? CGRect(x: x, y: y, width: width, height: height) : nil, ball: ball)
  }
  func word(id: String, text: String, size: Double, colour: Double, ink: Double) throws {
    box.addWord(id, text: text, size: size, colour: UIColor(ink: colour), ink: UIColor(ink: ink))
  }
  func ball(id: String, label: String, icon: String, width: Double, height: Double, size: Double, colour: Double) throws {
    box.addBall(id, label: label, icon: icon, box: CGSize(width: width, height: height), size: size, colour: UIColor(ink: colour))
  }
  func fill(id: String, level: Double) throws { box.fill(id, level) }
  func placeOf(id: String) throws -> [Double] {
    box.place(of: id).map { [$0.minX, $0.minY, $0.width, $0.height].map(Double.init) } ?? []
  }
  func burst(id: String) throws { box.burst(id) }
  func send(id: String, x: Double, y: Double, size: Double) throws { box.send(id, to: CGPoint(x: x, y: y), size: size) }
  func hop(id: String) throws { box.hop(id) }
  func jolt() throws { box.jolt() }
  func empty() throws { box.empty() }
  var isStill: Bool { get { box.isStill } set { box.isStill = newValue } }
  var isPaused: Bool { get { box.isPaused } set { box.isPaused = newValue } }

  func setOnTap(callback: (any Callback<String, Void>)?) throws {
    box.onTap = callback.map { callback in { callback.callAndForget($0) } }
  }
  func setOnHold(callback: (any Callback<(Double, Double, Bool), Void>)?) throws {
    box.onHold = callback.map { callback in { callback.callAndForget((Double($0.x), Double($0.y), $1)) } }
  }
  func setOnBump(callback: (any Callback<Double, Void>)?) throws {
    box.onBump = callback.map { callback in { callback.callAndForget(Double($0)) } }
  }
}
