import XCTest

/** Every page opens with the journal as it is, however long it is. */
final class Pages: Sim {
    /** The first start sorts the whole journal once; closed in the middle, it goes on from there. */
    func test0First() {
        open(); for _ in 0..<3 { open(); sleep(6) }
        let a = Date(); see("Commitments", 900); print("NOTE first start finished \(Int(Date().timeIntervalSince(a))) s after the last of four openings"); shot("first start done")
    }
    func test0Opening() { for _ in 0..<6 { open(nil, ["-LTTime", "1"]) } }
    func test1Tabs() {
        open(); shot("today"); app.swipeUp(); sleep(1); shot("today below")
        for r in ["month", "lookback", "map", "plan"] { open("/(tabs)/(\(r))/\(r)"); shot(r); app.swipeUp(); app.swipeUp(); sleep(1); shot(r + " below") }
    }
    func test2Old() {
        let y = Calendar.current.component(.year, from: Date()) - 1
        open("/day/\(y)-03-10"); see("Edit this day"); shot("old day")
        open("/months/\(y)-03"); shot("old month")
        open("/past/feelings"); shot("feelings")
        open("/past/titles"); shot("titles"); for _ in 0..<12 { app.swipeUp(velocity: .fast) }; sleep(1); shot("titles further down")
        open("/past/highlights"); shot("highlights"); for _ in 0..<8 { app.swipeUp(velocity: .fast) }; sleep(1); shot("highlights further down")
        for r in ["priorities", "month-highlights", "extremes", "achievements", "defining", "pattern/goal-health", "year/\(y)"] { open("/past/\(r)"); shot(r.replacingOccurrences(of: "/", with: " ")) }
        open("/bank/hobbies"); shot("ideas")
    }
    func test3Search() {
        open("/(tabs)/(lookback)/lookback", ["-LTSearch", "chapter"]); shot("search"); sleep(8); shot("search later")
    }
    func test4Forms() {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM"; f.locale = Locale(identifier: "en_US_POSIX")
        let next = f.string(from: Calendar.current.date(byAdding: .month, value: 1, to: Date())!), now = f.string(from: Date())
        open("/setup/\(next)"); shot("setup")
        open("/month-close/\(now)", ["-LTStep", "1"]); shot("close month")
        open("/year-review/\(now.prefix(4))"); shot("year review")
        open("/close-day/\(now)-02"); shot("close day")
        for r in ["backup", "drive", "files", "reminders", "note"] { open("/\(r)"); shot(r) }
    }
    /** An old day is changed: what it had stays, and the change is there after a restart. */
    func test5EditOldDay() {
        let y = Calendar.current.component(.year, from: Date()) - 1
        open("/close-day/\(y)-03-10")
        let title = app.textFields.firstMatch.exists ? app.textFields.firstMatch : app.textViews.firstMatch
        title.tap(); title.typeText(" Changed"); sleep(1); shot("typed")
        app.terminate()
        open("/day/\(y)-03-10"); see("Changed"); shot("still there")
    }
}
