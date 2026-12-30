import ExpoModulesCore
import MapKit

final class Spot: NSObject, MKAnnotation {
  let id: String
  let coordinate: CLLocationCoordinate2D
  let days: Int
  init(_ p: Pin) {
    id = p.id
    days = p.days
    coordinate = CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon)
  }
}

/**
 Pinched out far enough, Apple's map with real heights becomes the globe by itself, on every iPhone that can draw it;
 elsewhere it stays flat. Pins near each other are gathered by MapKit, so fifty years of places draw like one.
 */
final class PlacesMap: ExpoView, MKMapViewDelegate {
  let onPick = EventDispatcher()
  private let map = MKMapView()
  private var spots: [String: Spot] = [:]
  private var picked: String?
  private var placed = false
  /** How much of the map's lower edge a card lies over. */
  var covered: Double = 0
  var tint: UIColor = .systemOrange

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    let look = MKStandardMapConfiguration(elevationStyle: .realistic, emphasisStyle: .muted)
    look.pointOfInterestFilter = .excludingAll
    map.preferredConfiguration = look
    map.delegate = self
    map.showsCompass = true
    map.register(MKMarkerAnnotationView.self, forAnnotationViewWithReuseIdentifier: "spot")
    map.register(MKMarkerAnnotationView.self, forAnnotationViewWithReuseIdentifier: MKMapViewDefaultClusterAnnotationViewReuseIdentifier)
    addSubview(map)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    map.frame = bounds
    if !placed { start() }
  }

  /** Only what is new is added and only what is gone is taken away. */
  func show(_ pins: [Pin]) {
    let wanted = Dictionary(pins.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    var gone: [Spot] = []
    for (id, s) in spots {
      if let w = wanted[id], w.days == s.days, w.lat == s.coordinate.latitude, w.lon == s.coordinate.longitude { continue }
      gone.append(s)
      spots[id] = nil
    }
    let new = pins.filter { spots[$0.id] == nil }.map(Spot.init)
    for s in new { spots[s.id] = s }
    map.removeAnnotations(gone)
    map.addAnnotations(new)
    if !placed { start() }
    if let picked, let s = spots[picked], map.selectedAnnotations.isEmpty { map.selectAnnotation(s, animated: false) }
  }

  /** Opens where most days were spent, with what lies around it. */
  private func start() {
    guard bounds.width > 0, let home = spots.values.max(by: { $0.days < $1.days }) else { return }
    placed = true
    if let picked, let s = spots[picked] { go(to: s, animated: false); return }
    let near = spots.values.filter { MKMapPoint($0.coordinate).distance(to: MKMapPoint(home.coordinate)) < 15_000 }
    var rect = MKMapRect.null
    for s in near { rect = rect.union(Self.around(s.coordinate, 700)) }
    map.setVisibleMapRect(rect, edgePadding: padding, animated: false)
  }

  func pick(_ id: String?) {
    guard id != picked else { return }
    picked = id
    guard let id, let s = spots[id] else {
      map.selectedAnnotations.forEach { map.deselectAnnotation($0, animated: true) }
      return
    }
    // The card's height arrives with the same change of the page; the flight starts once it is known.
    DispatchQueue.main.async { self.go(to: s, animated: true) }
  }

  private var padding: UIEdgeInsets {
    UIEdgeInsets(top: safeAreaInsets.top + 60, left: 40, bottom: max(covered, safeAreaInsets.bottom) + 40, right: 40)
  }

  private static func around(_ c: CLLocationCoordinate2D, _ metres: Double) -> MKMapRect {
    let p = MKMapPoint(c), d = metres * MKMapPointsPerMeterAtLatitude(c.latitude)
    return MKMapRect(x: p.x - d, y: p.y - d, width: 2 * d, height: 2 * d)
  }

  /** A flight as long as the way is far, between half a second and two; a touch takes the map over at any moment. */
  private func go(to s: Spot, animated: Bool) {
    let finish = { if !self.map.selectedAnnotations.contains(where: { $0 === s }) { self.map.selectAnnotation(s, animated: true) } }
    let there = MKMapPoint(s.coordinate)
    let visible = map.visibleMapRect
    let close = visible.width < MKMapPointsPerMeterAtLatitude(s.coordinate.latitude) * 6_000
    let rect = close && visible.width > 0
      ? MKMapRect(x: there.x - visible.width / 2, y: there.y - visible.height / 2, width: visible.width, height: visible.height)
      : Self.around(s.coordinate, 700)
    guard animated, !UIAccessibility.isReduceMotionEnabled else {
      map.setVisibleMapRect(rect, edgePadding: close ? cardOnly : padding, animated: false)
      finish()
      return
    }
    let far = MKMapPoint(map.centerCoordinate).distance(to: there) + map.camera.centerCoordinateDistance
    let seconds = min(2, max(0.5, 0.35 * log10(max(far, 1_000) / 100)))
    UIView.animate(withDuration: seconds, delay: 0, options: [.curveEaseInOut, .allowUserInteraction, .beginFromCurrentState]) {
      self.map.setVisibleMapRect(rect, edgePadding: close ? self.cardOnly : self.padding, animated: false)
    } completion: { _ in finish() }
  }

  /** Already near: the map only moves, so that the pin is clear of the card. */
  private var cardOnly: UIEdgeInsets { UIEdgeInsets(top: 0, left: 0, bottom: covered, right: 0) }

  // MARK: the map's own words

  func mapView(_ m: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
    if let group = annotation as? MKClusterAnnotation {
      let v = m.dequeueReusableAnnotationView(withIdentifier: MKMapViewDefaultClusterAnnotationViewReuseIdentifier, for: group) as? MKMarkerAnnotationView
      v?.markerTintColor = tint
      v?.titleVisibility = .hidden
      v?.subtitleVisibility = .hidden
      v?.isAccessibilityElement = true
      v?.accessibilityLabel = "\(group.memberAnnotations.count) places"
      return v
    }
    guard let s = annotation as? Spot else { return nil }
    let v = m.dequeueReusableAnnotationView(withIdentifier: "spot", for: s) as? MKMarkerAnnotationView
    v?.clusteringIdentifier = "places"
    v?.markerTintColor = tint
    v?.glyphImage = UIImage(systemName: "circle.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: 6))
    v?.displayPriority = .defaultHigh
    v?.canShowCallout = false
    v?.isAccessibilityElement = true
    v?.accessibilityLabel = s.days == 1 ? "A place, 1 day" : "A place, \(s.days) days"
    return v
  }

  func mapView(_ m: MKMapView, didSelect annotation: MKAnnotation) {
    if let group = annotation as? MKClusterAnnotation {
      m.deselectAnnotation(group, animated: false)
      var rect = MKMapRect.null
      for a in group.memberAnnotations { rect = rect.union(Self.around(a.coordinate, 250)) }
      UIView.animate(withDuration: UIAccessibility.isReduceMotionEnabled ? 0 : 0.7, delay: 0, options: [.curveEaseInOut, .allowUserInteraction]) {
        m.setVisibleMapRect(rect, edgePadding: self.padding, animated: false)
      }
      return
    }
    guard let s = annotation as? Spot, s.id != picked else { return }
    onPick(["id": s.id])
  }

  func mapView(_ m: MKMapView, didDeselect annotation: MKAnnotation) {
    guard let s = annotation as? Spot, s.id == picked else { return }
    // Tapped beside it. Choosing another pin comes here first, and says so right after.
    DispatchQueue.main.async { if self.picked == s.id, m.selectedAnnotations.isEmpty { self.onPick(["id": ""]) } }
  }
}
