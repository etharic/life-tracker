import CryptoKit
import Foundation

/// What Photo Bridge's senders do, for Life Tracker's files: cut into parts, sealed with a key only this phone and the Pixel
/// have, and handed to iOS, which sends them on Wi-Fi even while the app is closed. A part's file is there until the Pixel has
/// confirmed it, so the folder is the list of what is left. iOS never starts the app for this: it learns the rest when it opens.
@MainActor final class Courier: NSObject {
  static let shared = Courier()
  private static let part = 64 << 20, segment = 1 << 20
  struct Answer { var code: Int, body = Data() }
  private struct Staged: Codable { var id, name, album: String, size, created, chunkSize: Int, sha256: String, chunkHashes: [String], backlog: Bool }

  var changed: () -> Void = {}
  private var pairing: Pairing?
  private var bodies: [ObjectIdentifier: Data] = [:]
  private let folder = URL.applicationSupportDirectory.appending(path: "LifeTrackerMedia")

  private lazy var session = transfers("com.etharic.lifetracker.media", patience: 180)
  /// Older files wait in line until the Pixel wants them, for hours if need be, and never hold up today's.
  private lazy var older = transfers("com.etharic.lifetracker.media.older", patience: 6 * 3600)
  private func transfers(_ name: String, patience: TimeInterval) -> URLSession {
    let c = URLSessionConfiguration.background(withIdentifier: name)
    c.isDiscretionary = false
    c.sessionSendsLaunchEvents = false
    c.allowsCellularAccess = false
    c.allowsExpensiveNetworkAccess = false
    c.timeoutIntervalForRequest = patience
    c.timeoutIntervalForResource = 7 * 24 * 3600
    c.httpMaximumConnectionsPerHost = 2
    c.urlCache = nil
    return URLSession(configuration: c, delegate: self, delegateQueue: .main)
  }
  private let direct: URLSession = {
    let c = URLSessionConfiguration.ephemeral
    c.timeoutIntervalForRequest = 40 // the relay waits up to 20 seconds for the Pixel
    return URLSession(configuration: c)
  }()
  private func tasks() async -> [URLSessionTask] { await session.allTasks + older.allTasks }

  func start(_ p: Pairing) async {
    let new = pairing == nil
    pairing = p
    if new {
      try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      var away = URLResourceValues(); away.isExcludedFromBackup = true
      var f = folder; try? f.setResourceValues(away)
      for left in contents() where left.hasPrefix("making-") { try? FileManager.default.removeItem(at: folder.appending(path: left)) }
      _ = (session, older)
    }
    var running = Set<String>()
    for t in await tasks() where t.state != .completed && t.state != .canceling {
      // The app is open: do not sit out the rest of a delay.
      if let begin = t.earliestBeginDate, begin > .now { t.cancel() } else if let key = t.taskDescription { running.insert(key) }
    }
    for id in contents() { if let item = staged(id) { for n in left(item) where !running.contains("\(id)/\(n)") { submit(item, n) } } }
  }

