import XCTest

/** Whatever is written stays, letter for letter: written fast, and with the app gone the next moment. */
final class Writing: Sim {
    private let words = "The quick brown fox walked home in the snow and jumped over 13 lazy dogs"
    /** A day nothing else writes to. */
    private func today(_ ago: Int = 9) -> String {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX"); return f.string(from: Date().addingTimeInterval(Double(-ago) * 86400))
    }
    private var line: XCUIElement { app.textFields["One line for the day"].firstMatch }
    private var more: XCUIElement { app.textViews.firstMatch }
    private func text(_ e: XCUIElement) -> String { (e.value as? String) ?? "" }
    private func empty(_ e: XCUIElement) {
        // Below and after the text: the cursor lands behind its last letter.
        e.coordinate(withNormalizedOffset: CGVector(dx: 0.96, dy: 0.9)).tap(); sleep(1)
        let n = text(e).count; e.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: n + 2)); sleep(1)
    }
    func test0Titles() {
        for n in 10...13 {
            open("/close-day/\(today(n))"); if text(line) != words { empty(line); shot("emptied \(n)"); line.typeText(words) }; sleep(1)
            XCTAssertEqual(text(line), words, "day \(n)"); shot("title \(n)")
        }
    }
    func test1Fast() {
        open("/close-day/\(today())"); if text(line) != words { empty(line); line.typeText(words) }; sleep(1)
        XCTAssertEqual(text(line), words)
        // Its text is empty on this day. A swipe brings it up from behind the keyboard.
        app.swipeUp(); more.tap(); for _ in 0..<4 { more.typeText(words + ". ") }; sleep(1); shot("typed")
        XCTAssertEqual(text(more), String(repeating: words + ". ", count: 4), "typed fast")
    }
    /** Home, then gone: what force-closing from the app switcher does. */
    func test2ForceClose() {
        open("/close-day/\(today())"); more.tap(); more.typeText(" One more thing.")
        XCUIDevice.shared.press(.home); usleep(400_000); app.terminate()
        open("/close-day/\(today())"); shot("after force close")
        XCTAssertTrue(text(more).contains("One more thing."), text(more)); XCTAssertEqual(text(line), words)
    }
    /** Killed outright, a second after the last letter. */
    func test3Killed() {
        open("/close-day/\(today())"); more.tap(); more.typeText(" And another."); sleep(1); app.terminate()
        open("/close-day/\(today())"); XCTAssertTrue(text(more).contains("And another."), text(more))
    }
    /** A line that empties itself after each one, twice over. */
    func test4Emptied() {
        open("/(tabs)/(index)"); app.buttons["Add a commitment"].firstMatch.tap(); sleep(1)
        for w in ["Water the plants today", "Call the bank tomorrow"] { app.typeText(w + "\n"); sleep(1); see(w) }
        shot("two commitments")
    }
    /** Where do letters go astray: our field, a bare one, one of Apple's, or only when written faster than any hand? */
    func test6Kinds() {
        let w = "Water the plants on day "
        func got(_ a: XCUIApplication) -> String { (a.textFields.matching(NSPredicate(format: "hasKeyboardFocus == 1")).firstMatch.value as? String) ?? "-" }
        for (kind, args) in [("ours", []), ("bare", ["-LTTyped", "2"]), ("by hand", [])] as [(String, [String])] {
            for n in 1...8 {
                open("/(tabs)/(index)", args); app.buttons["Add a commitment"].firstMatch.tap(); sleep(1)
                if kind == "by hand" { for c in w { app.typeText(String(c)); usleep(60_000) } } else { app.typeText(w) }
                sleep(1); let g = got(app); print("NOTE \(kind) \(n) \(g == w ? "right" : "wrong"): \(g)")
                app.terminate()
            }
        }
        let c = XCUIApplication(bundleIdentifier: "com.apple.MobileAddressBook")
        for n in 1...8 {
            c.launch(); sleep(3); let add = c.buttons["Add"].firstMatch; if !add.waitForExistence(timeout: 5) { shot("contacts"); print("NOTE no Add"); break }
            add.tap(); sleep(2); let f = c.textFields["First name"].firstMatch; if !f.waitForExistence(timeout: 5) { shot("contacts"); print("NOTE no field"); break }
            f.tap(); sleep(1); c.typeText(w); sleep(1); let g = got(c); print("NOTE Apple \(n) \(g == w ? "right" : "wrong"): \(g)"); c.terminate()
        }
    }
    /** The first letters after opening the app, ten times over; `typed.txt` holds what the field was given. */
    func test5First() {
        for n in 1...10 {
            open("/(tabs)/(index)", ["-LTTyped", "1"]); app.buttons["Add a commitment"].firstMatch.tap(); sleep(1)
            app.typeText("Water the plants on day \(n)\n"); sleep(1); see("Water the plants on day \(n)", 4)
        }
        shot("ten first lines")
    }
}
