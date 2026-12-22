import CoreText
import UIKit

/// The view behind `WordsView`. It breaks and draws its own lines, because a label can't set lines
/// tighter than the font allows without cutting them off, or make them come out even.
final class WordsBox: UIView {
  struct Style: Equatable {
    var text = ""
    var size: CGFloat = 17, weight: CGFloat = 400, stretch: CGFloat = 100, tracking: CGFloat = 0, leading: CGFloat = 1.3
    var align = "start"
    var lines = 0
    var isBalanced = false, isTabular = false
    var growth: CGFloat = 1, shrink: CGFloat = 1
  }

  var style = Style() {
    didSet {
      guard style != oldValue else { return }
      forget()
      if style.text != oldValue.text { accessibilityLabel = style.text }
    }
  }
  var ink: UIColor = .black { didSet { if ink != oldValue { page.setNeedsDisplay() } } }
  /// Asks for a new layout when the size changes outside a React update.
  var onResize: (() -> Void)?

  private struct Setting { let lines: [CTLine]; let size: CGFloat; let step: CGFloat; let widest: CGFloat; let isRightward: Bool }
  private var settings: [CGFloat: Setting] = [:]
  private let page = Page()

  /// Tight lines let letters reach outside the box, so the ink has room of its own around it.
  private final class Page: UIView {
    weak var owner: WordsBox?
    override func draw(_ rect: CGRect) {
      if let context = UIGraphicsGetCurrentContext() { owner?.ink(context) }
    }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    page.owner = self
    page.isOpaque = false
    page.backgroundColor = .clear
    page.contentMode = .redraw
    addSubview(page)
    NotificationCenter.default.addObserver(self, selector: #selector(resize), name: Typeface.didInstall, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(resize), name: UIContentSizeCategory.didChangeNotification, object: nil)
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  @objc private func resize() {
    forget()
    onResize?()
  }

  private func forget() {
    settings = [:]
    setNeedsLayout()
    page.setNeedsDisplay()
  }

  func measure(width: CGFloat) -> CGSize {
    let set = setting(for: width)
    return CGSize(width: ceil(set.widest * 3) / 3, height: ceil(set.step * CGFloat(set.lines.count) * 3) / 3)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let bleed = ceil(style.size * style.growth * 0.35)
    let frame = bounds.insetBy(dx: -bleed, dy: -bleed)
    if page.frame != frame { page.frame = frame }
  }

  private func setting(for width: CGFloat) -> Setting {
    let width = width.isFinite && width > 0 ? width : 100_000
    if let set = settings[width] { return set }
    let grown = style.growth > 1
      ? min(style.size * style.growth, UIFontMetrics.default.scaledValue(for: style.size)) : style.size
    var size = max(1, grown)
    var set = compose(size: size, width: width)
    let least = size * style.shrink
    if style.shrink < 1 {
      let longest = style.text.split(whereSeparator: \.isWhitespace).map { word in
        CTLineGetTypographicBounds(CTLineCreateWithAttributedString(attributed(String(word), size: size)), nil, nil, nil)
      }.max() ?? 0
      if longest > width { size = max(least, floor(size * width / longest)); set = compose(size: size, width: width) }
      while style.lines > 0, set.lines.count > style.lines, size > least {
        size = max(least, size - 2)
        set = compose(size: size, width: width)
      }
    }
    if settings.count > 6 { settings = [:] }
    settings[width] = set
    return set
  }

  private func attributed(_ text: String, size: CGFloat) -> NSAttributedString {
    let font = Typeface.font(size: size, weight: style.weight, stretch: style.stretch, isTabular: style.isTabular)
    let made = NSMutableAttributedString(string: text, attributes: [
      .font: font, .kern: style.tracking * size,
      NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true,
    ])
    // Narrow, tight words run together unless the gaps between them are opened again.
    if style.stretch < 66 {
      let all = text as NSString
      for i in 0..<all.length where all.character(at: i) == 32 {
        made.addAttribute(.kern, value: size * 0.045, range: NSRange(location: i, length: 1))
      }
    }
    return made
  }

  private func compose(size: CGFloat, width: CGFloat) -> Setting {
    let string = attributed(style.text, size: size)
    let setter = CTTypesetterCreateWithAttributedString(string)
    func cut(_ width: CGFloat) -> [CFRange] {
      var ranges: [CFRange] = [], from = 0
      while from < string.length {
        let count = max(1, CTTypesetterSuggestLineBreak(setter, from, Double(width)))
        ranges.append(CFRange(location: from, length: count))
        from += count
      }
      return ranges
    }
    var ranges = cut(width)
    if style.isBalanced, ranges.count > 1, ranges.count < 7 {
      var low = width / CGFloat(ranges.count), high = width
      while high - low > 1 {
        let middle = (low + high) / 2
        // A break inside a word would also shorten the lines, so only breaks after a space count.
        let tried = cut(middle)
        let isClean = tried.dropLast().allSatisfy { r in
          let end = (style.text as NSString).character(at: r.location + r.length - 1)
          return end == 32 || end == 10 || end == 45
        }
        if tried.count <= ranges.count, isClean { high = middle } else { low = middle }
      }
      ranges = cut(high)
    }
    var lines = ranges.map { CTTypesetterCreateLine(setter, $0) }
    if style.lines > 0, lines.count > style.lines {
      let from = ranges[style.lines - 1].location
      let rest = CTTypesetterCreateLine(setter, CFRange(location: from, length: string.length - from))
      let dots = CTLineCreateWithAttributedString(attributed("…", size: size))
      lines = Array(lines.prefix(style.lines - 1))
      lines.append(CTLineCreateTruncatedLine(rest, Double(width), .end, dots) ?? rest)
    }
    let widest = lines.map { CTLineGetTypographicBounds($0, nil, nil, nil) - CTLineGetTrailingWhitespaceWidth($0) }.max() ?? 0
    return Setting(lines: lines, size: size, step: style.leading * size, widest: max(0, widest), isRightward: isRightward())
  }

  /// Whether the first letter belongs to a script written from the right.
  private func isRightward() -> Bool {
    for scalar in style.text.unicodeScalars where scalar.properties.isAlphabetic {
      return (0x590...0x8FF).contains(scalar.value) || (0xFB1D...0xFEFC).contains(scalar.value)
    }
    return false
  }

  fileprivate func ink(_ context: CGContext) {
    guard !style.text.isEmpty else { return }
    let set = setting(for: bounds.width + 0.34)
    let font = Typeface.font(size: set.size, weight: style.weight, stretch: style.stretch, isTabular: style.isTabular)
    context.setFillColor(ink.cgColor)
    context.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
    let origin = CGPoint(x: -page.frame.minX, y: -page.frame.minY)
    var baseline = origin.y + (set.step - (font.ascender - font.descender)) / 2 + font.ascender
    for line in set.lines {
      let width = CTLineGetTypographicBounds(line, nil, nil, nil) - CTLineGetTrailingWhitespaceWidth(line)
      let room = bounds.width - width
      let isEnd = style.align == "end" || style.align == "start" && set.isRightward
      let shift = style.align == "center" ? room / 2 : isEnd ? room : 0
      context.textPosition = CGPoint(x: origin.x + max(0, shift), y: baseline)
      CTLineDraw(line, context)
      baseline += set.step
    }
  }
}