  /// Prepares one file. Doing it again for the same one changes nothing.
  func send(_ source: URL, _ i: Item) async throws {
    guard let pairing else { throw MediaError("Not connected.") }
    if staged(i.id) != nil { return }
    let work = folder.appending(path: "making-\(i.id)"), name = i.name, created = i.created, key = try Self.key(pairing)
    try? FileManager.default.removeItem(at: work)
    try FileManager.default.createDirectory(at: work, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: work) }
    let made = try await Task.detached(priority: .utility) { try Self.cut(source, work, name, Date(timeIntervalSince1970: created / 1000), key) }.value
    let item = Staged(id: i.id, name: i.name, album: i.album, size: made.size, created: Int(i.created), chunkSize: Self.part, sha256: made.sha, chunkHashes: made.parts, backlog: i.backlog)
    try JSONEncoder().encode(item).write(to: work.appending(path: "item.json"))
    try FileManager.default.moveItem(at: work, to: folder.appending(path: i.id))
    for n in made.parts.indices { submit(item, n) }
  }

  /// `left`: how many parts the Pixel has not confirmed. `state`: what it last said about the whole file; `problem`: what it refused.
  func sending() -> [[String: Any]] {
    contents().compactMap(staged).map { ["id": $0.id, "left": left($0).count, "state": note($0.id, "state"), "problem": note($0.id, "problem")] }
  }
  func forget(_ id: String) async {
    for t in await tasks() where t.taskDescription?.hasPrefix(id + "/") == true { t.cancel() }
    try? FileManager.default.removeItem(at: folder.appending(path: id))
  }
  func cancel(_ id: String) async -> Bool {
    guard let item = staged(id) else { return true }
    let mine = await tasks().filter { $0.taskDescription?.hasPrefix(id + "/") == true }
    if left(item).count < item.chunkHashes.count || mine.contains(where: { $0.countOfBytesSent > 0 }) { return false }
    await forget(id)
    return true
  }
  func stop() async {
    for t in await tasks() { t.cancel() }
    try? FileManager.default.removeItem(at: folder)
    pairing = nil
  }
  nonisolated static func freeSpace() -> Double {
    Double((try? URL.homeDirectory.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]).volumeAvailableCapacityForImportantUsage) ?? 0)
  }

  // MARK: Files

  private func contents() -> [String] { (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [] }
  private func staged(_ id: String) -> Staged? { try? JSONDecoder().decode(Staged.self, from: Data(contentsOf: folder.appending(path: "\(id)/item.json"))) }
  private func left(_ i: Staged) -> [Int] { i.chunkHashes.indices.filter { FileManager.default.fileExists(atPath: folder.appending(path: "\(i.id)/\($0)").path) } }
  private func note(_ id: String, _ what: String) -> String { (try? String(contentsOf: folder.appending(path: "\(id)/\(what)"), encoding: .utf8)) ?? "" }
  private func note(_ id: String, _ what: String, _ text: String) { try? Data(text.utf8).write(to: folder.appending(path: "\(id)/\(what)"), options: .atomic) }

  nonisolated private static func cut(_ source: URL, _ folder: URL, _ name: String, _ created: Date, _ key: SymmetricKey) throws -> (size: Int, sha: String, parts: [String]) {
    let file = try FileHandle(forReadingFrom: source); defer { try? file.close() }
    let size = Int(try file.seekToEnd()); try file.seek(toOffset: 0)
    let label = Label(name, created: created, head: try file.read(upToCount: 65_536) ?? Data(), size: size)
    try file.seek(toOffset: 0)
    var whole = SHA256(), part = SHA256(), parts: [String] = [], out: FileHandle?, filled = 0, total = 0, waiting = Data()
    func flush() throws { if !waiting.isEmpty { try out!.write(contentsOf: Self.close(waiting, key)); waiting.removeAll(keepingCapacity: true) } }
    func end() throws { try flush(); try out?.close(); out = nil; parts.append(Self.hex(part.finalize())); part = SHA256(); filled = 0 }
    func add(_ data: Data) throws {
      total += data.count
      var rest = data[...]
      while !rest.isEmpty {
        if out == nil {
          let url = folder.appending(path: "\(parts.count)")
          try Data().write(to: url); out = try FileHandle(forWritingTo: url)
        }
        let piece = rest.prefix(min(Self.part - filled, segment - waiting.count))
        waiting.append(piece); whole.update(data: piece); part.update(data: piece)
        filled += piece.count; rest = rest.dropFirst(piece.count)
        if waiting.count == segment { try flush() }
        if filled == Self.part { try end() }
      }
    }
    func copy(_ count: Int) throws {
      var open = count
      while open > 0 {
        let n = try autoreleasepool { () -> Int in
          guard let d = try file.read(upToCount: min(open, segment)), !d.isEmpty else { return 0 }
          try add(d); return d.count
        }
        if n == 0 { throw MediaError("The file ended too early.") }
        open -= n
      }
    }
    guard size > 0 else { throw MediaError("The file is empty.") }
    try copy(label.at); try add(label.bytes); try copy(size - label.at)
    if filled > 0 { try end() }
    return (total, hex(whole.finalize()), parts)
  }

  // MARK: The Pixel, as in Photo Bridge (sender/Sources/Pixel.swift)

  nonisolated private static func hex(_ d: SHA256.Digest) -> String { d.map { String(format: "%02x", $0) }.joined() }
  nonisolated private static func key(_ p: Pairing) throws -> SymmetricKey {
    let b = stride(from: 0, to: p.secret.count, by: 2).compactMap { UInt8(p.secret.dropFirst($0).prefix(2), radix: 16) }
    guard b.count == 32 else { throw MediaError("Not connected.") }
    return SymmetricKey(data: b)
  }
  nonisolated private static func close(_ plain: Data, _ key: SymmetricKey) throws -> Data { try AES.GCM.seal(plain, using: key).combined! }

  private func request(_ p: Pairing, _ method: String, _ path: String, _ headers: [String: String] = [:], _ length: Int) throws -> URLRequest {
    guard let relay = URL(string: p.relay) else { throw MediaError("Not connected.") }
    var r = URLRequest(url: relay.appending(path: "send"))
    r.httpMethod = "POST"
    r.setValue("Bearer \(p.relayKey)", forHTTPHeaderField: "Authorization")
    let call = try JSONSerialization.data(withJSONObject: ["m": method, "p": path, "h": headers, "n": length] as [String: Any])
    r.setValue(try Self.close(call, Self.key(p)).base64EncodedString(), forHTTPHeaderField: "X-Call")
    return r
  }
  private func answer(_ p: Pairing, _ response: URLResponse?, _ body: Data?) -> Answer {
    let code = (response as? HTTPURLResponse)?.statusCode ?? 0
    if code == 401 || (code == 200 && body == Data("refused".utf8)) { return Answer(code: 401) }
    guard code == 200, let body, let sealed = Data(base64Encoded: body), let key = try? Self.key(p), let box = try? AES.GCM.SealedBox(combined: sealed),
          let plain = try? AES.GCM.open(box, using: key), let a = try? JSONSerialization.jsonObject(with: plain) as? [String: Any],
          let inner = a["code"] as? Int, let text = a["body"] as? String else { return Answer(code: 0) }
    return Answer(code: inner, body: Data(text.utf8))
  }
  func ask(_ p: Pairing, _ method: String, _ path: String, _ plain: Data) async -> Answer {
    do {
      let key = try Self.key(p); var sealed = Data()
      for start in stride(from: 0, to: plain.count, by: Self.segment) { sealed.append(try Self.close(plain.subdata(in: start..<min(start + Self.segment, plain.count)), key)) }
      let (data, response) = try await direct.upload(for: request(p, method, path, [:], plain.count), from: sealed)
      return answer(p, response, data)
    } catch { return Answer(code: 0) }
  }

  private func submit(_ i: Staged, _ n: Int, delay: TimeInterval = 0) {
    var about: [String: Any] = ["id": i.id, "name": i.name, "group": "", "size": i.size, "created": i.created, "chunkSize": i.chunkSize, "sha256": i.sha256, "album": i.album]
    if i.backlog { about["backlog"] = true }
    guard let pairing, let json = try? JSONSerialization.data(withJSONObject: about),
          var r = try? request(pairing, "PUT", "/v1/items/\(i.id)/chunks/\(n)", ["item": String(decoding: json, as: UTF8.self), "sha256": i.chunkHashes[n]], min(i.chunkSize, i.size - n * i.chunkSize)) else { return }
    if i.backlog { r.setValue(Self.hex(SHA256.hash(data: Data("\(i.id)/\(n)".utf8))), forHTTPHeaderField: "X-Wait") }
    let task = (i.backlog ? older : session).uploadTask(with: r, fromFile: folder.appending(path: "\(i.id)/\(n)"))
    task.taskDescription = "\(i.id)/\(n)"
    if delay > 0 { task.earliestBeginDate = Date(timeIntervalSinceNow: delay) }
    task.resume()
  }

  private func finished(_ key: String, _ got: Answer, _ error: Error?) {
    let p = key.split(separator: "/")
    guard p.count == 2, let n = Int(p[1]), let item = staged(String(p[0])) else { return }
    let said = try? JSONSerialization.jsonObject(with: got.body) as? [String: Any]
    switch got.code {
    case 200:
      note(item.id, "state", said?["state"] as? String ?? "")
      try? FileManager.default.removeItem(at: folder.appending(path: key))
      changed()
    case 0:
      if (error as? URLError)?.code == .cancelled { return }
      submit(item, n, delay: 120)
    case 503, 401: submit(item, n, delay: 900) // full, or cooling down
    case 422: submit(item, n, delay: 30) // damaged on the way
    default:
      note(item.id, "problem", "\(got.code) \(said?["error"] as? String ?? "")")
      changed()
    }
  }
}

// The delegate queue of both sessions is the main queue.
extension Courier: URLSessionDataDelegate {
  nonisolated func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    MainActor.assumeIsolated { bodies[ObjectIdentifier(dataTask), default: Data()].append(data) }
  }
  nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let key = task.taskDescription else { return }
    let response = task.response, id = ObjectIdentifier(task)
    MainActor.assumeIsolated {
      let body = bodies.removeValue(forKey: id)
      finished(key, error == nil ? pairing.map { answer($0, response, body) } ?? Answer(code: 0) : Answer(code: 0), error)
    }
  }
}
