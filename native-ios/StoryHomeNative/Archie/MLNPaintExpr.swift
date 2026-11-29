import MapLibre
import UIKit

/// Paint `NSExpression` helpers for MapLibre Native / Avaris.
///
/// Since MapLibre iOS 6.24, some paint props are typed `colorArray` (e.g.
/// `hillshade-shadow-color`). The Darwin ObjC fast path for a constant
/// expression sends `-count` to the raw value — a bare `UIColor` then crashes:
/// `-[UIDeviceRGBColor count]: unrecognized selector` (maplibre-native#4453).
/// Avaris `7.0.0-avaris.9` includes that regression.
///
/// - `rgba` — style-spec JSON color expression (conversion path; safe for ordinary `color` paints).
/// - `colorArray` — one-element `UIColor` array (documented workaround for `colorArray` paints).
enum MLNPaintExpr {
  /// MapLibre style-spec `["rgba", r, g, b, a]` with RGB 0…255 and alpha 0…1.
  static func rgba(_ r: Double, _ g: Double, _ b: Double, _ a: Double = 1) -> NSExpression {
    NSExpression(mglJSONObject: ["rgba", r, g, b, a])
  }

  /// Constant for `colorArray` paint properties (hillshade shadow/highlight, etc.).
  static func colorArray(_ color: UIColor) -> NSExpression {
    NSExpression(forConstantValue: [color])
  }
}
