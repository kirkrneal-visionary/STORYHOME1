import CoreLocation
import MapLibre
import SwiftUI
import UIKit

enum ResearchBasemap: String, CaseIterable, Identifiable {
  case street
  case satellite
  case imageryLabels

  var id: String { rawValue }

  var label: String {
    switch self {
    case .street: return "Map"
    case .satellite: return "Imagery"
    case .imageryLabels: return "Hybrid"
    }
  }
}

/// MapLibre Native research canvas (not a WKWebView).
/// Loads bundled `launch7-m1.style.json` pointing at real Story Home tile APIs.
struct ResearchMapView: UIViewRepresentable {
  var onParcelPicked: (ParcelPick) -> Void
  var cameraFocus: CameraFocus?
  var selectedPropId: String?
  var basemap: ResearchBasemap
  var showParcels: Bool
  var terrain3D: Bool
  var locateRequestID: Int

  struct ParcelPick {
    let propId: String
    let latitude: Double
    let longitude: Double
  }

  struct CameraFocus: Equatable {
    let latitude: Double
    let longitude: Double
    let zoom: Double
  }

  func makeCoordinator() -> Coordinator {
    Coordinator(onParcelPicked: onParcelPicked)
  }

  func makeUIView(context: Context) -> MLNMapView {
    let map = MLNMapView(frame: .zero)
    map.delegate = context.coordinator
    map.showsUserLocation = false
    // East Texas desk — approximate launch-7 corridor center.
    map.setCenter(
      CLLocationCoordinate2D(latitude: 30.85, longitude: -94.95),
      zoomLevel: 10,
      animated: false
    )
    if let styleURL = Bundle.main.url(
      forResource: "launch7-m1.style",
      withExtension: "json"
    ) {
      map.styleURL = styleURL
    }
    context.coordinator.mapView = map
    // MapLibre Native 6.x: singleTapGestureRecognizer is not public.
    // Fall-through tap after built-in annotation/zoom taps fail (MapLibre docs).
    let tap = UITapGestureRecognizer(
      target: context.coordinator,
      action: #selector(Coordinator.handleTap(_:))
    )
    for recognizer in map.gestureRecognizers ?? [] where recognizer is UITapGestureRecognizer {
      tap.require(toFail: recognizer)
    }
    map.addGestureRecognizer(tap)
    return map
  }

  func updateUIView(_ map: MLNMapView, context: Context) {
    context.coordinator.onParcelPicked = onParcelPicked
    context.coordinator.applyBasemap(basemap)
    context.coordinator.applyParcelsVisible(showParcels)
    context.coordinator.applySelection(selectedPropId)
    context.coordinator.applyTerrain3D(terrain3D)

    if let focus = cameraFocus, focus != context.coordinator.lastFocus {
      context.coordinator.lastFocus = focus
      map.setCenter(
        CLLocationCoordinate2D(latitude: focus.latitude, longitude: focus.longitude),
        zoomLevel: focus.zoom,
        animated: true
      )
    }

    if locateRequestID != context.coordinator.lastLocateRequestID {
      context.coordinator.lastLocateRequestID = locateRequestID
      context.coordinator.locateUser()
    }
  }

  final class Coordinator: NSObject, MLNMapViewDelegate, CLLocationManagerDelegate {
    var onParcelPicked: (ParcelPick) -> Void
    weak var mapView: MLNMapView?
    var lastFocus: CameraFocus?
    var lastLocateRequestID = 0
    var styleReady = false
    private var pendingBasemap: ResearchBasemap = .street
    private var pendingParcels = true
    private var pendingSelection: String?
    private var pendingTerrain3D = false
    private lazy var locationManager: CLLocationManager = {
      let manager = CLLocationManager()
      manager.delegate = self
      manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
      return manager
    }()

    init(onParcelPicked: @escaping (ParcelPick) -> Void) {
      self.onParcelPicked = onParcelPicked
    }

    func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
      styleReady = true
      applyBasemap(pendingBasemap)
      applyParcelsVisible(pendingParcels)
      applySelection(pendingSelection)
      applyTerrain3D(pendingTerrain3D)
    }

