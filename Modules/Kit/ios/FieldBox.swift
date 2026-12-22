import UIKit

/// The view behind `FieldView`.
final class FieldBox: UITextField, UITextFieldDelegate {
  struct Style: Equatable {
    var size: CGFloat = 17, weight: CGFloat = 500, stretch: CGFloat = 100, tracking: CGFloat = 0
    var ink = 255.0, placeholderInk = 255.0
    var hint = ""
  }

  var style = Style() { didSet { if style != oldValue { dress() } } }
  var limit = 0
  var onChange: ((String) -> Void)?
  var onReturn: (() -> Void)?
  var onFocus: ((Bool) -> Void)?
  var isName = false {
    didSet {
      textContentType = isName ? .givenName : nil
      autocapitalizationType = isName ? .words : .sentences
      autocorrectionType = isName ? .no : .default
      spellCheckingType = isName ? .no : .default
    }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    borderStyle = .none
    delegate = self
    enablesReturnKeyAutomatically = true
    addTarget(self, action: #selector(change), for: .editingChanged)
    NotificationCenter.default.addObserver(self, selector: #selector(dress), name: Typeface.didInstall, object: nil)
    dress()
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  @objc private func dress() {
    let font = Typeface.font(size: style.size, weight: style.weight, stretch: style.stretch)
    let ink = UIColor(ink: style.ink)
    defaultTextAttributes = [.font: font, .foregroundColor: ink, .kern: style.tracking * style.size]
    attributedPlaceholder = NSAttributedString(string: style.hint, attributes: [
      .font: font, .foregroundColor: UIColor(ink: style.placeholderInk), .kern: style.tracking * style.size,
    ])
    tintColor = ink
  }

  @objc private func change() {
    // Checked here and not while typing, so writing that is composed, like Japanese, isn't cut in the middle.
    if limit > 0, markedTextRange == nil, let text, text.count > limit { self.text = String(text.prefix(limit)) }
    onChange?(text ?? "")
  }

  func textFieldShouldReturn(_ textField: UITextField) -> Bool {
    onReturn?()
    return false
  }

  func textFieldDidBeginEditing(_ textField: UITextField) { onFocus?(true) }
  func textFieldDidEndEditing(_ textField: UITextField) { onFocus?(false) }
}
