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

struct ResearchMeasureSnapshot: Equatable {
  var points: [CLLocationCoordinate2D]
  var tip: CLLocationCoordinate2D?

  static func == (lhs: ResearchMeasureSnapshot, rhs: ResearchMeasureSnapshot) -> Bool {
    lhs.tip?.latitude == rhs.tip?.latitude
      && lhs.tip?.longitude == rhs.tip?.longitude
      && zip(lhs.points, rhs.points).allSatisfy {
        $0.0.latitude == $0.1.latitude && $0.0.longitude == $0.1.longitude
      }
      && lhs.points.count == rhs.points.count
  }
}

/// MapLibre Native research canvas (not a WKWebView).
/// Loads bundled `launch7-m1.style.json` pointing at real Story Home tile APIs
/// plus Esri World_Terrain_Base underlay (same void-fill approach as web).
/// 3D DEM mesh uses Avaris MapLibre `MLNTerrain` against `story-lidar-dem`.
struct ResearchMapView: UIViewRepresentable {
  var onParcelPicked: (ParcelPick) -> Void
  /// One-shot camera move keyed by `generation`. Re-renders with the same id do nothing.
  var cameraCommand: CameraCommand? = nil
  /// Session restore applied in makeUIView / when style is ready — never flash corridor default over it.
  var restoredCamera: CameraFocus? = nil
  /// Edge padding for bounds fits (header + desk chrome). Desk open/close alone must not re-fit.
  var cameraEdgePadding: UIEdgeInsets = .zero
  /// Selected launch-7 county FIPS (e.g. "48373") — distinct outline; nil = none selected.
  var selectedCountyFips: String? = nil
  var selectedPropId: String?
  var basemap: ResearchBasemap
  var showParcels: Bool
  var terrain3D: Bool
  /// DEM exaggeration (web Relief). 1 = natural, ~2.2 = enhanced.
  var reliefExaggeration: Double
  /// Camera vs land (web View height). 0 = low skim / closer, 1 = high look / farther.
  /// Drives camera distance (zoom) while keeping center + bearing anchored — not pitch-as-height.
  var viewHeight: Double
  var locateRequestID: Int
  var styleReloadID: Int
  /// Bumped to present MapLibre’s required attribution sheet (overflow “Map credits”).
  var creditsRequestID: Int = 0
  /// Top-right compass sits below the workspace bar (safe area + bar + gap).
  var compassTopMargin: CGFloat = 96
  var compassTrailingMargin: CGFloat = 12
  /// When false, UIKit map stops eating taps (account drawer reveal strip).
  var mapInteractionsEnabled: Bool = true
  var activeTool: ResearchMapTool = .hand
  var measurePoints: [CLLocationCoordinate2D] = []
  var measureTip: CLLocationCoordinate2D? = nil
  var drawPolygon: [CLLocationCoordinate2D] = []
  var onLoadStateChange: ((ResearchMapLoadState) -> Void)?
  /// True when DEM mesh (`setTerrain`) wired; false means 3D is camera tilt only (no DEM).
  var onTerrainMeshChange: ((Bool) -> Void)?
  var onCameraIdle: ((CameraFocus) -> Void)?
  var onMeasureTap: ((CLLocationCoordinate2D) -> Void)?
  var onDrawPolygonSealed: (([CLLocationCoordinate2D]) -> Void)?
  var onDrawInProgress: (([CLLocationCoordinate2D]) -> Void)?

  struct ParcelPick {
    let propId: String
    let latitude: Double
    let longitude: Double
  }

  struct CameraFocus: Equatable {
    let latitude: Double
    let longitude: Double
    let zoom: Double
    var bearing: Double = 0
    var pitch: Double = 0

    init(
      latitude: Double,
      longitude: Double,
      zoom: Double,
      bearing: Double = 0,
      pitch: Double = 0
    ) {
      self.latitude = latitude
      self.longitude = longitude
      self.zoom = zoom
      self.bearing = bearing
      self.pitch = pitch
    }
  }

  /// Authoritative camera transition — applied once per `generation`.
  struct CameraCommand: Equatable {
    enum Payload: Equatable {
      case center(CameraFocus)
      case bounds(west: Double, south: Double, east: Double, north: Double)
    }

    let generation: Int
    let payload: Payload
    var animated: Bool = true
  }

  func makeCoordinator() -> Coordinator {
    Coordinator(
      onParcelPicked: onParcelPicked,
      onLoadStateChange: onLoadStateChange,
      onTerrainMeshChange: onTerrainMeshChange,
      onCameraIdle: onCameraIdle,
      onMeasureTap: onMeasureTap,
      onDrawPolygonSealed: onDrawPolygonSealed,
      onDrawInProgress: onDrawInProgress
    )
  }

  func makeUIView(context: Context) -> MLNMapView {
    let map = MLNMapView(frame: .zero)
    map.delegate = context.coordinator
    map.showsUserLocation = false
    // Credits live in overflow “Map credits” (same MapLibre sheet) so the
    // bottom i / logo do not fight MAP|TOOLS|DESK or the home indicator.
    map.logoView.isHidden = true
    map.attributionButton.isHidden = true
    map.compassViewPosition = .topRight
    map.compassViewMargins = CGPoint(x: compassTrailingMargin, y: compassTopMargin)
    // Match web Google launch-7 ceiling (MAP_GOOGLE_PRECISION_MAX_ZOOM = 20).
    // Beyond source maxzoom MapLibre overscales last good tiles instead of
    // requesting empty z21+ → cream/white void.
    map.maximumZoomLevel = 20
    // Global country context on the Esri underlay / OpenFreeMap planet overlays.
    map.minimumZoomLevel = 1.5
    // Prefetch neighbors so close zoom fills faster / fewer white flashes.
    map.prefetchesTiles = true
    // Prefer dark void over cream background flash while tiles settle.
    map.backgroundColor = UIColor(red: 11 / 255, green: 13 / 255, blue: 17 / 255, alpha: 1)
    if let restore = restoredCamera {
      // Restore first — do not paint the corridor default over session camera.
      context.coordinator.applyCamera(restore, on: map, animated: false)
      context.coordinator.lastFocus = restore
      context.coordinator.appliedRestoredCamera = true
      context.coordinator.pendingRestoredCamera = nil
    } else {
      // East Texas desk — approximate launch-7 corridor center (cold start only).
      map.setCenter(
        CLLocationCoordinate2D(latitude: 30.85, longitude: -94.95),
        zoomLevel: 8.2,
        animated: false
      )
      context.coordinator.pendingRestoredCamera = restoredCamera
    }
    context.coordinator.mapView = map
    context.coordinator.loadBundledStyle(on: map)
    context.coordinator.installGestures(on: map)
    context.coordinator.publishLoadState(.loading)
    return map
  }

