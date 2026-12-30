import CoreLocation
import ExpoModulesCore

/**
 Apple's map with a pin for every place, and the switch of the recorder. The recorder itself is in Clearline's start-up
 code (LifeTrackerPlaces.swift there), because iOS starts the app in the background for it, long before Life Tracker is
 loaded. Names shared with it.
 */
public final class LifeTrackerPlacesModule: Module {
  static let suite = "com.etharic.lifetracker.embedded"

  public func definition() -> ModuleDefinition {
    Name("LifeTrackerPlaces")

    Function("access") { () -> String in
      switch CLLocationManager().authorizationStatus {
      case .notDetermined: return "undetermined"
      case .authorizedAlways: return "always"
      case .authorizedWhenInUse: return "open"
      default: return "denied"
      }
    }
    Function("recording") { () -> Bool in UserDefaults(suiteName: Self.suite)?.bool(forKey: "places") ?? false }
    /// Turned on for the first time, the recorder asks iOS for the permission.
    Function("record") { (on: Bool) in
      UserDefaults(suiteName: Self.suite)?.set(on, forKey: "places")
      NotificationCenter.default.post(name: Notification.Name("LifeTrackerPlacesChanged"), object: nil)
    }

    View(PlacesMap.self) {
      Events("onPick")
      Prop("pins") { (view: PlacesMap, pins: [Pin]) in view.show(pins) }
      Prop("picked") { (view: PlacesMap, id: String?) in view.pick(id) }
      Prop("covered") { (view: PlacesMap, height: Double) in view.covered = height }
      Prop("tint") { (view: PlacesMap, tint: UIColor) in view.tint = tint }
    }
  }
}

struct Pin: Record {
  @Field var id: String = ""
  @Field var lat: Double = 0
  @Field var lon: Double = 0
  @Field var days: Int = 0
}
