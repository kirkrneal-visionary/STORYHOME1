import CoreLocation
import Foundation

/// Lightweight lat/lng for in-memory Research session (not disk / not force-quit).
struct ResearchSessionCoord: Equatable {
  var latitude: Double
  var longitude: Double

  init(latitude: Double, longitude: Double) {
    self.latitude = latitude
    self.longitude = longitude
  }

  init(_ coordinate: CLLocationCoordinate2D) {
    latitude = coordinate.latitude
    longitude = coordinate.longitude
  }

  var coordinate: CLLocationCoordinate2D {
    CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
  }
}

/// In-app Research workspace snapshot — lives on `AppNavigation` so leaving Archie
/// (Home / Pro / drawer destinations) and returning restores the same desk.
/// Cleared only when the process ends (session-only; not UserDefaults).
struct ResearchMapSession {
  /// True after the workspace has written at least once (or hydrated a restore).
  var active = false

  /// Launch-7 CAD source key (`polk_cad`…); nil → header shows “Select county”.
  var countySource: String?

  /// Last idle camera (center / zoom / bearing / pitch). Applied when the map
  /// view is recreated — never overwritten by the default corridor init.
  var camera: ResearchMapView.CameraFocus?

  var basemap: ResearchBasemap = .street
  var showParcels = true
  var terrain3D = false
  var terrainExpanded = false
  var reliefSlider: Double = 0
  var viewHeight: Double = 0.42

  var selectedPropId: String?
  var selectedLatitude: Double?
  var selectedLongitude: Double?

  var sheetPresented = false
  var sheetSnap: ResearchSheetSnap = .peek
  var destination: ResearchDestination = .area
  var propertyDetail: PropertyDetailRow?

  var selectedTool: ResearchMapTool = .hand
  var measurePoints: [ResearchSessionCoord] = []
  var measureRedoStack: [ResearchSessionCoord] = []
  var drawPolygon: [ResearchSessionCoord] = []
  var distanceUnit: ResearchDistanceUnit = .feet
  var areaUnit: ResearchAreaUnit = .acres
  var savedFrameId: String?
}
