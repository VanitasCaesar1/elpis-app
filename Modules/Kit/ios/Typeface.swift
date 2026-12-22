import CoreText
import UIKit

/// Archivo, one variable font for everything the shell says. Falls back to the system font until it is installed.
enum Typeface {
  private static var descriptor: UIFontDescriptor?
  private static var fonts: [Key: UIFont] = [:]
  private struct Key: Hashable { let size, weight, stretch: CGFloat; let isTabular: Bool }
  private static let weightAxis = 0x7767_6874, stretchAxis = 0x7764_7468
  static let didInstall = Notification.Name("TypefaceDidInstall")

  static func install(_ data: Data) {
    guard descriptor == nil, let made = CTFontManagerCreateFontDescriptorFromData(data as CFData) else { return }
    descriptor = made as UIFontDescriptor
    fonts = [:]
    NotificationCenter.default.post(name: didInstall, object: nil)
  }

  static func font(size: CGFloat, weight: CGFloat, stretch: CGFloat, isTabular: Bool = false) -> UIFont {
    let key = Key(size: size, weight: weight, stretch: stretch, isTabular: isTabular)
    if let font = fonts[key] { return font }
    guard let descriptor else {
      return .systemFont(ofSize: size, weight: weight >= 700 ? .heavy : weight >= 600 ? .semibold : .regular)
    }
    var attributes: [UIFontDescriptor.AttributeName: Any] = [
      UIFontDescriptor.AttributeName(rawValue: kCTFontVariationAttribute as String): [weightAxis: weight, stretchAxis: stretch],
    ]
    if isTabular {
      attributes[.featureSettings] = [[
        UIFontDescriptor.FeatureKey.type: kNumberSpacingType,
        UIFontDescriptor.FeatureKey.selector: kMonospacedNumbersSelector,
      ]]
    }
    let font = UIFont(descriptor: descriptor.addingAttributes(attributes), size: size)
    fonts[key] = font
    return font
  }
}

extension UIColor {
  /// From 0xRRGGBBAA, the way JavaScript sends it.
  convenience init(ink: Double) {
    let value = UInt32(clamping: Int64(ink.isFinite ? ink : 0))
    self.init(red: CGFloat(value >> 24 & 255) / 255, green: CGFloat(value >> 16 & 255) / 255,
              blue: CGFloat(value >> 8 & 255) / 255, alpha: CGFloat(value & 255) / 255)
  }
}
