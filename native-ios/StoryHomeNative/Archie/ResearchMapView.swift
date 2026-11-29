import CoreLocation
import MapLibre
import SwiftUI
import UIKit

/// MapLibre Native research canvas (not a WKWebView).
/// Loads bundled `launch7-m1.style.json` pointing at real Story Home tile APIs.
struct ResearchMapView: UIViewRepresentable {
  var onParcelPicked: (ParcelPick) -> Void
  var cameraFocus: CameraFocus?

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
    if let focus = cameraFocus, focus != context.coordinator.lastFocus {
      context.coordinator.lastFocus = focus
      map.setCenter(
        CLLocationCoordinate2D(latitude: focus.latitude, longitude: focus.longitude),
        zoomLevel: focus.zoom,
        animated: true
      )
    }
  }

  final class Coordinator: NSObject, MLNMapViewDelegate {
    var onParcelPicked: (ParcelPick) -> Void
    weak var mapView: MLNMapView?
    var lastFocus: CameraFocus?

    init(onParcelPicked: @escaping (ParcelPick) -> Void) {
      self.onParcelPicked = onParcelPicked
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
