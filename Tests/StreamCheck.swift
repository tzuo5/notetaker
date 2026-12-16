import AVFoundation
import Foundation
import Speech

// Feed recorded PCM through exactly the converter, writer and input stream used by the microphone.
@main struct StreamCheck {
  static func main() async throws {
    let wav = try AVAudioFile(forReading: URL(fileURLWithPath: CommandLine.arguments[1]))
    let path = FileManager.default.temporaryDirectory.appendingPathComponent(
      UUID().uuidString + ".caf")
    defer { try? FileManager.default.removeItem(at: path) }
    let rec = SpeechTranscriber(
      locale: Locale(identifier: "en-US"), preset: .timeIndexedProgressiveTranscription)
    guard let out = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [rec]) else {
      throw Problem("No model")
    }
    let analyzer = SpeechAnalyzer(modules: [rec])
    let audio = try AudioPipe(input: wav.processingFormat, format: out, url: path) { error in
      fatalError(error.localizedDescription)
    }
    let start = Date()
    let results = Task {
      var partial = 0
      var final = 0
      for try await r in rec.results {
        if r.isFinal { final += 1 } else { partial += 1 }
        if final + partial == 1 || (r.isFinal && final == 1) {
          print("First event (\(r.isFinal ? "final" : "partial"))", Date().timeIntervalSince(start))
        }
      }
      return (partial, final)
    }
    let input = Task {
      _ = try await analyzer.analyzeSequence(audio.stream)
      try await analyzer.finalizeAndFinishThroughEndOfInput()
    }
    let paced = CommandLine.arguments.contains("--paced")
    while wav.framePosition < wav.length {
      let buf = AVAudioPCMBuffer(pcmFormat: wav.processingFormat, frameCapacity: 2048)!
      try wav.read(into: buf)
      audio.push(buf)
      if paced {
        let duration = Double(wav.framePosition) / wav.processingFormat.sampleRate
        let delay = max(0, duration - Date().timeIntervalSince(start))
        try await Task.sleep(nanoseconds: UInt64(delay * 1e9))
      }
    }
    audio.close()
    try await input.value
    let counts = try await results.value
    let copy = try AVAudioPlayer(contentsOf: path)
    let expected = Double(wav.length) / wav.processingFormat.sampleRate
    guard abs(copy.duration - expected) < 0.1, counts.0 > 0, counts.1 > 0 else {
      throw Problem("Invalid stream")
    }
    print("Stream OK", counts, "seconds", copy.duration)
  }
}
