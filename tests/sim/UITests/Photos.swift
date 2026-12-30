import XCTest

/** From the invitation to Google Photos and back, with the pretend Pixel of pixel.mjs. */
final class Photos: Sim {
    private func tell(_ path: String) -> String {
        var said = ""; let done = expectation(description: path)
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:8765/\(path)")!) { d, _, _ in said = String(decoding: d ?? Data(), as: UTF8.self); done.fulfill() }.resume()
        wait(for: [done], timeout: 10); return said
    }
    private func paste() {
        let ok = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow Paste"]
        if ok.waitForExistence(timeout: 4) { ok.tap() }
    }
    func test1Connect() {
        let old = Self.yesterday
        open("/day/\(old)"); sleep(2); shot("day before")
        open("/photos"); shot("not connected")
        UIPasteboard.general.string = "https://site.example/join#u=http%3A%2F%2F127.0.0.1%3A8765&r=test&k=" + String(repeating: "11", count: 32)
        button("Use the invitation").tap(); paste()
        see("on the way", 15); shot("connected"); sleep(25); shot("sent")
        app.terminate(); XCTAssertEqual(tell("day"), "3")
        open("/photos"); see("Everything is there", 20); shot("there")
        open("/day/\(old)"); sleep(2); shot("day after")
    }
    static var yesterday: String {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX")
        return f.string(from: Date().addingTimeInterval(-86400))
    }
}