  func updateUIView(_ map: MLNMapView, context: Context) {
    context.coordinator.onParcelPicked = onParcelPicked
    context.coordinator.onLoadStateChange = onLoadStateChange
    context.coordinator.onTerrainMeshChange = onTerrainMeshChange
    context.coordinator.onCameraIdle = onCameraIdle
    context.coordinator.onMeasureTap = onMeasureTap
    context.coordinator.onDrawPolygonSealed = onDrawPolygonSealed
    context.coordinator.onDrawInProgress = onDrawInProgress
    map.isUserInteractionEnabled = mapInteractionsEnabled
    map.compassViewMargins = CGPoint(x: compassTrailingMargin, y: compassTopMargin)
    context.coordinator.cameraEdgePadding = cameraEdgePadding
    // Basemap / parcels / overlays — never re-fit camera.
    context.coordinator.applyBasemap(basemap)
    context.coordinator.applyParcelsVisible(showParcels)
    context.coordinator.applySelectedCounty(selectedCountyFips)
    context.coordinator.applySelection(selectedPropId)
    context.coordinator.applyTool(activeTool)
    context.coordinator.applyMeasure(points: measurePoints, tip: measureTip)
    context.coordinator.applyDrawPolygon(drawPolygon)
    context.coordinator.applyTerrain3D(
      terrain3D,
      exaggeration: reliefExaggeration,
      viewHeight: viewHeight
    )

    if styleReloadID != context.coordinator.lastStyleReloadID {
      context.coordinator.lastStyleReloadID = styleReloadID
      context.coordinator.reloadStyle(on: map)
    }

    // Late restore if makeUIView ran before session hydrate finished.
    if let restore = restoredCamera, !context.coordinator.appliedRestoredCamera {
      context.coordinator.applyCamera(restore, on: map, animated: false)
      context.coordinator.lastFocus = restore
      context.coordinator.appliedRestoredCamera = true
      context.coordinator.pendingRestoredCamera = nil
    }

    // One authoritative transition per generation — desk open, style paint, or
    // floating-point idle drift must not re-fly the last county center.
    if let command = cameraCommand,
      command.generation != context.coordinator.lastCameraGeneration
    {
      context.coordinator.applyCameraCommand(command, on: map)
    }

    if locateRequestID != context.coordinator.lastLocateRequestID {
      context.coordinator.lastLocateRequestID = locateRequestID
      context.coordinator.locateUser()
    }

    if creditsRequestID != context.coordinator.lastCreditsRequestID {
      context.coordinator.lastCreditsRequestID = creditsRequestID
      context.coordinator.showMapCredits()
    }
  }

  final class Coordinator: NSObject, MLNMapViewDelegate, CLLocationManagerDelegate, UIGestureRecognizerDelegate {
    var onParcelPicked: (ParcelPick) -> Void
    var onLoadStateChange: ((ResearchMapLoadState) -> Void)?
    var onTerrainMeshChange: ((Bool) -> Void)?
    var onCameraIdle: ((CameraFocus) -> Void)?
    var onMeasureTap: ((CLLocationCoordinate2D) -> Void)?
    var onDrawPolygonSealed: (([CLLocationCoordinate2D]) -> Void)?
    var onDrawInProgress: (([CLLocationCoordinate2D]) -> Void)?
    weak var mapView: MLNMapView?
    var lastFocus: CameraFocus?
    var lastLocateRequestID = 0
    var lastCreditsRequestID = 0
    var lastStyleReloadID = 0
    /// Last applied CameraCommand.generation — same id never re-flies.
    var lastCameraGeneration = 0
    /// Generation currently animating; user pan invalidates so stale settle is ignored.
    var activeCameraGeneration = 0
    var cameraEdgePadding: UIEdgeInsets = .zero
    var styleReady = false
    var pendingRestoredCamera: CameraFocus?
    var appliedRestoredCamera = false
    private var pendingBasemap: ResearchBasemap = .street
    private var pendingParcels = true
    private var pendingSelection: String?
    private var pendingSelectedCountyFips: String?
    private var pendingTerrain3D = false
    private var pendingExaggeration = 1.0
    private var pendingViewHeight = 0.42
    private var pendingTool: ResearchMapTool = .hand
    private var pendingMeasure = ResearchMeasureSnapshot(points: [], tip: nil)
    private var pendingDraw: [CLLocationCoordinate2D] = []
    private var terrainMeshWired = false
    private var firstTerrainEnable = true
    private var suppressCameraIdle = false
    private var userInterruptedCamera = false
    /// Last terrain on/off applied to the map — skip redundant setTerrain rebinds.
    private var appliedTerrainOn: Bool?
    /// Last DEM exaggeration sent to the bridge (skip rebind when unchanged).
    private var appliedExaggeration: Double?
    /// Last View height that drove a camera distance update.
    private var appliedViewHeight: Double?
    /// Zoom at View height = 0.5 (neutral). Slider moves are distance deltas from this anchor.
    private var viewHeightAnchorZoom: Double?
    private var suppressCameraIdleWorkItem: DispatchWorkItem?
    private var loadWatch: Timer?
    private var tapRecognizer: UITapGestureRecognizer?
    private var drawPan: UIPanGestureRecognizer?
    private var userCameraInterruptRecognizers: [UIGestureRecognizer] = []
    private var drawStroke: [CLLocationCoordinate2D] = []
    private var drawing = false
    private lazy var locationManager: CLLocationManager = {
      let manager = CLLocationManager()
      manager.delegate = self
      manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
      return manager
    }()

    private let measureSourceId = "shi-measure"
    private let measureLineId = "shi-measure-line"
    private let measurePointsId = "shi-measure-points"
    private let drawSourceId = "shi-freehand"
    private let drawFillId = "shi-freehand-fill"
    private let drawLineId = "shi-freehand-line"
    private let demSourceId = "story-lidar-dem"
    private let hillshadeId = "story-dem-hillshade"
    private let adminSourceId = "admin-boundaries"
    private let countyLabelSourceId = "launch7-county-labels"
    private let placeSourceId = "launch7-places"
    private let worldSourceId = "world-overlays"
    private let countyCasingId = "admin-county-casing"
    private let countyLineId = "admin-county-line"
    private let countySelectedId = "admin-county-selected"
    private let countyLabelId = "admin-county-label"
    private let placeLabelDeskId = "launch7-place-label-desk"
    private let placeLabelImageryId = "launch7-place-label-imagery"
    private let worldCountryCasingId = "world-country-casing"
    private let worldCountryLineId = "world-country-line"
    private let worldStateCasingId = "world-state-casing"
    private let worldStateLineId = "world-state-line"
    private let worldCountryLabelId = "world-country-label"
    private let worldStateLabelId = "world-state-label"

