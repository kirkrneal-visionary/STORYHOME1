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
  var cameraFocus: CameraFocus?
  /// Session restore applied in makeUIView / when style is ready — never flash corridor default over it.
  var restoredCamera: CameraFocus? = nil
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
    map.minimumZoomLevel = 3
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
        zoomLevel: 10,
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
    context.coordinator.applyBasemap(basemap)
    context.coordinator.applyParcelsVisible(showParcels)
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

    if let focus = cameraFocus, focus != context.coordinator.lastFocus {
      context.coordinator.lastFocus = focus
      context.coordinator.applyCamera(focus, on: map, animated: true)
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
    var styleReady = false
    var pendingRestoredCamera: CameraFocus?
    var appliedRestoredCamera = false
    private var pendingBasemap: ResearchBasemap = .street
    private var pendingParcels = true
    private var pendingSelection: String?
    private var pendingTerrain3D = false
    private var pendingExaggeration = 1.0
    private var pendingViewHeight = 0.42
    private var pendingTool: ResearchMapTool = .hand
    private var pendingMeasure = ResearchMeasureSnapshot(points: [], tip: nil)
    private var pendingDraw: [CLLocationCoordinate2D] = []
    private var terrainMeshWired = false
    private var firstTerrainEnable = true
    private var suppressCameraIdle = false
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
      beginSuppressCameraIdle()
      map.setCenter(
        CLLocationCoordinate2D(latitude: focus.latitude, longitude: focus.longitude),
        zoomLevel: focus.zoom,
        direction: focus.bearing,
        animated: animated
      )
      let camera = map.camera
      camera.centerCoordinate = CLLocationCoordinate2D(
        latitude: focus.latitude,
        longitude: focus.longitude
      )
      camera.heading = focus.bearing
      camera.pitch = CGFloat(focus.pitch)
      map.setCamera(camera, animated: animated)
      // Re-anchor View height so a later slider drag does not fight this fly-to.
      if pendingTerrain3D {
        viewHeightAnchorZoom = focus.zoom - Self.viewHeightZoomDelta(pendingViewHeight)
      }
      endSuppressCameraIdle(after: animated ? 0.35 : 0.05)
    }

    private func beginSuppressCameraIdle() {
      suppressCameraIdleWorkItem?.cancel()
      suppressCameraIdle = true
    }

    private func endSuppressCameraIdle(after delay: TimeInterval) {
      suppressCameraIdleWorkItem?.cancel()
      let work = DispatchWorkItem { [weak self] in
        self?.suppressCameraIdle = false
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
      ensureOverlayLayers(style: style)
      applyBasemap(pendingBasemap)
      applyParcelsVisible(pendingParcels)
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
      // Web: hillshade wash only when not photo basemap.
      if let hill = style.layer(withIdentifier: hillshadeId) {
        hill.isVisible = pendingTerrain3D && mode != .satellite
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
