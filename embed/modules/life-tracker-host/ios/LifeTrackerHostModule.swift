import ExpoModulesCore
import UserNotifications

/**
 The embedded Life-Tracker never touches the notification centre's schedule or its delegate: iOS allows one delegate and
 64 pending notifications per app, and both belong to the app that carries it. It writes down the reminders it wants;
 the carrying app schedules as many as fit, and says when one was tapped. Names shared with LifeTrackerShell.swift there.
 */
public final class LifeTrackerHostModule: Module {
  static let suite = "com.etharic.lifetracker.embedded"
  static let changed = Notification.Name("LifeTrackerRemindersChanged")
  static let tapped = Notification.Name("LifeTrackerReminderTapped")
  private var observer: NSObjectProtocol?

  private var store: UserDefaults? { UserDefaults(suiteName: Self.suite) }

  public func definition() -> ModuleDefinition {
    Name("LifeTrackerHost")
    Events("onTap")

    OnCreate {
      observer = NotificationCenter.default.addObserver(forName: Self.tapped, object: nil, queue: .main) { [weak self] _ in
        self?.sendEvent("onTap", [:])
      }
    }
    OnDestroy {
      if let observer { NotificationCenter.default.removeObserver(observer) }
    }

    AsyncFunction("permission") { () async -> String in
      await Self.permission()
    }

    AsyncFunction("askPermission") { () async -> String in
      _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
      return await Self.permission()
    }

    /// `json`: [{ at: epoch ms, title, body }], the whole plan each time.
    Function("setReminders") { (json: String) in
      store?.set(json, forKey: "reminders")
      NotificationCenter.default.post(name: Self.changed, object: nil)
    }

    /// The journal is loaded: the start screen goes (embed/Entry.swift).
    Function("ready") {
      DispatchQueue.main.async { NotificationCenter.default.post(name: Notification.Name("LifeTrackerReady"), object: nil) }
    }

    Function("hasTap") { () -> Bool in store?.bool(forKey: "tapped") ?? false }
    Function("clearTap") { store?.removeObject(forKey: "tapped") }
  }

  private static func permission() async -> String {
    switch await UNUserNotificationCenter.current().notificationSettings().authorizationStatus {
    case .notDetermined: return "undetermined"
    case .denied: return "denied"
    default: return "granted"
    }
  }
}
