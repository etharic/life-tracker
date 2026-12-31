import XCTest

/** What every test here uses: opening a page, finding things by their words, filming a movement. */
class Sim: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.etharic.lifetracker")
    override func setUp() { continueAfterFailure = true }

    func open(_ route: String? = nil, _ more: [String] = []) {
        app.launchArguments = (route.map { ["-LTRoute", $0] } ?? []) + more
        app.launch(); sleep(route == nil ? 4 : 6)
        XCTAssertEqual(app.state, .runningForeground)
    }
    /** What the rare moments showed last. Quoted, or the launch arguments would be read as a list of their own. */
    func moments(_ s: String) -> [String] { ["-LTMoments", "\"" + s.replacingOccurrences(of: "\"", with: "\\\"") + "\""] }
    func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a)
    }
    /** Anything whose words contain this. */
    func any(_ s: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch }
    func button(_ s: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", s)).firstMatch }
    func see(_ s: String, _ wait: TimeInterval = 8, line: UInt = #line) { XCTAssertTrue(any(s).waitForExistence(timeout: wait), "should show “\(s)”", line: line) }
    func gone(_ s: String, line: UInt = #line) { XCTAssertFalse(any(s).exists, "should not show “\(s)”", line: line) }
    /** Frames of what happens in here end up on one sheet. */
    func film(_ name: String, _ work: () -> Void) {
        let d = URL(fileURLWithPath: "/tmp/simfilm"), fm = FileManager.default
        func wait(_ on: Bool) { for _ in 0..<80 { if fm.fileExists(atPath: d.path + "/on") == on { return }; usleep(100_000) } }
        try? name.write(to: d.appendingPathComponent("go"), atomically: true, encoding: .utf8); wait(true); usleep(300_000)
        work()
        try? "".write(to: d.appendingPathComponent("stop"), atomically: true, encoding: .utf8); wait(false)
    }
    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate { app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }
    func swipe(_ e: XCUIElement, by dx: CGFloat, _ dy: CGFloat = 0, speed: CGFloat = 600, hold: TimeInterval = 0) {
        let from = e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        from.press(forDuration: 0.02, thenDragTo: from.withOffset(CGVector(dx: dx, dy: dy)), withVelocity: XCUIGestureVelocity(speed), thenHoldForDuration: hold)
    }
}
