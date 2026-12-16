import AVFoundation
import Foundation

@main struct ContinuationCheck {
  static func main() throws {
    let fm = FileManager.default
    let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try fm.createDirectory(at: root, withIntermediateDirectories: true)
    defer { try? fm.removeItem(at: root) }
    let original = root.appendingPathComponent("audio.caf")
    let format = AVAudioFormat(
      commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: false)!
    func store(_ values: [Int16], _ file: URL) throws {
      let audio = try AVAudioFile(
        forWriting: file, settings: format.settings, commonFormat: .pcmFormatInt16,
        interleaved: false)
      let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(values.count))!
      out.frameLength = out.frameCapacity
      for (i, s) in values.enumerated() { out.int16ChannelData![0][i] = s }
      try audio.write(from: out)
      audio.close()
    }
    func verify(_ expected: [Int16]) throws {
      let file = try ContinuationRecording.read(original)
      precondition(file.length == expected.count)
      let data = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 16384)!
      var position = 0
      while position < expected.count {
        try file.read(into: data)
        precondition(data.frameLength > 0)
        for i in 0..<Int(data.frameLength) {
          precondition(data.int16ChannelData![0][i] == expected[position + i])
        }
        position += Int(data.frameLength)
      }
      precondition(position == expected.count)
    }
    let first = (0..<86003).map { Int16(truncatingIfNeeded: $0) }
    let extra = (0..<37099).map { Int16(truncatingIfNeeded: -$0) }
    try store(first, original)
    let continuation = try ContinuationRecording(root: root)
    precondition(continuation.offset == Double(first.count) / 16000)
    try store(extra, continuation.current)
    try verify(first)
    try ContinuationRecording.finish(root: root)
    try verify(first + extra)
    // Simulate a crash after replacement and before part cleanup.
    try String(first.count).write(
      to: continuation.folder.appendingPathComponent("frames"), atomically: true, encoding: .utf8)
    try store(extra, continuation.current)
    try ContinuationRecording.finish(root: root)
    try verify(first + extra)
    _ = try ContinuationRecording(root: root)
    try ContinuationRecording.finish(root: root)
    try verify(first + extra)
    let last = try ContinuationRecording(root: root)
    try store(first, last.current)
    try ContinuationRecording.finish(root: root)
    try verify(first + extra + first)
    print("RESUME, PCM IDENTITY AND CRASH RECOVERY OK")
  }
}
