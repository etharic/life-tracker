import AVFoundation
import ImageIO
import UIKit
import UniformTypeIdentifiers

struct MediaError: LocalizedError {
  let errorDescription: String?
  init(_ text: String) { errorDescription = text }
}

enum Pictures {
  /// Decoded at the small size, so a large photo never has to fit in memory. Returns the small picture's width and height.
  static func thumbnail(_ source: URL, _ target: URL, _ edge: Int, _ video: Bool) async throws -> [Int] {
    let image: CGImage
    if video {
      let maker = AVAssetImageGenerator(asset: AVURLAsset(url: source))
      maker.appliesPreferredTrackTransform = true
      maker.maximumSize = CGSize(width: edge, height: edge)
      // Half a second in, past a black fade-in; a shorter one gives its last picture.
      let length = try await maker.asset.load(.duration).seconds
      image = try await maker.image(at: CMTime(seconds: min(0.5, length / 2), preferredTimescale: 600)).image
    } else {
      let how: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                  kCGImageSourceThumbnailMaxPixelSize: edge]
      guard let from = CGImageSourceCreateWithURL(source as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
            let small = CGImageSourceCreateThumbnailAtIndex(from, 0, how as CFDictionary) else { throw MediaError("This picture cannot be read.") }
      image = small
    }
    let data = NSMutableData()
    guard let to = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil) else { throw MediaError("No small picture could be made.") }
    CGImageDestinationAddImage(to, image, [kCGImageDestinationLossyCompressionQuality: 0.7] as CFDictionary)
    guard CGImageDestinationFinalize(to) else { throw MediaError("No small picture could be made.") }
    try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
    try (data as Data).write(to: target, options: .atomic)
    return [image.width, image.height]
  }

  static func film(_ source: URL, _ target: URL, _ title: String, _ detail: String, _ created: Date) async throws {
    let asset = AVURLAsset(url: source)
    guard let track = try await asset.loadTracks(withMediaType: .audio).first else { throw MediaError("This recording has no sound.") }
    let length = try await asset.load(.duration), format = try await track.load(.formatDescriptions).first
    // The app's own recordings are AAC already: their sound goes over untouched.
    let aac = format.map { CMFormatDescriptionGetMediaSubType($0) == kAudioFormatMPEG4AAC } ?? false
    try? FileManager.default.removeItem(at: target)
    try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)

    let reader = try AVAssetReader(asset: asset)
    let sound = AVAssetReaderTrackOutput(track: track, outputSettings: aac ? nil : [AVFormatIDKey: kAudioFormatLinearPCM])
    sound.alwaysCopiesSampleData = false
    reader.add(sound)

    let writer = try AVAssetWriter(outputURL: target, fileType: .mp4)
    writer.shouldOptimizeForNetworkUse = true
    let date = AVMutableMetadataItem()
    date.identifier = .commonIdentifierCreationDate
    date.value = ISO8601DateFormatter().string(from: created) as NSString
    writer.metadata = [date]
    let size = CGSize(width: 1280, height: 720)
    let video = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: size.width, AVVideoHeightKey: size.height])
    let frames = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: size.width, kCVPixelBufferHeightKey as String: size.height])
    let audio = aac ? AVAssetWriterInput(mediaType: .audio, outputSettings: nil, sourceFormatHint: format)
      : AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 96000])
    writer.add(video); writer.add(audio)
    guard writer.startWriting(), reader.startReading() else { throw writer.error ?? reader.error ?? MediaError("The recording could not be prepared.") }
    writer.startSession(atSourceTime: .zero)

    let still = try picture(title, detail, size, frames.pixelBufferPool)
    // One picture a second: no player stumbles over that, and it weighs almost nothing.
    let last = max(1, Int(length.seconds.rounded(.up)))
    async let seen: Void = feed(video, "picture") { n in
      n > last ? nil : { frames.append(still, withPresentationTime: n == last ? length : CMTime(value: CMTimeValue(n), timescale: 1)) }
    }
    async let heard: Void = feed(audio, "sound") { _ in sound.copyNextSampleBuffer().map { b in { audio.append(b) } } }
    _ = await (seen, heard)
    if reader.status == .failed { writer.cancelWriting(); throw reader.error ?? MediaError("The recording could not be read.") }
    writer.endSession(atSourceTime: length)
    await writer.finishWriting()
    guard writer.status == .completed else { throw writer.error ?? MediaError("The recording could not be prepared.") }
  }

  /// Gives an input what it asks for until there is nothing more, or it fails.
  private static func feed(_ input: AVAssetWriterInput, _ name: String, _ next: @escaping (Int) -> (() -> Bool)?) async {
    await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
      var n = 0, over = false
      input.requestMediaDataWhenReady(on: DispatchQueue(label: "lifetracker.\(name)")) {
        while !over, input.isReadyForMoreMediaData {
          if let add = next(n), add() { n += 1 } else { over = true; input.markAsFinished(); done.resume() }
        }
      }
    }
  }

  private static func picture(_ title: String, _ detail: String, _ size: CGSize, _ pool: CVPixelBufferPool?) throws -> CVPixelBuffer {
    var made: CVPixelBuffer?
    guard let pool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) == kCVReturnSuccess, let buffer = made else { throw MediaError("No picture could be made.") }
    CVPixelBufferLockBaseAddress(buffer, []); defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard let c = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: Int(size.width), height: Int(size.height), bitsPerComponent: 8,
                            bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpace(name: CGColorSpace.sRGB)!,
                            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { throw MediaError("No picture could be made.") }
    c.translateBy(x: 0, y: size.height); c.scaleBy(x: 1, y: -1)
    UIGraphicsPushContext(c); defer { UIGraphicsPopContext() }
    UIColor(red: 0.984, green: 0.961, blue: 0.925, alpha: 1).setFill()
    c.fill(CGRect(origin: .zero, size: size))
    func write(_ text: String, _ y: CGFloat, _ font: UIFont, _ color: UIColor) {
      let p = NSMutableParagraphStyle(); p.alignment = .center
      (text as NSString).draw(in: CGRect(x: 80, y: y, width: size.width - 160, height: font.lineHeight * 1.2), withAttributes: [.font: font, .foregroundColor: color, .paragraphStyle: p])
    }
    let ink = UIColor(red: 0.17, green: 0.15, blue: 0.13, alpha: 1)
    write(title, 290, .systemFont(ofSize: 64, weight: .semibold), ink)
    write(detail, 385, .systemFont(ofSize: 36), ink.withAlphaComponent(0.65))
    return buffer
  }
}
