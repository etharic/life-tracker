import Foundation

/// The file's name, written inside the file itself without touching the picture or the sound. It makes the file one of its
/// own: Google Photos keeps a single copy of identical files, and the same photo may be in the library already.
struct Label {
  /// Where in the file the new bytes go.
  let at: Int
  let bytes: Data

  init(_ name: String, created: Date, head: Data, size: Int) {
    let text = Data(name.utf8)
    if head.starts(with: [0xFF, 0xD8]) { // JPEG: a comment behind the first block, so that block stays first and nothing that is counted from a later one moves
      var bytes = Data(), at = 2
      if head.count > 5, head[2] == 0xFF, (0xE0...0xE1).contains(head[3]) { at = 4 + Int(head[4]) << 8 + Int(head[5]) }
      if head.range(of: Data("Exif\0\0".utf8)) == nil { bytes += Self.dated(created) }
      bytes += Self.join([Data([0xFF, 0xFE]), Self.big(text.count + 2, 2), text])
      self.at = min(at, size); self.bytes = bytes
    } else if head.starts(with: [0x89, 0x50, 0x4E, 0x47]) { // PNG: a text block behind the header block
      let body = Data("tEXtComment\0".utf8) + text
      at = 33; bytes = Self.join([Self.big(body.count - 4, 4), body, Self.big(Int(Self.crc(body)), 4)])
    } else if head.count > 8, head[4..<8].elementsEqual("ftyp".utf8) { // HEIC, MP4, MOV: an empty box at the end, which every reader skips
      at = size; bytes = Self.join([Self.big(text.count + 8, 4), Data("free".utf8), text])
    } else { at = size; bytes = text }
  }

  /// A block that says when the picture was taken, for one that does not (the app made its copies without it before 1.47).
  private static func dated(_ when: Date) -> Data {
    let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy:MM:dd HH:mm:ss"
    let time = Self.join([Data(f.string(from: when).utf8), Data([0])])
    // TIFF header; IFD0 with a pointer to the Exif IFD; Exif IFD with DateTimeOriginal (20 characters at offset 44).
    let ifd: [Data] = [big(1, 2), big(0x8769, 2), big(4, 2), big(1, 4), big(26, 4), big(0, 4)]
    let exif: [Data] = [big(1, 2), big(0x9003, 2), big(2, 2), big(20, 4), big(44, 4), big(0, 4), time]
    let body = join([Data("Exif\0\0".utf8), Data("MM".utf8), big(42, 2), big(8, 4)] + ifd + exif)
    return join([Data([0xFF, 0xE1]), big(body.count + 2, 2), body])
  }
  private static func join(_ parts: [Data]) -> Data {
    var all = Data()
    for p in parts { all.append(p) }
    return all
  }
  private static func big(_ n: Int, _ count: Int) -> Data { Data((0..<count).map { UInt8(truncatingIfNeeded: n >> (8 * (count - 1 - $0))) }) }
  private static func crc(_ data: Data) -> UInt32 {
    var c: UInt32 = 0xFFFF_FFFF
    for b in data {
      c ^= UInt32(b)
      for _ in 0..<8 { c = c & 1 == 1 ? 0xEDB8_8320 ^ (c >> 1) : c >> 1 }
    }
    return ~c
  }
}