    init(
      onParcelPicked: @escaping (ParcelPick) -> Void,
      onLoadStateChange: ((ResearchMapLoadState) -> Void)?,
      onTerrainMeshChange: ((Bool) -> Void)?,
      onCameraIdle: ((CameraFocus) -> Void)?,
      onMeasureTap: ((CLLocationCoordinate2D) -> Void)?,
      onDrawPolygonSealed: (([CLLocationCoordinate2D]) -> Void)?,
      onDrawInProgress: (([CLLocationCoordinate2D]) -> Void)?
    ) {
      self.onParcelPicked = onParcelPicked
      self.onLoadStateChange = onLoadStateChange
      self.onTerrainMeshChange = onTerrainMeshChange
      self.onCameraIdle = onCameraIdle
      self.onMeasureTap = onMeasureTap
      self.onDrawPolygonSealed = onDrawPolygonSealed
      self.onDrawInProgress = onDrawInProgress
    }

    func applyCamera(_ focus: CameraFocus, on map: MLNMapView, animated: Bool) {
      userInterruptedCamera = false
      beginSuppressCameraIdle()
      // Single setCamera — avoid setCenter + setCamera double jump.
      let camera = map.camera
      camera.centerCoordinate = CLLocationCoordinate2D(
        latitude: focus.latitude,
        longitude: focus.longitude
      )
      camera.heading = focus.bearing
      camera.pitch = CGFloat(focus.pitch)
      // altitude≈nil → MapLibre keeps altitude from zoomLevel via setCenter path:
      map.setCenter(
        camera.centerCoordinate,
        zoomLevel: focus.zoom,
        direction: focus.bearing,
        animated: false
      )
      let pitched = map.camera
      pitched.pitch = CGFloat(focus.pitch)
      map.setCamera(pitched, animated: animated)
      // Re-anchor View height so a later slider drag does not fight this fly-to.
      if pendingTerrain3D {
        viewHeightAnchorZoom = focus.zoom - Self.viewHeightZoomDelta(pendingViewHeight)
      }
      lastFocus = focus
      endSuppressCameraIdle(after: animated ? 0.55 : 0.05)
    }

    func applyCameraCommand(_ command: CameraCommand, on map: MLNMapView) {
      lastCameraGeneration = command.generation
      activeCameraGeneration = command.generation
      userInterruptedCamera = false

      switch command.payload {
      case .center(let focus):
        applyCamera(focus, on: map, animated: command.animated)
      case .bounds(let west, let south, let east, let north):
        beginSuppressCameraIdle()
        let sw = CLLocationCoordinate2D(latitude: south, longitude: west)
        let ne = CLLocationCoordinate2D(latitude: north, longitude: east)
        let bounds = MLNCoordinateBounds(sw: sw, ne: ne)
        let pad = cameraEdgePadding
        var cam = map.cameraThatFitsCoordinateBounds(bounds, edgePadding: pad)
        // Preserve heading/pitch from the desk — only frame the county.
        cam.heading = map.direction
        cam.pitch = map.camera.pitch
        map.setCamera(cam, animated: command.animated)
        let focus = CameraFocus(
          latitude: map.centerCoordinate.latitude,
          longitude: map.centerCoordinate.longitude,
          zoom: map.zoomLevel,
          bearing: map.direction,
          pitch: Double(map.camera.pitch)
        )
        lastFocus = focus
        if pendingTerrain3D {
          viewHeightAnchorZoom = focus.zoom - Self.viewHeightZoomDelta(pendingViewHeight)
        }
        endSuppressCameraIdle(after: command.animated ? 0.7 : 0.05)
      }
    }

    private func beginSuppressCameraIdle() {
      suppressCameraIdleWorkItem?.cancel()
      suppressCameraIdle = true
    }

    private func endSuppressCameraIdle(after delay: TimeInterval) {
      suppressCameraIdleWorkItem?.cancel()
      let generation = activeCameraGeneration
      let work = DispatchWorkItem { [weak self] in
        guard let self else { return }
        // Stale callback after user pan / newer command — ignore.
        if self.userInterruptedCamera || self.activeCameraGeneration != generation {
          self.suppressCameraIdle = false
          return
        }
        self.suppressCameraIdle = false
        self.activeCameraGeneration = 0
        if let map = self.mapView {
          let focus = CameraFocus(
            latitude: map.centerCoordinate.latitude,
            longitude: map.centerCoordinate.longitude,
            zoom: map.zoomLevel,
            bearing: map.direction,
            pitch: Double(map.camera.pitch)
          )
          self.lastFocus = focus
          self.onCameraIdle?(focus)
        }
      }
      suppressCameraIdleWorkItem = work
      DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
    }

    func showMapCredits() {
      guard let map = mapView else { return }
      map.showAttribution(map)
    }

    func mapView(_ mapView: MLNMapView, regionDidChangeAnimated animated: Bool) {
      guard !suppressCameraIdle else { return }
      // User pan/zoom/rotate — re-anchor View height distance so the next slider
      // move is relative to where they left the desk (never compounds mid-drag).
      if pendingTerrain3D {
        viewHeightAnchorZoom = mapView.zoomLevel - Self.viewHeightZoomDelta(pendingViewHeight)
      }
      let focus = CameraFocus(
        latitude: mapView.centerCoordinate.latitude,
        longitude: mapView.centerCoordinate.longitude,
        zoom: mapView.zoomLevel,
        bearing: mapView.direction,
        pitch: Double(mapView.camera.pitch)
      )
      lastFocus = focus
      onCameraIdle?(focus)
    }

