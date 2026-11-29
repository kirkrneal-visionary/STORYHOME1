import Foundation
import CoreLocation

/// Homepage / marketplace search filters — mirrors web `SearchFilters` / `countActiveFilters`.
struct HomeSearchFilters: Equatable {
  var priceMin: String = ""
  var priceMax: String = ""
  var sqftMin: String = ""
  var sqftMax: String = ""
  var acresMin: String = ""
  var acresMax: String = ""
  var yearMin: String = ""
  var yearMax: String = ""
  var beds: String = "Any"
  var baths: String = "Any"
  var office = false
  var garage = false
  var pool = false
  var hoa: HoaChoice = .any
  var propertyTypes: Set<String> = []
  var statusActiveOnly = true

  enum HoaChoice: String, CaseIterable, Identifiable {
    case any
    case hoa
    case noHoa

    var id: String { rawValue }

    var label: String {
      switch self {
      case .any: return "Any"
      case .hoa: return "Yes"
      case .noHoa: return "No"
      }
    }
  }

  static let `default` = HomeSearchFilters()

  var activeCount: Int {
    var n = 0
    if !priceMin.isEmpty || !priceMax.isEmpty { n += 1 }
    if !sqftMin.isEmpty || !sqftMax.isEmpty { n += 1 }
    if !acresMin.isEmpty || !acresMax.isEmpty { n += 1 }
    if !yearMin.isEmpty || !yearMax.isEmpty { n += 1 }
    if beds != "Any" { n += 1 }
    if baths != "Any" { n += 1 }
    if office { n += 1 }
    if garage { n += 1 }
    if pool { n += 1 }
    if hoa != .any { n += 1 }
    if !propertyTypes.isEmpty { n += 1 }
    if !statusActiveOnly { n += 1 }
    return n
  }

  func toListingSearch(query: String, area: HomeSearchArea?) -> ListingSearch {
    ListingSearch(
      query: query,
      beds: beds,
      baths: baths,
      priceMin: Double(priceMin),
      priceMax: Double(priceMax),
      acresMin: Double(acresMin),
      acresMax: Double(acresMax),
      sqftMin: Double(sqftMin),
      sqftMax: Double(sqftMax),
      yearMin: Int(yearMin),
      yearMax: Int(yearMax),
      propertyTypes: propertyTypes,
      garage: garage,
      pool: pool,
      office: office,
      hoa: hoa,
      statusActiveOnly: statusActiveOnly,
      area: area
    )
  }
}

struct HomeSearchArea: Equatable {
  var points: [CLLocationCoordinate2D]

  static func == (lhs: HomeSearchArea, rhs: HomeSearchArea) -> Bool {
    guard lhs.points.count == rhs.points.count else { return false }
    for (a, b) in zip(lhs.points, rhs.points) {
      if a.latitude != b.latitude || a.longitude != b.longitude { return false }
    }
    return true
  }

  func contains(_ coordinate: CLLocationCoordinate2D) -> Bool {
    guard points.count >= 3 else { return true }
    // Ray casting
    var inside = false
    var j = points.count - 1
    for i in 0..<points.count {
      let pi = points[i]
      let pj = points[j]
      let intersect =
        ((pi.latitude > coordinate.latitude) != (pj.latitude > coordinate.latitude))
        && (coordinate.longitude
          < (pj.longitude - pi.longitude) * (coordinate.latitude - pi.latitude)
            / (pj.latitude - pi.latitude + 1e-12) + pi.longitude)
      if intersect { inside.toggle() }
      j = i
    }
    return inside
  }
}

enum HomeSearchHubView: String {
  case search
  case advanced
  case map
}

enum HomeMeasureZone: String, CaseIterable, Identifiable {
  case price
  case acres
  case sqft
  case year

  var id: String { rawValue }

  var label: String {
    switch self {
    case .price: return "Price"
    case .acres: return "Acres"
    case .sqft: return "Sq Ft"
    case .year: return "Year"
    }
  }
}

struct RollerStep: Identifiable, Hashable {
  let value: String
  let label: String
  var id: String { value.isEmpty ? "any" : value }
}

enum HomeSearchRollers {
  static let buyPrice: [RollerStep] = [
    .init(value: "", label: "Any"),
    .init(value: "50000", label: "$50,000"),
    .init(value: "75000", label: "$75,000"),
    .init(value: "100000", label: "$100,000"),
    .init(value: "125000", label: "$125,000"),
    .init(value: "150000", label: "$150,000"),
    .init(value: "175000", label: "$175,000"),
    .init(value: "200000", label: "$200,000"),
    .init(value: "225000", label: "$225,000"),
    .init(value: "250000", label: "$250,000"),
    .init(value: "275000", label: "$275,000"),
    .init(value: "300000", label: "$300,000"),
    .init(value: "325000", label: "$325,000"),
    .init(value: "350000", label: "$350,000"),
    .init(value: "375000", label: "$375,000"),
    .init(value: "400000", label: "$400,000"),
    .init(value: "450000", label: "$450,000"),
    .init(value: "500000", label: "$500,000"),
    .init(value: "550000", label: "$550,000"),
    .init(value: "600000", label: "$600,000"),
    .init(value: "750000", label: "$750,000"),
    .init(value: "1000000", label: "$1,000,000"),
    .init(value: "1500000", label: "$1,500,000"),
    .init(value: "2000000", label: "$2,000,000"),
  ]

