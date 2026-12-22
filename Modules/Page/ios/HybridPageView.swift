internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The door between JavaScript and `PageEngineView`. JavaScript runs on the main thread, so calls go straight through.
final class HybridPageView: HybridPageViewSpec {
  typealias AllowedChildrenType = Never

  private let page = PageEngineView(frame: .zero)
  var view: UIView { page }
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  static func setFont(name: String, base64: String) throws {
    guard let data = Data(base64Encoded: base64) else {
      throw RuntimeError("Font \(name) is not valid base64.")
    }
    PageEngineView.setFont(name: name, data: data)
  }

  static func warm() throws { PageEngineView.warm() }

  func load(html: String) throws {
    page.load(html: html)
  }

  func post(json: String) throws {
    page.post(json: json)
  }

  var secondsSinceTouch: Double { page.secondsSinceTouch }

  func close() throws { page.close() }

  func setPresence(isInUse: Bool, isOnScreen: Bool) throws {
    page.setPresence(isInUse: isInUse, isOnScreen: isOnScreen)
  }

  func setOnMessage(callback: (any Callback<(String), Void>)?) throws {
    page.onMessage = callback.map { callback in { callback.callAndForget($0) } }
  }

  func setOnLoaded(callback: (any Callback<(), Void>)?) throws {
    page.onLoaded = callback.map { callback in { callback.callAndForget(()) } }
  }

  func setOnGone(callback: (any Callback<(String), Void>)?) throws {
    page.onGone = callback.map { callback in { callback.callAndForget($0) } }
  }
}
