
// ---- appended by the embed build (embed/Entry.swift) ----

/** The one door a host app uses. Found by name after the framework is loaded, so the host links nothing. */
@objc(LifeTrackerEntry)
public final class LifeTrackerEntry: NSObject {
  @objc public static func makeViewController() -> UIViewController {
    // The app-delegate subscribers are deliberately not started: background tasks can only be registered while an app
    // launches, and Life-Tracker is loaded long after that.
    ReactNativeHostManager.shared.initialize()
    let vc = LifeTrackerScreen(moduleName: "main", initialProps: [:], launchOptions: [:])
    StartScreen.cover(vc.view)
    screen = vc
    lendWindow()
    return vc
  }

  fileprivate static weak var screen: UIViewController?

  /**
   React Native and Reanimated ask the app delegate for its `window` while no window is active (leaving the app with the
   keyboard up). A SwiftUI app's delegate has no such method, and the call would close the whole app. It gets one here
   that answers with Life-Tracker's own window, never the carrying app's.
   */
  private static func lendWindow() {
    guard let delegate = UIApplication.shared.delegate else { return }
    let window = NSSelectorFromString("window")
    guard !delegate.responds(to: window), let type = object_getClass(delegate) else { return }
    let answer: @convention(block) (AnyObject) -> UIWindow? = { _ in screen?.viewIfLoaded?.window }
    class_addMethod(type, window, imp_implementationWithBlock(answer), "@@:")
  }
}

/** Says which colour the clock has, light on dark pages: left to iOS, it could stay dark on dark after some starts. */
final class LifeTrackerScreen: ReactNativeViewController {
  override var preferredStatusBarStyle: UIStatusBarStyle { traitCollection.userInterfaceStyle == .dark ? .lightContent : .darkContent }
  override func viewDidLoad() {
    super.viewDidLoad()
    guard #available(iOS 17, *) else { return }
    registerForTraitChanges([UITraitUserInterfaceStyle.self]) { (me: LifeTrackerScreen, _: UITraitCollection) in me.setNeedsStatusBarAppearanceUpdate() }
  }
}

/** Life-Tracker's own start screen, as its launch storyboard draws it: the logo, 120 points, on its paper colour. */
private final class StartScreen: UIView {
  private var observer: NSObjectProtocol?

  static func cover(_ view: UIView) {
    let s = StartScreen(frame: view.bounds)
    s.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    s.backgroundColor = UIColor { $0.userInterfaceStyle == .dark
      ? UIColor(red: 22 / 255, green: 17 / 255, blue: 13 / 255, alpha: 1) : UIColor(red: 251 / 255, green: 245 / 255, blue: 236 / 255, alpha: 1) }
    let dark = UIScreen.main.traitCollection.userInterfaceStyle == .dark
    let logo = UIImageView(image: picture(dark ? startLogoDark : startLogoLight))
    logo.contentMode = .scaleAspectFit
    logo.frame = CGRect(x: s.bounds.midX - 60, y: s.bounds.midY - 60, width: 120, height: 120)
    logo.autoresizingMask = [.flexibleTopMargin, .flexibleBottomMargin, .flexibleLeftMargin, .flexibleRightMargin]
    s.addSubview(logo)
    // Above whatever React puts in the view later; it goes the moment the app says it is ready, without a fade.
    s.layer.zPosition = 1
    view.addSubview(s)
    s.observer = NotificationCenter.default.addObserver(forName: Notification.Name("LifeTrackerReady"), object: nil, queue: .main) { [weak s] _ in
      if let o = s?.observer { NotificationCenter.default.removeObserver(o) }
      s?.removeFromSuperview()
    }
  }

  private static func picture(_ base64: String) -> UIImage? { Data(base64Encoded: base64).flatMap { UIImage(data: $0, scale: 3) } }
}