  static let rentPrice: [RollerStep] = [
    .init(value: "", label: "Any"),
    .init(value: "500", label: "$500"),
    .init(value: "750", label: "$750"),
    .init(value: "1000", label: "$1,000"),
    .init(value: "1250", label: "$1,250"),
    .init(value: "1500", label: "$1,500"),
    .init(value: "1750", label: "$1,750"),
    .init(value: "2000", label: "$2,000"),
    .init(value: "2250", label: "$2,250"),
    .init(value: "2500", label: "$2,500"),
    .init(value: "3000", label: "$3,000"),
    .init(value: "3500", label: "$3,500"),
    .init(value: "4000", label: "$4,000"),
    .init(value: "5000", label: "$5,000"),
  ]

  static let acres: [RollerStep] = [
    .init(value: "", label: "Any"),
    .init(value: "0.25", label: "0.25 ac"),
    .init(value: "0.5", label: "0.5 ac"),
    .init(value: "0.75", label: "0.75 ac"),
    .init(value: "1", label: "1 ac"),
    .init(value: "2", label: "2 ac"),
    .init(value: "3", label: "3 ac"),
    .init(value: "4", label: "4 ac"),
    .init(value: "5", label: "5 ac"),
    .init(value: "8", label: "8 ac"),
    .init(value: "10", label: "10 ac"),
    .init(value: "15", label: "15 ac"),
    .init(value: "20", label: "20 ac"),
    .init(value: "25", label: "25 ac"),
    .init(value: "30", label: "30 ac"),
    .init(value: "40", label: "40 ac"),
    .init(value: "50", label: "50 ac"),
    .init(value: "80", label: "80 ac"),
    .init(value: "100", label: "100 ac"),
    .init(value: "250", label: "250 ac"),
    .init(value: "500", label: "500 ac"),
    .init(value: "1000", label: "1,000 ac"),
  ]

  static let sqft: [RollerStep] = [
    .init(value: "", label: "Any"),
    .init(value: "600", label: "600"),
    .init(value: "800", label: "800"),
    .init(value: "1000", label: "1,000"),
    .init(value: "1200", label: "1,200"),
    .init(value: "1500", label: "1,500"),
    .init(value: "1800", label: "1,800"),
    .init(value: "2000", label: "2,000"),
    .init(value: "2200", label: "2,200"),
    .init(value: "2500", label: "2,500"),
    .init(value: "3000", label: "3,000"),
    .init(value: "3500", label: "3,500"),
    .init(value: "4000", label: "4,000"),
    .init(value: "5000", label: "5,000"),
    .init(value: "6000", label: "6,000"),
    .init(value: "8000", label: "8,000"),
  ]

  static let years: [RollerStep] = {
    var steps: [RollerStep] = [.init(value: "", label: "Any")]
    let coarse = [1850, 1880, 1900, 1920, 1940, 1950, 1960, 1970, 1980, 1985, 1990, 1995, 2000, 2005, 2010]
    for y in coarse {
      steps.append(.init(value: String(y), label: String(y)))
    }
    for y in 2011...2026 {
      steps.append(.init(value: String(y), label: String(y)))
    }
    return steps
  }()

  static let bedOptions: [(id: String, label: String)] = [
    ("Any", "Any"), ("1", "1+"), ("2", "2+"), ("3", "3+"), ("4", "4+"), ("5+", "5+"),
  ]

  static let bathOptions: [(id: String, label: String)] = [
    ("Any", "Any"), ("1", "1+"), ("1.5", "1.5+"), ("2", "2+"), ("2.5", "2.5+"), ("3", "3+"), ("4+", "4+"),
  ]

  static let typeTiles: [(type: String, label: String, systemImage: String)] = [
    ("Single Family", "House", "house.fill"),
    ("Farm and Ranch", "Land", "leaf.fill"),
    ("Condo", "Condo", "building.2.fill"),
    ("Town Home", "Townhome", "building.fill"),
    ("Mobile / Manufactured", "Mobile", "airplane.departure"),
  ]

  static let featureTiles: [(key: String, label: String, systemImage: String, ready: Bool)] = [
    ("garage", "Garage", "car.fill", true),
    ("office", "Office", "briefcase.fill", true),
    ("pool", "Pool", "figure.pool.swim", true),
    ("water_view", "Water View", "eye.fill", false),
    ("waterfront", "Waterfront", "water.waves", false),
    ("golf", "Golf Course", "flag.fill", false),
  ]
}

enum HomeBoundFormat {
  static func compactPrice(_ raw: String) -> String {
    guard !raw.isEmpty, let n = Double(raw) else { return "Any" }
    if n >= 1_000_000, n.truncatingRemainder(dividingBy: 1_000_000) == 0 {
      return "$\(Int(n / 1_000_000))M"
    }
    if n >= 1000, n.truncatingRemainder(dividingBy: 1000) == 0 {
      return "$\(Int(n / 1000))K"
    }
    return n.formatted(.currency(code: "USD").precision(.fractionLength(0)))
  }

  static func compactAcres(_ raw: String) -> String {
    guard !raw.isEmpty, let n = Double(raw) else { return "Any" }
    return n.formatted(.number.precision(.fractionLength(0...4)))
  }

  static func compactSqft(_ raw: String) -> String {
    guard !raw.isEmpty, let n = Double(raw) else { return "Any" }
    return Int(n).formatted()
  }

  static func year(_ raw: String) -> String {
    raw.isEmpty ? "Any" : raw
  }
}
