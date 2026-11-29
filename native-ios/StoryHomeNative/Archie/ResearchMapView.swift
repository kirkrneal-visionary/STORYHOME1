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

enum ResearchMapLoadState: Equatable {
  case loading
  case ready
  case failed(String)
}

/// MapLibre Native research canvas (not a WKWebView).
/// Loads bundled `launch7-m1.style.json` pointing at real Story Home tile APIs
/// plus Esri World_Terrain_Base underlay (same void-fill approach as web).
struct ResearchMapView: UIViewRepresentable {
  var onParcelPicked: (ParcelPick) -> Void
  var cameraFocus: CameraFocus?
  var selectedPropId: String?
  var basemap: ResearchBasemap
  var showParcels: Bool
  var terrain3D: Bool
  /// Presentation-only DEM exaggeration (web Relief). 1 = natural, ~2.2 = enhanced.
  var reliefExaggeration: Double
  /// Presentation-only camera vs land (web View height). 0 = low skim, 1 = high look.
  var viewHeight: Double
  var locateRequestID: Int
  var styleReloadID: Int
  /// When false, UIKit map stops eating taps (account drawer reveal strip).
  var mapInteractionsEnabled: Bool = true
  var onLoadStateChange: ((ResearchMapLoadState) -> Void)?
  /// True when DEM mesh (`setTerrain`) wired; false means pitch-only presentation.
  var onTerrainMeshChange: ((Bool) -> Void)?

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
    Coordinator(
      onParcelPicked: onParcelPicked,
      onLoadStateChange: onLoadStateChange,
      onTerrainMeshChange: onTerrainMeshChange
    )
  }

  func makeUIView(context: Context) -> MLNMapView {
    let map = MLNMapView(frame: .zero)
    map.delegate = context.coordinator
    map.showsUserLocation = false
    map.logoView.isHidden = false
    map.attributionButton.isHidden = false
    // East Texas desk — approximate launch-7 corridor center.
    map.setCenter(
      CLLocationCoordinate2D(latitude: 30.85, longitude: -94.95),
      zoomLevel: 10,
      animated: false
    )
    context.coordinator.mapView = map
    context.coordinator.loadBundledStyle(on: map)
    // MapLibre Native 6.x: singleTapGestureRecognizer is not public.
    let tap = UITapGestureRecognizer(
      target: context.coordinator,
      action: #selector(Coordinator.handleTap(_:))
    )
    for recognizer in map.gestureRecognizers ?? [] where recognizer is UITapGestureRecognizer {
      tap.require(toFail: recognizer)
    }
    map.addGestureRecognizer(tap)
    context.coordinator.publishLoadState(.loading)
    return map
  }

  func updateUIView(_ map: MLNMapView, context: Context) {
    context.coordinator.onParcelPicked = onParcelPicked
    context.coordinator.onLoadStateChange = onLoadStateChange
    context.coordinator.onTerrainMeshChange = onTerrainMeshChange
    map.isUserInteractionEnabled = mapInteractionsEnabled
    context.coordinator.applyBasemap(basemap)
    context.coordinator.applyParcelsVisible(showParcels)
    context.coordinator.applySelection(selectedPropId)
    context.coordinator.applyTerrain3D(
      terrain3D,
      exaggeration: reliefExaggeration,
      viewHeight: viewHeight
    )

    if styleReloadID != context.coordinator.lastStyleReloadID {
      context.coordinator.lastStyleReloadID = styleReloadID
      context.coordinator.reloadStyle(on: map)
    }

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
    var onLoadStateChange: ((ResearchMapLoadState) -> Void)?
    var onTerrainMeshChange: ((Bool) -> Void)?
    weak var mapView: MLNMapView?
    var lastFocus: CameraFocus?
    var lastLocateRequestID = 0
    var lastStyleReloadID = 0
    var styleReady = false
    private var pendingBasemap: ResearchBasemap = .street
    private var pendingParcels = true
    private var pendingSelection: String?
    private var pendingTerrain3D = false
    private var pendingExaggeration = 1.0
    private var pendingViewHeight = 0.42
    /// Zoom when 3D was enabled — View height adjusts relative to this (web viewHeightAdjust).
    private var terrainBaseZoom: Double?
    private var terrainMeshWired = false
    private var firstTerrainEnable = true
    private var loadWatch: Timer?
    private lazy var locationManager: CLLocationManager = {
      let manager = CLLocationManager()
      manager.delegate = self
      manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
      return manager
    }()

    init(
      onParcelPicked: @escaping (ParcelPick) -> Void,
      onLoadStateChange: ((ResearchMapLoadState) -> Void)?,
      onTerrainMeshChange: ((Bool) -> Void)?
    ) {
      self.onParcelPicked = onParcelPicked
      self.onLoadStateChange = onLoadStateChange
      self.onTerrainMeshChange = onTerrainMeshChange
    }

    func loadBundledStyle(on map: MLNMapView) {
      styleReady = false
      publishLoadState(.loading)
      if let styleURL = Bundle.main.url(
        forResource: "launch7-m1.style",
        withExtension: "json"
      ) {
        map.styleURL = styleURL
      } else {
        publishLoadState(.failed("Map style file missing from the app bundle."))
      }
      watchForLoadTimeout()
    }

    func reloadStyle(on map: MLNMapView) {
      loadBundledStyle(on: map)
    }

    private func watchForLoadTimeout() {
      loadWatch?.invalidate()
      loadWatch = Timer.scheduledTimer(withTimeInterval: 12, repeats: false) { [weak self] _ in
        guard let self, !self.styleReady else { return }
        self.publishLoadState(.failed("Map style did not finish loading. Check network and try again."))
      }
    }

    func publishLoadState(_ state: ResearchMapLoadState) {
      DispatchQueue.main.async {
        self.onLoadStateChange?(state)
      }
    }

    func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
      styleReady = true
      loadWatch?.invalidate()
      applyBasemap(pendingBasemap)
      applyParcelsVisible(pendingParcels)
      applySelection(pendingSelection)
      applyTerrain3D(
        pendingTerrain3D,
        exaggeration: pendingExaggeration,
        viewHeight: pendingViewHeight
      )
      publishLoadState(.ready)
    }

    func mapViewDidFailLoadingMap(_ mapView: MLNMapView, withError error: Error) {
      styleReady = false
      loadWatch?.invalidate()
      publishLoadState(.failed(error.localizedDescription))
    }

    func applyBasemap(_ mode: ResearchBasemap) {
      pendingBasemap = mode
      guard let style = mapView?.style, styleReady else { return }
      let imageryOn = mode != .street
      let roadsOn = mode != .satellite
      // Keep Esri underlay on street/hybrid so cold vector ≠ black void.
      setVisibility(style, layerIds: ["streets-raster"], visible: mode == .street)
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
      // On imagery, dim vector fills but keep parcel layers independent.
      if mode == .satellite {
        setVisibility(
          style,
          layerIds: [
            "launch7-water",
            "launch7-landcover",
            "launch7-streets-road-casing",
            "launch7-streets-road",
            "launch7-boundary",
            "launch7-place-label",
            "streets-raster",
          ],
          visible: false
        )
      }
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

    func applyTerrain3D(_ on: Bool, exaggeration: Double, viewHeight: Double) {
      pendingTerrain3D = on
      pendingExaggeration = exaggeration
      pendingViewHeight = viewHeight
      guard let map = mapView, styleReady else { return }
      map.isPitchEnabled = on
      map.isRotateEnabled = on
      if on {
        if terrainBaseZoom == nil {
          terrainBaseZoom = map.zoomLevel
        }
        // Web reliefFor3dApply: first enable stays natural until mesh exists.
        let appliedExaggeration: Double
        if firstTerrainEnable {
          appliedExaggeration = min(exaggeration, 1.0)
        } else {
          appliedExaggeration = exaggeration
        }
        let wired = enableTerrainIfPossible(on: map, exaggeration: appliedExaggeration)
        if wired {
          firstTerrainEnable = false
        }
        publishTerrainMesh(wired)

        // View height → camera pitch only (never land elevation).
        let pitch = cameraPitch(viewHeight: viewHeight)
        if abs(map.camera.pitch - pitch) > 1.5 {
          let camera = map.camera
          camera.pitch = pitch
          map.setCamera(camera, animated: true)
        }

        // View height → zoom nudge from the 3D entry zoom (web viewHeightAdjust).
        let zoomDelta = (0.5 - viewHeight) * 1.1
        let targetZoom = max(8, min(17, (terrainBaseZoom ?? map.zoomLevel) + zoomDelta))
        if abs(map.zoomLevel - targetZoom) > 0.08 {
          map.setCenter(map.centerCoordinate, zoomLevel: targetZoom, animated: true)
        }
      } else {
        disableTerrainIfPossible(on: map)
        publishTerrainMesh(false)
        terrainBaseZoom = nil
        firstTerrainEnable = true
        if map.camera.pitch > 2 {
          let camera = map.camera
          camera.pitch = 0
          map.setCamera(camera, animated: true)
        }
      }
    }

    private func publishTerrainMesh(_ wired: Bool) {
      guard wired != terrainMeshWired else { return }
      terrainMeshWired = wired
      DispatchQueue.main.async {
        self.onTerrainMeshChange?(wired)
      }
    }

    private func cameraPitch(viewHeight: Double) -> CGFloat {
      // Web cameraPitchForPreset("3d", viewHeight): base 54 + pitchDelta.
      let base: Double = 54
      let pitchDelta = (0.5 - viewHeight) * 10
      return CGFloat(min(64, max(22, base + pitchDelta)))
    }

    /// Wire MapLibre Native DEM mesh against bundled `story-lidar-dem`.
    /// Runtime selectors avoid SPM symbol-name drift breaking Linux-authored PRs;
    /// Mac verify must confirm the mesh drapes (not pitch-only).
    @discardableResult
    private func enableTerrainIfPossible(on map: MLNMapView, exaggeration: Double) -> Bool {
      guard let style = map.style else { return false }
      let sourceId = "story-lidar-dem"
      guard style.source(withIdentifier: sourceId) != nil else { return false }

      // MLNTerrain(sourceIdentifier:) via ObjC runtime — same type MapLibre Native ships.
      guard let terrainClass = NSClassFromString("MLNTerrain") as? NSObject.Type else {
        return false
      }
      let allocSel = NSSelectorFromString("alloc")
      let initSel = NSSelectorFromString("initWithSourceIdentifier:")
      guard
        let allocated = terrainClass.perform(allocSel)?.takeUnretainedValue() as? NSObject,
        allocated.responds(to: initSel),
        let terrain = allocated.perform(initSel, with: sourceId)?.takeUnretainedValue() as? NSObject
      else {
        return false
      }

      let exSel = NSSelectorFromString("setExaggeration:")
      if terrain.responds(to: exSel) {
        let expr = NSExpression(forConstantValue: exaggeration)
        terrain.perform(exSel, with: expr)
      }

      let setTerrain = NSSelectorFromString("setTerrain:")
      guard style.responds(to: setTerrain) else { return false }
      style.perform(setTerrain, with: terrain)
      return true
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
