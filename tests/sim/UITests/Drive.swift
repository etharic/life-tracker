import XCTest

/** The copy in Google Drive with the pretend one of drive.mjs: filled, emptied behind the app's back, and brought back. */
final class Drive: Sim {
    @discardableResult private func ask(_ what: String) -> [String: Any] {
        var said = Data(); let done = expectation(description: what)
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:8766/behind/\(what)")!) { d, _, _ in said = d ?? Data(); done.fulfill() }.resume()
        wait(for: [done], timeout: 60); return (try? JSONSerialization.jsonObject(with: said)) as? [String: Any] ?? [:]
    }
    private var files: Int { ask("state")["files"] as? Int ?? 0 }
    /** Waits until nothing more arrives. */
    private func settled() -> Int {
        var n = -1, now = files; for _ in 0..<40 { if now == n && n > 0 { break }; n = now; sleep(5); now = files }; return now
    }
    private func write(_ s: String) {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX")
        open("/close-day/\(f.string(from: Date().addingTimeInterval(-2 * 86400)))"); let more = app.textViews.firstMatch; more.tap(); more.typeText(s); sleep(1)
        XCUIDevice.shared.press(.home); sleep(6)
    }
    func test1Fills() {
        open("/drive"); let n = settled(); print("NOTE Drive has \(n) files"); XCTAssertGreaterThan(n, 14)
        see("Up to date", 30); see("Everything had arrived"); shot("up to date"); app.terminate()
        _ = ask("state"); open(); sleep(4); app.terminate(); print("NOTE opened with nothing new: \(ask("state")["requests"] ?? "")")
        write(" One line more."); print("NOTE one day changed: \(ask("state")["requests"] ?? "")"); app.terminate()
    }
    func test2Emptied() {
        let before = files; ask("empty"); XCTAssertEqual(files, 0)
        write(" And another."); open("/drive"); let n = settled(); print("NOTE filled again with \(n) of \(before)"); XCTAssertGreaterThanOrEqual(n, before)
        see("Up to date", 30); shot("filled again"); app.terminate()
    }
    func test3Back() {
        app.terminate(); sleep(1); ask("wipe")
        app.launchArguments = []; app.launch()
        film("bringing back") { sleep(5) }; shot("bringing back")
        see("Commitments", 120); sleep(6); shot("brought back"); app.terminate()
        let r = ask("compare"); print("NOTE after the restore: \(r)")
        XCTAssertGreaterThan(r["files"] as? Int ?? 0, 100); XCTAssertEqual((r["missing"] as? [String]) ?? ["?"], []); XCTAssertEqual((r["other"] as? [String]) ?? ["?"], [])
        open("/streak"); shot("same streak")
    }
    func test4Document() {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX")
        open("/day/\(f.string(from: Date().addingTimeInterval(-3 * 86400)))"); see("Train ticket"); any("Train ticket").tap(); sleep(12); shot("the document")
    }
}
