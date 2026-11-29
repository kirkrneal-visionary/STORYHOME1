import CoreLocation
import Foundation

enum ResearchDistanceUnit: String, CaseIterable, Identifiable {
  case inches = "in"
  case feet = "ft"
  case yards = "yd"
  case miles = "mi"

  var id: String { rawValue }

  var label: String { rawValue }

  var metersPerUnit: Double {
    switch self {
    case .inches: return 0.0254
    case .feet: return 0.3048
    case .yards: return 0.9144
    case .miles: return 1609.344
    }
  }
}

enum ResearchAreaUnit: String, CaseIterable, Identifiable {
  case squareFeet = "sqft"
  case acres = "acres"

  var id: String { rawValue }

  var label: String {
    switch self {
    case .squareFeet: return "sq ft"
    case .acres: return "acres"
    }
  }

  var squareMetersPerUnit: Double {
    switch self {
    case .squareFeet: return 0.09290304
    case .acres: return 4046.8564224
    }
  }
}

enum ResearchMapGeometry {
  private static let earthRadiusMeters = 6_378_137.0

  static func pathLengthMeters(_ points: [CLLocationCoordinate2D]) -> Double {
    guard points.count >= 2 else { return 0 }
    var total = 0.0
    for i in 1..<points.count {
      total += distanceMeters(points[i - 1], points[i])
    }
    return total
  }

  /// Spherical polygon area in square meters (ring closed automatically).
  static func polygonAreaSqMeters(_ points: [CLLocationCoordinate2D]) -> Double {
    guard points.count >= 3 else { return 0 }
    let toRad = { (d: Double) in d * .pi / 180 }
    var total = 0.0
    for i in 0..<points.count {
      let p1 = points[i]
      let p2 = points[(i + 1) % points.count]
      total += toRad(p2.longitude - p1.longitude) *
        (2 + sin(toRad(p1.latitude)) + sin(toRad(p2.latitude)))
    }
    return abs(total * earthRadiusMeters * earthRadiusMeters / 2)
  }

  static func formatDistance(_ meters: Double, unit: ResearchDistanceUnit) -> String {
    let value = meters / unit.metersPerUnit
    let decimals: Int
    switch unit {
    case .inches: decimals = 1
    case .miles: decimals = 3
    case .feet, .yards: decimals = 2
    }
    return "\(format(value, decimals: decimals)) \(unit.label)"
  }

  static func formatArea(_ sqMeters: Double, unit: ResearchAreaUnit) -> String {
    let value = sqMeters / unit.squareMetersPerUnit
    let decimals = unit == .acres ? 3 : 1
    return "\(format(value, decimals: decimals)) \(unit.label)"
  }

  private static func distanceMeters(
    _ a: CLLocationCoordinate2D,
    _ b: CLLocationCoordinate2D
  ) -> Double {
    let la1 = a.latitude * .pi / 180
    let la2 = b.latitude * .pi / 180
    let dLa = (b.latitude - a.latitude) * .pi / 180
    let dLo = (b.longitude - a.longitude) * .pi / 180
    let h = sin(dLa / 2) * sin(dLa / 2)
      + cos(la1) * cos(la2) * sin(dLo / 2) * sin(dLo / 2)
    return 2 * earthRadiusMeters * asin(min(1, sqrt(h)))
  }

  private static func format(_ value: Double, decimals: Int) -> String {
    let formatter = NumberFormatter()
    formatter.numberStyle = .decimal
    formatter.minimumFractionDigits = decimals
    formatter.maximumFractionDigits = decimals
    return formatter.string(from: NSNumber(value: value)) ?? String(format: "%.\(decimals)f", value)
  }
}
