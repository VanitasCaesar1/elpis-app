internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridFaceView: HybridFaceViewSpec {
  typealias AllowedChildrenType = Never

  let view = FaceEngineView(frame: .zero)
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  func feel(name: String) throws {
    view.feel(name)
  }

  func look(x: Double, y: Double) throws {
    view.look(x: x, y: y)
  }

  func lean(x: Double) throws {
    view.lean(x: x)
  }

  func pose(size: Double, drop: Double, cornerRadius: Double, melts: Bool) throws {
    view.pose(size: size, drop: drop, cornerRadius: cornerRadius, melts: melts)
  }

  func setStill(isStill: Bool) throws {
    view.setStill(isStill)
  }
}
