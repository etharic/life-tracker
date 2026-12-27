
// ---- appended by the embed build (embed/Entry.swift) ----

/** The one door a host app uses. Found by name after the framework is loaded, so the host links nothing. */
@objc(LifeTrackerEntry)
public final class LifeTrackerEntry: NSObject {
  @objc public static func makeViewController() -> UIViewController {
    // The app-delegate subscribers are deliberately not started: background tasks can only be registered while an app
    // launches, and Life-Tracker is loaded long after that.
    ReactNativeHostManager.shared.initialize()
    return ReactNativeViewController(moduleName: "main", initialProps: [:], launchOptions: [:])
  }
}
