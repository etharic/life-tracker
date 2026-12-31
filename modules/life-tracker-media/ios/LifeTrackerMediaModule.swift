import ExpoModulesCore

/// Small pictures of the journal's photos and videos, and the way of the originals to the Pixel. What waits and what is
/// done with it is decided in src/photos.
public final class LifeTrackerMediaModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LifeTrackerMedia")
    Events("onChange")

    OnCreate { DispatchQueue.main.async { Spy.start() } ; Task { @MainActor [weak self] in Courier.shared.changed = { self?.sendEvent("onChange", [:]) } } }

    AsyncFunction("thumbnail") { (source: URL, target: URL, edge: Int, video: Bool) async throws -> [Int] in
      try await Pictures.thumbnail(source, target, edge, video)
    }
    /// A recording as Google Photos can hold it: a picture with the date, and the sound.
    AsyncFunction("recordingToVideo") { (source: URL, target: URL, title: String, detail: String, created: Double) async throws in
      try await Pictures.film(source, target, title, detail, Date(timeIntervalSince1970: created / 1000))
    }

    /// One question to the Pixel. Code 0: it did not answer; 401: this phone is not known to it.
    AsyncFunction("ask") { (pairing: Pairing, method: String, path: String, body: String) async -> [String: Any] in
      let a = await Courier.shared.ask(pairing, method, path, Data(body.utf8))
      return ["code": a.code, "body": String(decoding: a.body, as: UTF8.self)]
    }
    /// Reconnects to what iOS sent while the app was closed, and hands over again what is left.
    AsyncFunction("start") { (pairing: Pairing) async in await Courier.shared.start(pairing) }
    AsyncFunction("send") { (source: URL, item: Item) async throws in try await Courier.shared.send(source, item) }
    AsyncFunction("sending") { () async -> [[String: Any]] in await Courier.shared.sending() }
    AsyncFunction("forget") { (id: String) async in await Courier.shared.forget(id) }
    /// False when a part of it has already left.
    AsyncFunction("cancel") { (id: String) async -> Bool in await Courier.shared.cancel(id) }
    AsyncFunction("stop") { () async in await Courier.shared.stop() }
    Function("free") { () -> Double in Courier.freeSpace() }
  }
}

struct Pairing: Record {
  @Field var relay: String = ""
  @Field var relayKey: String = ""
  @Field var secret: String = ""
}

struct Item: Record {
  @Field var id: String = ""
  @Field var name: String = ""
  @Field var album: String = ""
  @Field var created: Double = 0
  @Field var backlog: Bool = false
}
