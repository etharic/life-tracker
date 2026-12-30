import XCTest

/** Everything that moves, done with a finger and filmed. */
final class Moves: Sim {
    func test0Pile() {
        open(); shot("pile")
        film("pile opens and folds") { button("3 things").exists ? button("3 things").tap() : any("things to do").tap(); usleep(900_000); any("things to do").tap(); usleep(700_000) }
        any("things to do").tap(); sleep(1); shot("pile open")
        let first = app.otherElements.matching(NSPredicate(format: "label CONTAINS 'eview'")).firstMatch
        film("one cleared") { swipe(first.exists ? first : any("eview"), by: -220); sleep(1) }
        shot("after clear"); film("undo") { button("Undo").tap(); sleep(1) }
        shot("after undo")
    }
    func test1Setup() {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM"; f.locale = Locale(identifier: "en_US_POSIX")
        let next = f.string(from: Calendar.current.date(byAdding: .month, value: 1, to: Date())!)
        open("/setup/\(next)")
        film("next page") { button("Next").tap(); usleep(700_000) }
        film("back page") { button("Back").tap(); usleep(700_000) }
        for i in 0..<14 {
            if button("Next").exists { button("Next").tap(); usleep(600_000) }
            if any("first").exists && i > 3 { shot("why \(i)") }
            if button("Start ").exists { break }
            if !app.radioButtons.firstMatch.exists && i > 11 { break }
        }
        shot("last question")
        let t = app.textFields.firstMatch.exists ? app.textFields.firstMatch : app.textViews.firstMatch
        if button("Start ").exists {
            film("grey button") { button("Start ").tap(); usleep(900_000) }
            shot("why grey"); t.tap(); sleep(1); shot("keyboard"); t.typeText("Swim in the lake"); sleep(1)
            film("glance") { button("Start ").tap(); sleep(1) }
            shot("glance"); button("Done").tap(); sleep(2); shot("after setup")
        }
    }
    func test2Ideas() {
        open("/bank/hobbies"); shot("ideas")
        let row = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Reword, retire'")).firstMatch
        film("idea deleted") { swipe(row, by: -230); sleep(1) }
        shot("idea deleted"); button("Undo").tap(); sleep(1); shot("idea back")
        film("panel opens") { button("New hobby idea").tap(); sleep(1) }
        shot("panel")
        film("panel dragged away") { let g = at(0.5, 0.52); g.press(forDuration: 0.05, thenDragTo: at(0.5, 0.95), withVelocity: 500, thenHoldForDuration: 0); sleep(1) }
        shot("panel gone")
    }
    func test3Week() {
        open("/week-start/\(week())"); shot("start week")
        app.swipeUp(); sleep(1); shot("start week below")
    }
    func test4Challenges() {
        open("/past/bucket"); shot("bucket")
        open("/challenge/bucket/new"); film("missing title") { button("Save").tap(); sleep(1) }; shot("missing title")
        open("/reminders"); shot("reminders")
    }
    func test5Reviews() {
        let y = Calendar.current.component(.year, from: Date())
        open("/year-review/\(y)", ["-LTStep", "0"]); shot("review step"); button("Next").tap(); sleep(1); shot("review next")
        open("/month-close/\(y)-12", ["-LTStep", "1"]); film("close month next") { button("Next").tap(); sleep(1) }; shot("close month 2")
    }
    func week() -> String {
        var c = Calendar(identifier: .iso8601); c.timeZone = .current
        let d = c.dateComponents([.yearForWeekOfYear, .weekOfYear], from: Date())
        return String(format: "%d-W%02d", d.yearForWeekOfYear!, d.weekOfYear!)
    }
}
