import CoreLocation
import MapLibre
import SwiftUI
import UIKit

/// Homepage Draw map — freehand loop inside the Home search card (same role as web `HomeDrawMap`).
struct HomeDrawMapView: UIViewRepresentable {
  @Binding var area: HomeSearchArea?
  var tool: HomeDrawTool
  var isActive: Bool

  enum HomeDrawTool {
    case draw
    case move
  }

  func makeCoordinator() -> Coordinator {
    Coordinator(area: $area, tool: tool)
  }

  func makeUIView(context: Context) -> MLNMapView {
    let map = MLNMapView(frame: .zero)
    map.delegate = context.coordinator
    map.showsUserLocation = false
    map.setCenter(
      CLLocationCoordinate2D(latitude: 30.85, longitude: -94.95),
      zoomLevel: 9.2,
      animated: false
    )
    if let styleURL = Bundle.main.url(forResource: "launch7-m1", withExtension: "style.json") {
      map.styleURL = styleURL
    }
    context.coordinator.mapView = map
    context.coordinator.installGestures(on: map)
    context.coordinator.applyTool(tool)
    context.coordinator.renderArea(area)
    return map
  }

  func updateUIView(_ map: MLNMapView, context: Context) {
    context.coordinator.area = $area
    if context.coordinator.tool != tool {
      context.coordinator.tool = tool
      context.coordinator.applyTool(tool)
    }
    if isActive {
      context.coordinator.renderArea(area)
      context.coordinator.fitIfNeeded(area)
    }
  }

  final class Coordinator: NSObject, MLNMapViewDelegate, UIGestureRecognizerDelegate {
    var area: Binding<HomeSearchArea?>
    var tool: HomeDrawTool
    weak var mapView: MLNMapView?
    private var strokePoints: [CLLocationCoordinate2D] = []
    private var drawing = false
    private var pan: UIPanGestureRecognizer?
    private var lastFittedSignature: String?
    private let sourceId = "home-draw-source"
    private let fillId = "home-draw-fill"
    private let lineId = "home-draw-line"

    init(area: Binding<HomeSearchArea?>, tool: HomeDrawTool) {
      self.area = area
      self.tool = tool
    }

