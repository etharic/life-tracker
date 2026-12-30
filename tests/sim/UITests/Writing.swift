import XCTest

/** Whatever is written stays, letter for letter: written fast, and with the app gone the next moment. */
final class Writing: Sim {
    private let words = "The quick brown fox walked home in the snow and jumped over 13 lazy dogs"
    private func today() -> String {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX"); return f.string(from: Date())
    }
    private var line: XCUIElement { app.textFields["One line for the day"].firstMatch }
    private var more: XCUIElement { app.textViews["Anything else about the day"].firstMatch }
    private func text(_ e: XCUIElement) -> String { (e.value as? String) ?? "" }
    func test1Fast() {
        open("/close-day/\(today())"); line.tap(); line.typeText(words); sleep(1)
        XCTAssertEqual(text(line), words)
        more.tap(); for _ in 0..<4 { more.typeText(words + ". ") }; sleep(1); shot("typed")
        XCTAssertEqual(text(more), String(repeating: words + ". ", count: 4))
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
}
