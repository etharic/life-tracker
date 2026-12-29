import XCTest

/** Goal and hobby ideas, with the demo journal: drag between sections, delete, and what must not change. */
final class IdeasTests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.etharic.lifetracker")

    override func setUp() { continueAfterFailure = true }

    func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a)
    }
    func row(_ s: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", s + ",")).firstMatch }
    func open(_ kind: String) {
        app.launchArguments = ["-LTRoute", "/bank/\(kind)"]; app.launch()
        XCTAssertTrue(row(kind == "goals" ? "10,000 steps" : "Reading").waitForExistence(timeout: 60)); sleep(3)
    }
    func drag(_ from: String, _ to: CGVector, on: XCUIElement, hold: TimeInterval = 1) {
        row(from).coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.5))
            .press(forDuration: 0.7, thenDragTo: on.coordinate(withNormalizedOffset: to), withVelocity: 250, thenHoldForDuration: hold)
        sleep(2)
    }
    /** Checks that rows stand in this order from top to bottom. */
    func order(_ rows: [String], line: UInt = #line) {
        let ys = rows.map { row($0).exists ? row($0).frame.minY : -9999 }
        XCTAssertFalse(ys.contains(-9999), "a row is missing: \(zip(rows, ys).map { "\($0) \($1)" })", line: line)
        XCTAssertEqual(ys, ys.sorted(), "order: \(zip(rows, ys).map { "\($0) \($1)" })", line: line)
    }

    func test1DragToAnotherSection() {
        open("goals"); shot("before")
        let still = row("Dinner before 5 pm").frame.minY
        order(["Dinner before 5 pm", "In bed by 11 pm", "10,000 steps", "No sugar after lunch", "Log every expense", "No food delivery"])
        drag("10,000 steps", CGVector(dx: 0.4, dy: 0.2), on: row("No food delivery")); shot("moved to Wealthy")
        XCTAssertEqual(row("Dinner before 5 pm").frame.minY, still, accuracy: 2, "the page must not move while an idea is dragged")
        order(["No sugar after lunch", "Log every expense", "10,000 steps", "No food delivery"])
        // Back within one section: only the order changes.
        drag("In bed by 11 pm", CGVector(dx: 0.4, dy: 0.1), on: row("Dinner before 5 pm")); shot("reordered")
        order(["In bed by 11 pm", "Dinner before 5 pm", "No sugar after lunch"])
    }

    func test2HoldAndLetGoChangesNothing() {
        open("goals")
        let still = row("Log every expense").frame.minY
        row("Log every expense").press(forDuration: 1.2); sleep(2)
        XCTAssertEqual(row("Log every expense").frame.minY, still, accuracy: 2, "the page must not jump when an idea lifts")
        XCTAssertFalse(app.buttons["Reword"].exists, "holding must not open the menu"); shot("held and let go")
        order(["In bed by 11 pm", "Dinner before 5 pm", "No sugar after lunch", "Log every expense", "10,000 steps", "No food delivery"])
        row("Log every expense").tap()
        XCTAssertTrue(app.buttons["Reword"].waitForExistence(timeout: 5), "a tap still opens the menu"); shot("menu")
    }

    func test3ScrollStaysAScroll() {
        open("goals")
        let y = row("Log every expense").frame.minY
        app.swipeUp(); sleep(2)
        XCTAssertLessThan(row("Log every expense").frame.minY, y - 40, "a quick swipe scrolls"); shot("scrolled")
        order(["Log every expense", "10,000 steps", "No food delivery"])
    }

    func test4EdgeScrollsAlong() {
        open("goals")
        // Held at the foot of the page, it scrolls down to the last section.
        drag("In bed by 11 pm", CGVector(dx: 0.4, dy: 0.93), on: app.windows.firstMatch, hold: 4); shot("dragged to the foot")
        order(["Read 20 pages", "One new thing", "Try a new route"])
        order(["One new thing", "In bed by 11 pm"])
        // And back up to the first.
        drag("In bed by 11 pm", CGVector(dx: 0.4, dy: 0.1), on: app.windows.firstMatch, hold: 4); shot("dragged back up")
        order(["In bed by 11 pm", "Log every expense"])
    }

    func test5Delete() {
        open("goals")
        row("No food delivery").tap(); XCTAssertTrue(app.buttons["Delete"].waitForExistence(timeout: 5)); shot("delete menu")
        app.buttons["Delete"].firstMatch.tap(); sleep(2); shot("after delete")
        if app.buttons["Delete"].exists { app.buttons["Delete"].firstMatch.tap(); sleep(2) }
        XCTAssertFalse(row("No food delivery").exists)
        // One with a past asks first.
        row("Dinner before 5 pm").tap(); XCTAssertTrue(app.buttons["Delete"].waitForExistence(timeout: 5))
        app.buttons["Delete"].firstMatch.tap(); sleep(2); shot("asks first")
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Those months keep it'")).firstMatch.exists)
        app.buttons["Delete"].firstMatch.tap(); sleep(2); shot("both deleted")
        XCTAssertFalse(row("Dinner before 5 pm").exists)
    }

    func test6RetiredAndHobbies() {
        open("hobbies")
        drag("Podcasts on history", CGVector(dx: 0.4, dy: 0.9), on: row("Swimming")); shot("hobby moved to Physical")
        order(["Chess puzzles", "Run 5 km", "Swimming", "Podcasts on history"])
        row("Climbing").tap(); app.buttons["Retire"].firstMatch.tap(); sleep(2)
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Retired (1)'")).firstMatch.tap(); sleep(1); shot("retired list")
        drag("Climbing", CGVector(dx: 0.4, dy: 0.4), on: row("Chess puzzles")); shot("retired moved to Intellectual")
        order(["Chess puzzles", "Climbing", "Run 5 km"])
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Retired (1)'")).firstMatch.exists, "it stays retired")
    }

    func test7StillThereAfterRestart() {
        open("goals"); shot("goals after restart")
        XCTAssertFalse(row("No food delivery").exists); order(["Log every expense", "10,000 steps"])
        // This month still has its goals, the deleted one too.
        app.launchArguments = []; app.launch(); sleep(6); shot("today")
        XCTAssertEqual(app.state, .runningForeground)
        app.launchArguments = ["-LTRoute", "/(tabs)/(lookback)/lookback"]; app.launch(); sleep(6); shot("look back")
    }
}