    func installGestures(on map: MLNMapView) {
      let pan = UIPanGestureRecognizer(target: self, action: #selector(handlePan(_:)))
      pan.maximumNumberOfTouches = 1
      pan.delegate = self
      map.addGestureRecognizer(pan)
      self.pan = pan
    }

    func applyTool(_ tool: HomeDrawTool) {
      let drawMode = tool == .draw
      pan?.isEnabled = drawMode
      // When drawing, lock one-finger pan to our recognizer; pinch zoom stays on.
      if let map = mapView {
        map.isScrollEnabled = !drawMode
        map.isRotateEnabled = !drawMode
        map.isPitchEnabled = false
      }
    }

    func gestureRecognizer(
      _ gestureRecognizer: UIGestureRecognizer,
      shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
    ) -> Bool {
      false
    }

    @objc private func handlePan(_ gesture: UIPanGestureRecognizer) {
      guard tool == .draw, let map = mapView else { return }
      let point = gesture.location(in: map)
      let coordinate = map.convert(point, toCoordinateFrom: map)

      switch gesture.state {
      case .began:
        drawing = true
        strokePoints = [coordinate]
        renderStroke(strokePoints, sealed: false)
      case .changed:
        guard drawing else { return }
        if let last = strokePoints.last {
          let a = map.convert(last, toPointTo: map)
          if hypot(a.x - point.x, a.y - point.y) < 4 { return }
        }
        strokePoints.append(coordinate)
        renderStroke(strokePoints, sealed: false)
      case .ended, .cancelled:
        guard drawing else { return }
        drawing = false
        if strokePoints.count >= 3, screenAreaPx2(map: map, points: strokePoints) >= 400 {
          var sealed = strokePoints
          if let first = sealed.first {
            sealed.append(first)
          }
          area.wrappedValue = HomeSearchArea(points: Array(sealed.dropLast()))
          renderArea(area.wrappedValue)
        } else {
          strokePoints = []
          renderArea(area.wrappedValue)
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

    func renderArea(_ area: HomeSearchArea?) {
      guard let points = area?.points, points.count >= 3 else {
        lastFittedSignature = nil
        renderStroke([], sealed: true)
        return
      }
      renderStroke(points, sealed: true)
    }

    /// Restore camera around an applied Draw polygon (once per distinct area).
    func fitIfNeeded(_ area: HomeSearchArea?) {
      guard let map = mapView, let area, area.points.count >= 3 else { return }
      let signature = area.points
        .map { "\($0.latitude),\($0.longitude)" }
        .joined(separator: "|")
      guard signature != lastFittedSignature else { return }
      lastFittedSignature = signature
      let coords = area.points
      let sw = coords.reduce(coords[0]) { a, b in
        CLLocationCoordinate2D(
          latitude: min(a.latitude, b.latitude),
          longitude: min(a.longitude, b.longitude)
        )
      }
      let ne = coords.reduce(coords[0]) { a, b in
        CLLocationCoordinate2D(
          latitude: max(a.latitude, b.latitude),
          longitude: max(a.longitude, b.longitude)
        )
      }
      let bounds = MLNCoordinateBounds(sw: sw, ne: ne)
      let cam = map.cameraThatFitsCoordinateBounds(
        bounds,
        edgePadding: UIEdgeInsets(top: 28, left: 28, bottom: 28, right: 28)
      )
      map.setCamera(cam, animated: false)
    }

    private func renderStroke(_ points: [CLLocationCoordinate2D], sealed: Bool) {
      guard let map = mapView, let style = map.style else { return }
      ensureLayers(style: style)

      let coords: [CLLocationCoordinate2D]
      if sealed, let first = points.first, points.count >= 3 {
        coords = points + [first]
      } else {
        coords = points
      }

      let shape: MLNShape?
      if sealed, coords.count >= 4 {
        var ring = coords
        shape = MLNPolygon(coordinates: &ring, count: UInt(ring.count))
      } else if coords.count >= 2 {
        var line = coords
        shape = MLNPolyline(coordinates: &line, count: UInt(line.count))
      } else {
        shape = nil
      }

      if let source = style.source(withIdentifier: sourceId) as? MLNShapeSource {
        source.shape = shape
      }
    }

    private func ensureLayers(style: MLNStyle) {
      if style.source(withIdentifier: sourceId) == nil {
        let source = MLNShapeSource(identifier: sourceId, shape: nil, options: nil)
        style.addSource(source)
      }
      if style.layer(withIdentifier: fillId) == nil {
        let fill = MLNFillStyleLayer(identifier: fillId, source: style.source(withIdentifier: sourceId)!)
        // Story Home gold — style-spec rgba (not bare UIColor; see MLNPaintExpr).
        fill.fillColor = MLNPaintExpr.rgba(245, 183, 30, 0.22)
        fill.fillOpacity = NSExpression(forConstantValue: 1)
        style.addLayer(fill)
      }
      if style.layer(withIdentifier: lineId) == nil {
        let line = MLNLineStyleLayer(identifier: lineId, source: style.source(withIdentifier: sourceId)!)
        line.lineColor = MLNPaintExpr.rgba(245, 183, 30)
        line.lineWidth = NSExpression(forConstantValue: 2.5)
        style.addLayer(line)
      }
    }

    func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
      ensureLayers(style: style)
      renderArea(area.wrappedValue)
      fitIfNeeded(area.wrappedValue)
      // Prefer streets-looking layers; hide imagery if both exist.
      for layer in style.layers {
        let id = layer.identifier.lowercased()
        if id.contains("satellite") || id.contains("imagery") {
          layer.isVisible = false
        }
      }
    }
  }
}
