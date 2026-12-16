import AVFoundation
import Foundation

// A resumed class never opens its original file for writing. A crash between
// capturing and joining leaves a recoverable part beside the original.
struct ContinuationRecording: Sendable {
  let folder: URL
  let offset: Double
  private let base: URL
  private static func part(_ root: URL) -> URL {
    root.appendingPathComponent("continuation", isDirectory: true)
  }
  static func read(_ url: URL) throws -> AVAudioFile {
    try AVAudioFile(forReading: url, commonFormat: .pcmFormatInt16, interleaved: false)
  }
  init(root: URL) throws {
    let files = FileManager.default
    base = root.appendingPathComponent("audio.caf")
    folder = Self.part(root)
    try Self.finish(root: root)
    let input = try Self.read(base)
    guard input.length > 0, input.processingFormat.channelCount == 1,
      input.processingFormat.sampleRate > 0
    else { throw Problem("现有录音不可用，请新开一堂课。") }
    offset = Double(input.length) / input.processingFormat.sampleRate
    try files.createDirectory(
      at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    try String(input.length).write(
      to: folder.appendingPathComponent("frames"), atomically: true, encoding: .utf8)
  }
  var current: URL { folder.appendingPathComponent("audio.caf") }
  static func finish(root: URL) throws {
    let part = part(root)
    let files = FileManager.default
    let meta = part.appendingPathComponent("frames")
    guard files.fileExists(atPath: meta.path) else { return }
    let base = root.appendingPathComponent("audio.caf")
    let added = part.appendingPathComponent("audio.caf")
    if !files.fileExists(atPath: added.path) {
      try files.removeItem(at: meta)
      return
    }
    guard let count = AVAudioFramePosition(try String(contentsOf: meta, encoding: .utf8)) else {
      throw Problem("续录时间信息缺失，已保留两份音频。")
    }
    let first = try read(base)
    let second = try read(added)
    guard first.processingFormat == second.processingFormat,
      first.processingFormat.channelCount == 1
    else {
      throw Problem("前后录音的采样格式不同，已保留两份音频。")
    }
    if first.length == count && second.length > 0 {
      let temp = part.appendingPathComponent("joined.caf")
      let out = try AVAudioFile(
        forWriting: temp, settings: first.fileFormat.settings, commonFormat: .pcmFormatInt16,
        interleaved: false)
      guard let buffer = AVAudioPCMBuffer(pcmFormat: first.processingFormat, frameCapacity: 65536)
      else { throw Problem("无法准备续录音频缓冲区。") }
      for input in [first, second] {
        while input.framePosition < input.length {
          try input.read(into: buffer)
          guard buffer.frameLength > 0 else { throw Problem("录音不完整，已保留两份音频。") }
          try out.write(from: buffer)
        }
      }
      out.close()
      let verified = try read(temp)
      guard
        verified.length == count + second.length
          && verified.processingFormat == first.processingFormat
      else { throw Problem("合并后录音长度不符，已保留两份音频。") }
      _ = try files.replaceItemAt(base, withItemAt: temp)
    } else if first.length != count + second.length {
      throw Problem("原录音发生了变化，已保留两份音频。")
    }
    // If recovery follows an interruption immediately after atomic replacement,
    // the new file already has both parts. Never append a second time.
    try files.removeItem(at: added)
    try files.removeItem(at: meta)
  }
}
