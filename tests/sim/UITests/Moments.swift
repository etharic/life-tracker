import XCTest

/** The rare moments, Health and the map. */
final class Moments: Sim {
    private func day(_ n: Int) -> String {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX")
        return f.string(from: Date().addingTimeInterval(Double(n) * 86400))
    }
    func test0Health() {
        open("/day/\(day(-1))"); see("9,876 steps"); see("2 places"); shot("day around")
        any("2 places").tap(); sleep(4); shot("places of a day")
        open("/past/health"); see("Steps"); shot("health month")
        film("health month before") { at(0.3, 0.5).press(forDuration: 0.02, thenDragTo: at(0.8, 0.5), withVelocity: 900, thenHoldForDuration: 0); sleep(1) }
        see("November"); shot("health before"); at(0.5, 0.47).tap(); sleep(1); shot("health day read"); button("Year").tap(); sleep(2); shot("health year")
        open("/lookback"); shot("look back"); app.swipeUp(); sleep(1); shot("look back down")
    }
    func test1Map() {
        open("/(tabs)/(map)/map"); sleep(3); shot("map")
        let pin = any("A place")
        film("pin") { if pin.exists { pin.tap() } else { at(0.5, 0.45).tap() }; sleep(3) }; shot("pin card")
        see("days here"); film("card away") { swipe(any("days here"), by: 0, 300, speed: 900); sleep(1) }; gone("days here"); shot("card gone")
        let world = app.maps.firstMatch; print("NOTE map found \(world.exists)")
        film("globe") { for _ in 0..<6 { (world.exists ? world : app).pinch(withScale: 0.12, velocity: -4) }; sleep(2) }; shot("globe")
        at(0.7, 0.4).press(forDuration: 0.02, thenDragTo: at(0.3, 0.4), withVelocity: 500, thenHoldForDuration: 0); sleep(2); shot("globe turned")
        let group = any(" places"); if group.exists { film("down from the globe") { group.tap(); sleep(3) }; shot("down again") }
    }
    func test2Ticket() {
        open("/past/bucket"); shot("tickets")
        let t = any("Run a marathon")
        film("ticket pulled back") { swipe(t, by: 60, speed: 200, hold: 0.3); sleep(1) }
        film("ticket torn") { swipe(t, by: 240, speed: 700); sleep(2) }; shot("ticket torn")
        film("ticket joined") { app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Undo'")).firstMatch.tap(); sleep(2) }; shot("ticket joined")
        open("/past/rejections"); shot("rejection jar")
    }
    func test3Jar() {
        film("jar") { open("/past/item/h11", moments("{\"jar:h11\":3}")) }; shot("hour jar")
        film("stickers placed") { open("/past/achievements", moments("{\"stickers\":0}")) }; shot("sticker page")
    }
    func test4Month() {
        let m = String(day(0).prefix(7))
        open("/month-close/\(m)", ["-LTStep", "3"]); sleep(1); shot("stickers")
        let s = any("New achievement")
        if s.exists { film("peel") { swipe(s, by: 0, -150, speed: 250); sleep(2) }; shot("peeled") }
        for _ in 0..<5 { for w in ["Next", "Save and continue"] { let n = button(w); if n.exists { n.tap(); sleep(1); break } } }
        shot("last question")
        for w in ["Close the month", "Continue to", "Set up", "Done", "Save"] { let b = button(w); if b.exists && b.isHittable { b.tap(); break } }
        sleep(1); shot("calendar page")
        film("torn halfway") { at(0.2, 0.25).press(forDuration: 0.02, thenDragTo: at(0.5, 0.27), withVelocity: 250, thenHoldForDuration: 0.4); sleep(1) }
        shot("half torn")
        film("torn") { button("Tear it off").tap(); usleep(1_600_000) }; shot("after the page")
    }
    func test5Safe() {
        let y = Calendar.current.component(.year, from: Date())
        open("/past/year/\(y - 1)"); sleep(1); shot("a year")
    }
    func test6Voice() {
        addUIInterruptionMonitor(withDescription: "mic") { a in a.buttons.element(boundBy: a.buttons.count - 1).tap(); return true }
        open("/record/\(day(0))"); shot("record"); button("Record").tap(); see("Recording")
        film("voice ring") { sleep(2) }; shot("recording")
    }
    func test7Yearbook() {
        let y = day(-1).prefix(4), before = Int(y)! - 1
        // As if only the months of the year before had been printed so far.
        film("strip prints") { open("/yearbook", moments("{\"book\":\(before)12}") + ["-LTOwner", "Sam"]); sleep(3) }; shot("yearbook")
        app.swipeUp(); sleep(1); shot("the strip further down"); app.swipeDown(); sleep(1)
        film("years") { button("Previous year").tap(); sleep(2) }; shot("the year before")
        film("book made") { button("Digital book").tap(); sleep(6) }; shot("book shared")
    }
    func test8Books() {
        open("/lookback", ["-LTBook", String(day(-1).prefix(4)), "-LTOwner", "Sam"]); sleep(40); shot("books saved")
    }
}
