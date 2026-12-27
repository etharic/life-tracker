import SwiftUI
import MachO
import UIKit

/// A stand-in host for the embed build: it only proves that Life-Tracker loads on demand and leaves again.
@main
struct HostApp: App {
    var body: some Scene {
        WindowGroup { HostView() }
    }
}

struct HostView: View {
    var body: some View {
        Text("Host app").font(.largeTitle)
            .task { await Proof.run() }
    }
}

@MainActor
enum LifeTrackerWindow {
    private static var window: UIWindow?

    /// Loads the framework the first time it is asked for. Nothing of it is in memory before that.
    static func open() -> String? {
        if let w = window { w.isHidden = false; w.makeKey(); return nil }
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return "no scene" }
        let url = Bundle.main.bundleURL.appendingPathComponent("Frameworks/LifeTrackerKit.framework")
        guard let bundle = Bundle(url: url) else { return "framework missing" }
        do { try bundle.loadAndReturnError() } catch { return "load failed: \(error)" }
        guard let entry = NSClassFromString("LifeTrackerEntry") as? NSObject.Type,
              let vc = entry.perform(NSSelectorFromString("makeViewController"))?.takeUnretainedValue() as? UIViewController
        else { return "entry missing" }
        let w = UIWindow(windowScene: scene)
        w.rootViewController = vc
        w.makeKeyAndVisible()
        window = w
        return nil
    }

    static func close() {
        window?.isHidden = true
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first?
            .windows.first { $0 !== window }?.makeKey()
    }
}

@MainActor
enum Proof {
    static func reactImages() -> Int {
        (0..<_dyld_image_count()).filter { i in
            _dyld_get_image_name(i).map { String(cString: $0) }.map { $0.contains("/React.framework/") || $0.contains("/LifeTrackerKit.framework/") } ?? false
        }.count
    }

    static func note(_ line: String) {
        let url = URL.documentsDirectory.appending(path: "proof.txt")
        let old = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
        try? (old + line + "\n").write(to: url, atomically: true, encoding: .utf8)
    }

    static func run() async {
        note("before opening: \(reactImages()) Life-Tracker images loaded")
        guard UserDefaults.standard.bool(forKey: "OpenLT") else { return }
        try? await Task.sleep(for: .seconds(2))
        let t = Date()
        let problem = LifeTrackerWindow.open()
        note("open: \(problem ?? "ok") in \(Int(Date().timeIntervalSince(t) * 1000)) ms; \(reactImages()) images loaded")
        guard UserDefaults.standard.bool(forKey: "CloseLT") else { return }
        try? await Task.sleep(for: .seconds(10))
        LifeTrackerWindow.close()
        note("closed")
    }
}