    func installGestures(on map: MLNMapView) {
      let tap = UITapGestureRecognizer(target: self, action: #selector(handleTap(_:)))
      for recognizer in map.gestureRecognizers ?? [] where recognizer is UITapGestureRecognizer {
        tap.require(toFail: recognizer)
      }
      map.addGestureRecognizer(tap)
      tapRecognizer = tap

      let pan = UIPanGestureRecognizer(target: self, action: #selector(handleDrawPan(_:)))
      pan.maximumNumberOfTouches = 1
      pan.delegate = self
      pan.isEnabled = false
      map.addGestureRecognizer(pan)
      drawPan = pan

      // User pan/pinch during a county fly wins — cancel pending settle callbacks.
      userCameraInterruptRecognizers.forEach { map.removeGestureRecognizer($0) }
      userCameraInterruptRecognizers.removeAll()
      for existing in map.gestureRecognizers ?? [] {
        if existing is UIPanGestureRecognizer || existing is UIPinchGestureRecognizer {
          existing.addTarget(self, action: #selector(handleUserCameraInterrupt(_:)))
          userCameraInterruptRecognizers.append(existing)
        }
      }
    }

    @objc private func handleUserCameraInterrupt(_ gesture: UIGestureRecognizer) {
      guard gesture.state == .began || gesture.state == .changed else { return }
      guard activeCameraGeneration != 0, !userInterruptedCamera else { return }
      userInterruptedCamera = true
      activeCameraGeneration = 0
      suppressCameraIdleWorkItem?.cancel()
      suppressCameraIdle = false
      // Freeze at the interrupted pose so a late setCamera settle cannot yank back.
      if let map = mapView {
        map.setCamera(map.camera, animated: false)
        let focus = CameraFocus(
          latitude: map.centerCoordinate.latitude,
          longitude: map.centerCoordinate.longitude,
          zoom: map.zoomLevel,
          bearing: map.direction,
          pitch: Double(map.camera.pitch)
        )
        lastFocus = focus
        onCameraIdle?(focus)
      }
    }

    func loadBundledStyle(on map: MLNMapView) {
      styleReady = false
      // Style reload drops DEM mesh — force a fresh setTerrain / 3D camera pass.
      terrainMeshWired = false
      appliedTerrainOn = nil
      appliedExaggeration = nil
      appliedViewHeight = nil
      // Keep viewHeightAnchorZoom so restore doesn't yank the desk after reload.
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
      // Restore overlays after style load — do not re-fit camera.
      ensureOverlayLayers(style: style)
      applyBasemap(pendingBasemap)
      applyParcelsVisible(pendingParcels)
      applySelectedCounty(pendingSelectedCountyFips)
      applySelection(pendingSelection)
      applyTool(pendingTool)
      applyMeasure(points: pendingMeasure.points, tip: pendingMeasure.tip)
      applyDrawPolygon(pendingDraw)
      applyTerrain3D(
        pendingTerrain3D,
        exaggeration: pendingExaggeration,
        viewHeight: pendingViewHeight
      )
      if let restore = pendingRestoredCamera, !appliedRestoredCamera {
        applyCamera(restore, on: mapView, animated: false)
        lastFocus = restore
        appliedRestoredCamera = true
        pendingRestoredCamera = nil
      }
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
      let hybrid = mode == .imageryLabels
      let street = mode == .street
      // Keep Esri underlay on street/hybrid so cold vector ≠ black void.
      setVisibility(style, layerIds: ["streets-raster"], visible: street)
      setVisibility(style, layerIds: ["imagery"], visible: imageryOn)
      // Footprint vectors on Map + Hybrid; pure Imagery drops road fills.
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
        visible: street || hybrid
      )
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
      // CAD county outlines + names — always on Map and Imagery (independent of parcels).
      setVisibility(
        style,
        layerIds: [countyCasingId, countyLineId, countySelectedId, countyLabelId],
        visible: true
      )
      paintCountyInk(style: style, imagery: imageryOn)
      // City seats: desk ink on streets; imagery ink on photo modes.
      setVisibility(style, layerIds: [placeLabelDeskId], visible: street)
      setVisibility(style, layerIds: [placeLabelImageryId], visible: imageryOn)
      // Zoom ladder: country/state context from OpenFreeMap planet (worldwide ≠ CAD).
      setVisibility(
        style,
        layerIds: [
          worldCountryCasingId,
          worldCountryLineId,
          worldStateCasingId,
          worldStateLineId,
          worldCountryLabelId,
          worldStateLabelId,
        ],
        visible: true
      )
      paintWorldInk(style: style, imagery: imageryOn)
      // Web: hillshade wash only when not photo basemap.
      if let hill = style.layer(withIdentifier: hillshadeId) {
        hill.isVisible = pendingTerrain3D && mode != .satellite
      }
    }

    func applyParcelsVisible(_ visible: Bool) {
      pendingParcels = visible
      guard let style = mapView?.style, styleReady else { return }
      // Parcels = CAD lot lines only — county outlines stay independent.
      setVisibility(style, layerIds: ["parcels-line", "parcels-hit", "parcels-selected"], visible: visible)
    }

    func applySelectedCounty(_ fips: String?) {
      pendingSelectedCountyFips = fips
      guard let style = mapView?.style, styleReady else { return }
      guard let layer = style.layer(withIdentifier: countySelectedId) as? MLNLineStyleLayer else {
        return
      }
      let id = fips ?? ""
      layer.predicate = NSPredicate(format: "geoid == %@ AND kind == %@", id, "county")
      layer.isVisible = !id.isEmpty
      // Selected county label slightly larger — predicate on label layer optional.
      if let label = style.layer(withIdentifier: countyLabelId) as? MLNSymbolStyleLayer {
        label.isVisible = true
      }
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

    func applyTool(_ tool: ResearchMapTool) {
      pendingTool = tool
      guard let map = mapView else { return }
      let measuring = tool == .measure
      let drawingTool = tool == .draw
      drawPan?.isEnabled = drawingTool
      // One-finger pan owned by draw; pinch zoom stays on.
      map.isScrollEnabled = !drawingTool
      if !pendingTerrain3D {
        map.isRotateEnabled = false
        map.isPitchEnabled = false
      }
      if !drawingTool {
        drawing = false
        drawStroke = []
      }
      _ = measuring
    }

    func applyMeasure(points: [CLLocationCoordinate2D], tip: CLLocationCoordinate2D?) {
      pendingMeasure = ResearchMeasureSnapshot(points: points, tip: tip)
      guard let style = mapView?.style, styleReady else { return }
      ensureOverlayLayers(style: style)
      var coords = points
      if let tip, !points.isEmpty {
        coords.append(tip)
      }

      // Geometry only — do not fitBounds / setCenter / setCamera on vertex changes.
      if let source = style.source(withIdentifier: measureSourceId) as? MLNShapeSource {
        if coords.count >= 2 {
          var line = coords
          source.shape = MLNPolyline(coordinates: &line, count: UInt(line.count))
        } else {
          source.shape = nil
        }
      }

      if let pts = style.source(withIdentifier: "\(measureSourceId)-pts") as? MLNShapeSource {
        if points.isEmpty {
          pts.shape = nil
        } else {
          var coords = points
          pts.shape = MLNPointCollection(coordinates: &coords, count: UInt(coords.count))
        }
      }
    }

    func applyDrawPolygon(_ points: [CLLocationCoordinate2D]) {
      pendingDraw = points
      guard styleReady else { return }
      renderDrawStroke(points, sealed: points.count >= 3)
    }

    func applyTerrain3D(_ on: Bool, exaggeration: Double, viewHeight: Double) {
      pendingTerrain3D = on
      pendingExaggeration = exaggeration
      pendingViewHeight = viewHeight
      guard let map = mapView, styleReady else { return }

      let terrainToggled = appliedTerrainOn != on
      let exaggerationChanged =
        appliedExaggeration.map { abs($0 - exaggeration) > 0.01 } ?? true
      let viewHeightChanged =
        appliedViewHeight.map { abs($0 - viewHeight) > 0.002 } ?? true

      map.isPitchEnabled = on
      map.isRotateEnabled = on

      if on {
        // Web reliefFor3dApply: first enable stays natural until mesh exists.
        let targetExaggeration: Double =
          firstTerrainEnable ? min(exaggeration, 1.0) : exaggeration

        // CRITICAL: do not rebind setTerrain on every SwiftUI update / slider tick.
        // Re-applying DEM mesh mid-drag was the main perspective jump.
        // Retry an unwired mesh only until the first attempt for this exaggeration
        // (appliedExaggeration == nil), not on every unrelated state churn.
        let needsMeshBind =
          terrainToggled
          || exaggerationChanged
          || (!terrainMeshWired && appliedExaggeration == nil)
        if needsMeshBind {
          let wired = enableTerrainIfPossible(on: map, exaggeration: targetExaggeration)
          if wired {
            firstTerrainEnable = false
          }
          publishTerrainMesh(wired)
          applyHillshade(
            visible: pendingBasemap != .satellite,
            exaggeration: targetExaggeration
          )
          appliedExaggeration = targetExaggeration
        }

        if terrainToggled {
          // Entering 3D: real camera pitch (not faked as terrain). Capture distance anchor.
          ensureViewHeightAnchor(on: map, viewHeight: viewHeight)
          applyEnter3DCamera(on: map, viewHeight: viewHeight)
        } else if viewHeightChanged {
          // View height = camera distance only; center + bearing stay put.
          ensureViewHeightAnchor(on: map, viewHeight: appliedViewHeight ?? viewHeight)
          applyViewHeightDistance(on: map, viewHeight: viewHeight)
        }

        appliedTerrainOn = true
        appliedViewHeight = viewHeight
      } else {
        if appliedTerrainOn != false {
          disableTerrainIfPossible(on: map)
          publishTerrainMesh(false)
          applyHillshade(visible: false, exaggeration: 1)
          firstTerrainEnable = true
          viewHeightAnchorZoom = nil
          appliedExaggeration = nil
          appliedViewHeight = nil
          if map.camera.pitch > 2 {
            beginSuppressCameraIdle()
            let center = map.centerCoordinate
            let bearing = map.direction
            let zoom = map.zoomLevel
            map.setCenter(center, zoomLevel: zoom, direction: bearing, animated: false)
            let camera = map.camera
            camera.centerCoordinate = center
            camera.heading = bearing
            camera.pitch = 0
            // Instant flatten — no delayed ease that jumps after finger-up.
            map.setCamera(camera, animated: false)
            endSuppressCameraIdle(after: 0.05)
          }
        }
        if pendingTool != .draw {
          map.isRotateEnabled = false
          map.isPitchEnabled = false
        }
        appliedTerrainOn = false
      }
      applyTool(pendingTool)
    }

    private func publishTerrainMesh(_ wired: Bool) {
      guard wired != terrainMeshWired else { return }
      terrainMeshWired = wired
      DispatchQueue.main.async {
        self.onTerrainMeshChange?(wired)
      }
    }

    /// Web `viewHeightAdjust.zoomDelta`: high slider → farther (zoom out).
    private static func viewHeightZoomDelta(_ viewHeight: Double) -> Double {
      let u = min(1, max(0, viewHeight))
      return (0.5 - u) * 1.1
    }

    /// Stable 3D look-across pitch (web RESEARCH_TERRAIN_PITCH_3D). Not View height.
    private static let terrain3DPitch: CGFloat = 54

    private func ensureViewHeightAnchor(on map: MLNMapView, viewHeight: Double) {
      if viewHeightAnchorZoom == nil {
        viewHeightAnchorZoom = map.zoomLevel - Self.viewHeightZoomDelta(viewHeight)
      }
    }

    /// First 3D enable: set real pitch once; seed distance from current zoom + View height.
    private func applyEnter3DCamera(on map: MLNMapView, viewHeight: Double) {
      beginSuppressCameraIdle()
      let center = map.centerCoordinate
      let bearing = map.direction
      let anchor = viewHeightAnchorZoom ?? map.zoomLevel
      viewHeightAnchorZoom = anchor
      let targetZoom = clampedZoom(anchor + Self.viewHeightZoomDelta(viewHeight), on: map)
      map.setCenter(center, zoomLevel: targetZoom, direction: bearing, animated: false)
      let camera = map.camera
      camera.centerCoordinate = center
      camera.heading = bearing
      camera.pitch = Self.terrain3DPitch
      map.setCamera(camera, animated: false)
      endSuppressCameraIdle(after: 0.05)
    }

    /// View height drag: change camera distance (zoom) only — never recenter / rebear / pitch.
    private func applyViewHeightDistance(on map: MLNMapView, viewHeight: Double) {
      guard let anchor = viewHeightAnchorZoom else { return }
      beginSuppressCameraIdle()
      let center = map.centerCoordinate
      let bearing = map.direction
      let pitch = map.camera.pitch
      let targetZoom = clampedZoom(anchor + Self.viewHeightZoomDelta(viewHeight), on: map)
      // Prefer setCenter zoom API so we do not rewrite MLNMapCamera altitude
      // (pitch-only camera rewrite + terrain mesh was a jump source).
      map.setCenter(center, zoomLevel: targetZoom, direction: bearing, animated: false)
      if abs(map.camera.pitch - pitch) > 0.25 {
        let camera = map.camera
        camera.centerCoordinate = center
        camera.heading = bearing
        camera.pitch = pitch
        map.setCamera(camera, animated: false)
      }
      endSuppressCameraIdle(after: 0.05)
    }

    private func clampedZoom(_ zoom: Double, on map: MLNMapView) -> Double {
      min(map.maximumZoomLevel, max(map.minimumZoomLevel, zoom))
    }

    /// Wire MapLibre DEM mesh against bundled `story-lidar-dem` (Avaris MLNTerrain).
    @discardableResult
    private func enableTerrainIfPossible(on map: MLNMapView, exaggeration: Double) -> Bool {
      guard let style = map.style else { return false }
      guard style.source(withIdentifier: demSourceId) != nil else { return false }
      let ok = SHResearchApplyTerrain(map, demSourceId, exaggeration)
      if ok {
        return true
      }
      // Last-resort: confirm via bridge read after style reload path.
      return SHResearchTerrainIsActive(map)
    }

    private func disableTerrainIfPossible(on map: MLNMapView) {
      SHResearchClearTerrain(map)
    }

    private func applyHillshade(visible: Bool, exaggeration: Double) {
      guard let style = mapView?.style else { return }
      ensureOverlayLayers(style: style)
      guard let layer = style.layer(withIdentifier: hillshadeId) as? MLNHillshadeStyleLayer else {
        return
      }
      layer.isVisible = visible
      // MapLibre hillshade-exaggeration is 0…1; map Relief 1…2.2 → 0.35…1.
      let intensity = min(1, max(0.2, (exaggeration - 1.0) / 1.2 * 0.65 + 0.35))
      layer.hillshadeExaggeration = NSExpression(forConstantValue: intensity)
    }

    private func ensureOverlayLayers(style: MLNStyle) {
      if style.source(withIdentifier: measureSourceId) == nil {
        style.addSource(MLNShapeSource(identifier: measureSourceId, shape: nil, options: nil))
      }
      if style.source(withIdentifier: "\(measureSourceId)-pts") == nil {
        style.addSource(MLNShapeSource(identifier: "\(measureSourceId)-pts", shape: nil, options: nil))
      }
      if style.layer(withIdentifier: measureLineId) == nil {
        let line = MLNLineStyleLayer(
          identifier: measureLineId,
          source: style.source(withIdentifier: measureSourceId)!
        )
        // Story Home gold #f5b71e — style-spec rgba (not bare UIColor; see MLNPaintExpr).
        line.lineColor = MLNPaintExpr.rgba(245, 183, 30)
        line.lineWidth = NSExpression(forConstantValue: 2.2)
        style.addLayer(line)
      }
      if style.layer(withIdentifier: measurePointsId) == nil {
        let circle = MLNCircleStyleLayer(
          identifier: measurePointsId,
          source: style.source(withIdentifier: "\(measureSourceId)-pts")!
        )
        circle.circleColor = MLNPaintExpr.rgba(255, 255, 255)
        circle.circleStrokeColor = MLNPaintExpr.rgba(23, 51, 94) // navy #17335e
        circle.circleStrokeWidth = NSExpression(forConstantValue: 2)
        circle.circleRadius = NSExpression(forConstantValue: 5)
        style.addLayer(circle)
      }

      if style.source(withIdentifier: drawSourceId) == nil {
        style.addSource(MLNShapeSource(identifier: drawSourceId, shape: nil, options: nil))
      }
      if style.layer(withIdentifier: drawFillId) == nil {
        let fill = MLNFillStyleLayer(
          identifier: drawFillId,
          source: style.source(withIdentifier: drawSourceId)!
        )
        fill.fillColor = MLNPaintExpr.rgba(245, 183, 30, 0.22)
        style.addLayer(fill)
      }
      if style.layer(withIdentifier: drawLineId) == nil {
        let line = MLNLineStyleLayer(
          identifier: drawLineId,
          source: style.source(withIdentifier: drawSourceId)!
        )
        line.lineColor = MLNPaintExpr.rgba(245, 183, 30)
        line.lineWidth = NSExpression(forConstantValue: 2.5)
        style.addLayer(line)
      }

      if style.source(withIdentifier: demSourceId) != nil,
        style.layer(withIdentifier: hillshadeId) == nil
      {
        let shade = MLNHillshadeStyleLayer(
          identifier: hillshadeId,
          source: style.source(withIdentifier: demSourceId)!
        )
        shade.hillshadeExaggeration = NSExpression(forConstantValue: 0.45)
        // hillshade-*-color is colorArray since MapLibre iOS 6.24; bare UIColor
        // constants crash with -[UIDeviceRGBColor count] (maplibre-native#4453).
        // One-element UIColor array is the documented Darwin workaround; rgba
        // JSON also works via the conversion path — use both-safe array form.
        shade.hillshadeShadowColor = MLNPaintExpr.colorArray(
          UIColor(red: 0.12, green: 0.14, blue: 0.18, alpha: 1)
        )
        shade.hillshadeHighlightColor = MLNPaintExpr.colorArray(
          UIColor(red: 0.98, green: 0.96, blue: 0.9, alpha: 1)
        )
        shade.isVisible = false
        if let parcels = style.layer(withIdentifier: "parcels-line") {
          style.insertLayer(shade, below: parcels)
        } else {
          style.addLayer(shade)
        }
      }

      ensureAdminAndWorldLayers(style: style)
    }

    /// Launch-7 CAD county outlines + names, city seats, and worldwide country/state ladder.
    /// Rebuilt after style reload; never moves the camera.
    private func ensureAdminAndWorldLayers(style: MLNStyle) {
      // --- World overlays (OpenFreeMap planet) — global ≠ CAD coverage ---
      if style.source(withIdentifier: worldSourceId) == nil,
        let url = URL(string: "https://tiles.openfreemap.org/planet")
      {
        style.addSource(MLNVectorTileSource(identifier: worldSourceId, configurationURL: url))
      }
      if style.source(withIdentifier: worldSourceId) != nil {
        addWorldBoundaryLine(
          style: style,
          id: worldCountryCasingId,
          adminLevel: 2,
          width: zoomWidth(pairs: [1, 2.2, 4, 3.4, 8, 4.8]),
          belowParcels: true
        )
        addWorldBoundaryLine(
          style: style,
          id: worldCountryLineId,
          adminLevel: 2,
          width: zoomWidth(pairs: [1, 1.0, 4, 1.6, 8, 2.4]),
          belowParcels: true
        )
        addWorldBoundaryLine(
          style: style,
          id: worldStateCasingId,
          adminLevel: 4,
          width: zoomWidth(pairs: [3, 2.6, 6, 3.8, 10, 5.2]),
          belowParcels: true
        )
        addWorldBoundaryLine(
          style: style,
          id: worldStateLineId,
          adminLevel: 4,
          width: zoomWidth(pairs: [3, 1.0, 6, 1.65, 10, 2.4]),
          belowParcels: true
        )
        if style.layer(withIdentifier: worldCountryLabelId) == nil {
          let label = MLNSymbolStyleLayer(
            identifier: worldCountryLabelId,
            source: style.source(withIdentifier: worldSourceId)!
          )
          label.sourceLayerIdentifier = "place"
          label.predicate = NSPredicate(format: "class == %@", "country")
          label.minimumZoomLevel = 1
          label.maximumZoomLevel = 5.5
          label.text = NSExpression(forKeyPath: "name")
          label.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
          label.textFontSize = NSExpression(forConstantValue: 14)
          label.textColor = MLNPaintExpr.rgba(23, 51, 94)
          label.textHaloColor = MLNPaintExpr.rgba(248, 244, 240)
          label.textHaloWidth = NSExpression(forConstantValue: 1.6)
          insertBelowParcels(style: style, layer: label)
        }
        if style.layer(withIdentifier: worldStateLabelId) == nil {
          let label = MLNSymbolStyleLayer(
            identifier: worldStateLabelId,
            source: style.source(withIdentifier: worldSourceId)!
          )
          label.sourceLayerIdentifier = "place"
          label.predicate = NSPredicate(format: "class == %@", "state")
          label.minimumZoomLevel = 3.5
          label.maximumZoomLevel = 7.5
          label.text = NSExpression(forKeyPath: "name")
          label.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
          label.textFontSize = NSExpression(forConstantValue: 13)
          label.textColor = MLNPaintExpr.rgba(23, 51, 94)
          label.textHaloColor = MLNPaintExpr.rgba(248, 244, 240)
          label.textHaloWidth = NSExpression(forConstantValue: 1.5)
          insertBelowParcels(style: style, layer: label)
        }
      }

      // --- Launch-7 CAD county polygons (TIGER simplified) ---
      addBundledGeoJSONSource(
        style: style,
        id: adminSourceId,
        resource: "launch7-admin-boundaries",
        ext: "geojson"
      )
      if style.source(withIdentifier: adminSourceId) != nil {
        if style.layer(withIdentifier: countyCasingId) == nil {
          let casing = MLNLineStyleLayer(
            identifier: countyCasingId,
            source: style.source(withIdentifier: adminSourceId)!
          )
          casing.predicate = NSPredicate(format: "kind == %@", "county")
          casing.lineCap = NSExpression(forConstantValue: "round")
          casing.lineJoin = NSExpression(forConstantValue: "round")
          casing.lineWidth = zoomWidth(pairs: [5, 4.2, 8, 6.2, 12, 8.2, 16, 9.6])
          insertBelowParcels(style: style, layer: casing)
        }
        if style.layer(withIdentifier: countyLineId) == nil {
          let line = MLNLineStyleLayer(
            identifier: countyLineId,
            source: style.source(withIdentifier: adminSourceId)!
          )
          line.predicate = NSPredicate(format: "kind == %@", "county")
          line.lineCap = NSExpression(forConstantValue: "round")
          line.lineJoin = NSExpression(forConstantValue: "round")
          line.lineWidth = zoomWidth(pairs: [5, 1.8, 8, 2.9, 12, 4.1, 16, 5])
          insertBelowParcels(style: style, layer: line)
        }
        if style.layer(withIdentifier: countySelectedId) == nil {
          let selected = MLNLineStyleLayer(
            identifier: countySelectedId,
            source: style.source(withIdentifier: adminSourceId)!
          )
          selected.predicate = NSPredicate(format: "geoid == %@ AND kind == %@", "", "county")
          selected.lineCap = NSExpression(forConstantValue: "round")
          selected.lineJoin = NSExpression(forConstantValue: "round")
          selected.lineColor = MLNPaintExpr.rgba(245, 183, 30)
          selected.lineWidth = zoomWidth(pairs: [5, 3.2, 8, 4.6, 12, 6.2, 16, 7.2])
          selected.lineOpacity = NSExpression(forConstantValue: 0.98)
          insertBelowParcels(style: style, layer: selected)
        }
      }

      addBundledGeoJSONSource(
        style: style,
        id: countyLabelSourceId,
        resource: "launch7-county-labels",
        ext: "geojson"
      )
      if style.source(withIdentifier: countyLabelSourceId) != nil,
        style.layer(withIdentifier: countyLabelId) == nil
      {
        let label = MLNSymbolStyleLayer(
          identifier: countyLabelId,
          source: style.source(withIdentifier: countyLabelSourceId)!
        )
        label.minimumZoomLevel = 5.5
        label.maximumZoomLevel = 11.5
        label.text = NSExpression(forKeyPath: "name")
        label.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
        label.textFontSize = zoomWidth(pairs: [6, 12, 8, 15, 10, 17])
        label.textLetterSpacing = NSExpression(forConstantValue: 0.04)
        insertBelowParcels(style: style, layer: label)
      }

      addBundledGeoJSONSource(
        style: style,
        id: placeSourceId,
        resource: "launch7-place-labels",
        ext: "geojson"
      )
      if style.source(withIdentifier: placeSourceId) != nil {
        if style.layer(withIdentifier: placeLabelDeskId) == nil {
          let desk = MLNSymbolStyleLayer(
            identifier: placeLabelDeskId,
            source: style.source(withIdentifier: placeSourceId)!
          )
          desk.minimumZoomLevel = 7
          desk.text = NSExpression(forKeyPath: "name")
          desk.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
          desk.textFontSize = zoomWidth(pairs: [7, 12, 10, 15, 13, 17])
          desk.textColor = MLNPaintExpr.rgba(23, 51, 94)
          desk.textHaloColor = MLNPaintExpr.rgba(248, 244, 240)
          desk.textHaloWidth = NSExpression(forConstantValue: 1.8)
          insertBelowParcels(style: style, layer: desk)
        }
        if style.layer(withIdentifier: placeLabelImageryId) == nil {
          let img = MLNSymbolStyleLayer(
            identifier: placeLabelImageryId,
            source: style.source(withIdentifier: placeSourceId)!
          )
          img.minimumZoomLevel = 7
          img.text = NSExpression(forKeyPath: "name")
          img.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
          img.textFontSize = zoomWidth(pairs: [7, 12, 10, 15, 13, 17])
          img.textColor = MLNPaintExpr.rgba(247, 244, 236)
          img.textHaloColor = MLNPaintExpr.rgba(10, 22, 38, 0.9)
          img.textHaloWidth = NSExpression(forConstantValue: 2.0)
          img.isVisible = false
          insertBelowParcels(style: style, layer: img)
        }
      }

      paintCountyInk(style: style, imagery: pendingBasemap != .street)
      paintWorldInk(style: style, imagery: pendingBasemap != .street)
    }

    private func addBundledGeoJSONSource(
      style: MLNStyle,
      id: String,
      resource: String,
      ext: String
    ) {
      guard style.source(withIdentifier: id) == nil else { return }
      guard let url = Bundle.main.url(forResource: resource, withExtension: ext) else { return }
      style.addSource(MLNShapeSource(identifier: id, url: url, options: nil))
    }

    private func addWorldBoundaryLine(
      style: MLNStyle,
      id: String,
      adminLevel: Int,
      width: NSExpression,
      belowParcels: Bool
    ) {
      guard style.layer(withIdentifier: id) == nil,
        let source = style.source(withIdentifier: worldSourceId)
      else { return }
      let line = MLNLineStyleLayer(identifier: id, source: source)
      line.sourceLayerIdentifier = "boundary"
      line.predicate = NSPredicate(format: "admin_level == %d", adminLevel)
      line.minimumZoomLevel = adminLevel == 2 ? 1 : 3
      line.lineCap = NSExpression(forConstantValue: "round")
      line.lineJoin = NSExpression(forConstantValue: "round")
      line.lineWidth = width
      if belowParcels {
        insertBelowParcels(style: style, layer: line)
      } else {
        style.addLayer(line)
      }
    }

    private func insertBelowParcels(style: MLNStyle, layer: MLNStyleLayer) {
      if let parcels = style.layer(withIdentifier: "parcels-line") {
        style.insertLayer(layer, below: parcels)
      } else if let measure = style.layer(withIdentifier: measureLineId) {
        style.insertLayer(layer, below: measure)
      } else {
        style.addLayer(layer)
      }
    }

    /// `pairs` = [z0, w0, z1, w1, …] → interpolate expression.
    private func zoomWidth(pairs: [Double]) -> NSExpression {
      var expr: [Any] = ["interpolate", ["linear"], ["zoom"]]
      var i = 0
      while i + 1 < pairs.count {
        expr.append(pairs[i])
        expr.append(pairs[i + 1])
        i += 2
      }
      return NSExpression(mglJSONObject: expr)
    }

    private func paintCountyInk(style: MLNStyle, imagery: Bool) {
      if let casing = style.layer(withIdentifier: countyCasingId) as? MLNLineStyleLayer {
        casing.lineColor = imagery
          ? MLNPaintExpr.rgba(8, 22, 36, 0.55)
          : MLNPaintExpr.rgba(20, 48, 36, 0.55)
        casing.lineOpacity = NSExpression(forConstantValue: 0.92)
      }
      if let line = style.layer(withIdentifier: countyLineId) as? MLNLineStyleLayer {
        // Imagery: bright paper core; Streets: deep green (matches evidence screenshots).
        line.lineColor = imagery
          ? MLNPaintExpr.rgba(238, 248, 244)
          : MLNPaintExpr.rgba(36, 90, 58)
        line.lineOpacity = NSExpression(forConstantValue: 0.98)
      }
      if let label = style.layer(withIdentifier: countyLabelId) as? MLNSymbolStyleLayer {
        if imagery {
          label.textColor = MLNPaintExpr.rgba(247, 244, 236)
          label.textHaloColor = MLNPaintExpr.rgba(10, 22, 38, 0.92)
        } else {
          label.textColor = MLNPaintExpr.rgba(23, 51, 94)
          label.textHaloColor = MLNPaintExpr.rgba(248, 244, 240)
        }
        label.textHaloWidth = NSExpression(forConstantValue: 2.0)
      }
    }

    private func paintWorldInk(style: MLNStyle, imagery: Bool) {
      let casing = imagery
        ? MLNPaintExpr.rgba(4, 12, 24, 0.72)
        : MLNPaintExpr.rgba(40, 48, 56, 0.45)
      let core = imagery
        ? MLNPaintExpr.rgba(247, 250, 252)
        : MLNPaintExpr.rgba(90, 100, 110)
      for id in [worldCountryCasingId, worldStateCasingId] {
        (style.layer(withIdentifier: id) as? MLNLineStyleLayer)?.lineColor = casing
      }
      for id in [worldCountryLineId, worldStateLineId] {
        (style.layer(withIdentifier: id) as? MLNLineStyleLayer)?.lineColor = core
      }
      for id in [worldCountryLabelId, worldStateLabelId] {
        guard let label = style.layer(withIdentifier: id) as? MLNSymbolStyleLayer else { continue }
        if imagery {
          label.textColor = MLNPaintExpr.rgba(247, 244, 236)
          label.textHaloColor = MLNPaintExpr.rgba(10, 22, 38, 0.9)
        } else {
          label.textColor = MLNPaintExpr.rgba(23, 51, 94)
          label.textHaloColor = MLNPaintExpr.rgba(248, 244, 240)
        }
      }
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

    func gestureRecognizer(
      _ gestureRecognizer: UIGestureRecognizer,
      shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
    ) -> Bool {
      false
    }

    @objc func handleTap(_ gesture: UITapGestureRecognizer) {
      guard let map = mapView else { return }
      let point = gesture.location(in: map)
      let coord = map.convert(point, toCoordinateFrom: map)

      if pendingTool == .measure {
        onMeasureTap?(coord)
        return
      }
      if pendingTool == .draw {
        return
      }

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
      onParcelPicked(
        ParcelPick(propId: propId, latitude: coord.latitude, longitude: coord.longitude)
      )
    }

    @objc private func handleDrawPan(_ gesture: UIPanGestureRecognizer) {
      guard pendingTool == .draw, let map = mapView else { return }
      let point = gesture.location(in: map)
      let coordinate = map.convert(point, toCoordinateFrom: map)

      switch gesture.state {
      case .began:
        drawing = true
        drawStroke = [coordinate]
        renderDrawStroke(drawStroke, sealed: false)
        onDrawInProgress?(drawStroke)
      case .changed:
        guard drawing else { return }
        if let last = drawStroke.last {
          let a = map.convert(last, toPointTo: map)
          if hypot(a.x - point.x, a.y - point.y) < 4 { return }
        }
        drawStroke.append(coordinate)
        renderDrawStroke(drawStroke, sealed: false)
        onDrawInProgress?(drawStroke)
      case .ended, .cancelled:
        guard drawing else { return }
        drawing = false
        if drawStroke.count >= 3, screenAreaPx2(map: map, points: drawStroke) >= 400 {
          onDrawPolygonSealed?(drawStroke)
          renderDrawStroke(drawStroke, sealed: true)
        } else {
          drawStroke = []
          renderDrawStroke(pendingDraw, sealed: pendingDraw.count >= 3)
          onDrawInProgress?([])
        }
      default:
        break
      }
    }

    private func screenAreaPx2(map: MLNMapView, points: [CLLocationCoordinate2D]) -> CGFloat {
      let px = points.map { map.convert($0, toPointTo: map) }
      var twice: CGFloat = 0
      for i in 0..<px.count {
        let a = px[i]
        let b = px[(i + 1) % px.count]
        twice += a.x * b.y - b.x * a.y
      }
      return abs(twice) / 2
    }

    private func renderDrawStroke(_ points: [CLLocationCoordinate2D], sealed: Bool) {
      guard let map = mapView, let style = map.style else { return }
      ensureOverlayLayers(style: style)

      let shape: MLNShape?
      if sealed, points.count >= 3 {
        var ring = points
        if let first = ring.first {
          ring.append(first)
        }
        shape = MLNPolygon(coordinates: &ring, count: UInt(ring.count))
      } else if points.count >= 2 {
        var line = points
        shape = MLNPolyline(coordinates: &line, count: UInt(line.count))
      } else {
        shape = nil
      }

      if let source = style.source(withIdentifier: drawSourceId) as? MLNShapeSource {
        source.shape = shape
      }
    }
  }
}