    func applyBasemap(_ mode: ResearchBasemap) {
      pendingBasemap = mode
      guard let style = mapView?.style, styleReady else { return }
      let imageryOn = mode != .street
      let roadsOn = mode != .satellite
      setVisibility(style, layerIds: ["imagery"], visible: imageryOn)
      setVisibility(
        style,
        layerIds: [
          "launch7-water",
          "launch7-landcover",
          "launch7-streets-road-casing",
          "launch7-streets-road",
          "launch7-boundary",
          "launch7-place-label",
        ],
        visible: roadsOn || mode == .street
      )
      // Hybrid keeps labels + roads over imagery; Imagery dims road casing via visibility only.
      // Line opacity expressions can differ by MapLibre Native revision — keep visibility toggles.
      _ = mode
    }

    func applyParcelsVisible(_ visible: Bool) {
      pendingParcels = visible
      guard let style = mapView?.style, styleReady else { return }
      setVisibility(style, layerIds: ["parcels-line", "parcels-hit", "parcels-selected"], visible: visible)
    }

    func applySelection(_ propId: String?) {
      pendingSelection = propId
      guard let style = mapView?.style, styleReady else { return }
      guard let layer = style.layer(withIdentifier: "parcels-selected") as? MLNLineStyleLayer else {
        return
      }
      // Premium border highlight only — no translucent fill wash.
      let id = propId ?? ""
      layer.predicate = NSPredicate(format: "prop_id == %@", id)
    }

    func applyTerrain3D(_ on: Bool) {
      pendingTerrain3D = on
      guard let map = mapView, styleReady else { return }
      map.isPitchEnabled = on
      if on {
        enableTerrainIfPossible(on: map)
        if map.camera.pitch < 40 {
          let camera = map.camera
          camera.pitch = 54
          map.setCamera(camera, animated: true)
        }
      } else {
        disableTerrainIfPossible(on: map)
        if map.camera.pitch > 2 {
          let camera = map.camera
          camera.pitch = 0
          map.setCamera(camera, animated: true)
        }
      }
    }

    /// MapLibre Native terrain API surface can differ by SPM revision — pitch always works.
    /// DEM source `story-lidar-dem` is in the bundled style for a Mac-side `MLNTerrain` wire-up.
    private func enableTerrainIfPossible(on map: MLNMapView) {
      // Intentionally soft: hard SPM symbol names vary. Pitch tilt is the reliable 3D cue
      // in this PR. Mac verify should wire `style.terrain = MLNTerrain(sourceIdentifier:)`
      // against the bundled `story-lidar-dem` raster-dem source when the SDK symbols resolve.
      _ = map.style
    }

    private func disableTerrainIfPossible(on map: MLNMapView) {
      guard let style = map.style else { return }
      let sel = NSSelectorFromString("setTerrain:")
      guard style.responds(to: sel) else { return }
      style.perform(sel, with: nil)
    }

    private func setVisibility(_ style: MLNStyle, layerIds: [String], visible: Bool) {
      for id in layerIds {
        style.layer(withIdentifier: id)?.isVisible = visible
      }
    }

    func locateUser() {
      switch locationManager.authorizationStatus {
      case .authorizedAlways, .authorizedWhenInUse:
        locationManager.requestLocation()
      case .notDetermined:
        locationManager.requestWhenInUseAuthorization()
      default:
        break
      }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
      if manager.authorizationStatus == .authorizedWhenInUse
        || manager.authorizationStatus == .authorizedAlways
      {
        manager.requestLocation()
      }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
      guard let loc = locations.last, let map = mapView else { return }
      map.setCenter(
        loc.coordinate,
        zoomLevel: max(map.zoomLevel, 14),
        animated: true
      )
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
      // Locate is best-effort; sheet/status elsewhere can show messaging later.
      _ = error
    }

    @objc func handleTap(_ gesture: UITapGestureRecognizer) {
      guard let map = mapView else { return }
      let point = gesture.location(in: map)
      let features = map.visibleFeatures(
        at: point,
        styleLayerIdentifiers: ["parcels-hit", "parcels-line"]
      )
      guard let feature = features.first else { return }
      let propId =
        (feature.attribute(forKey: "prop_id") as? String)
        ?? (feature.attribute(forKey: "propId") as? String)
        ?? (feature.attribute(forKey: "id") as? String)
      guard let propId, !propId.isEmpty else { return }
      let coord = map.convert(point, toCoordinateFrom: map)
      onParcelPicked(
        ParcelPick(propId: propId, latitude: coord.latitude, longitude: coord.longitude)
      )
    }
  }
}
