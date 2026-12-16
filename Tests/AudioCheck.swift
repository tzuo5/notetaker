import AVFoundation
import CoreAudio
import Foundation

// Never access the microphone or start a system tap from the automated suite.
@main struct AudioCheck {
  @MainActor static func main() async throws {
    let suite = "notetaker.tests.\(UUID().uuidString)"
    let prefs = UserDefaults(suiteName: suite)!
    defer { prefs.removePersistentDomain(forName: suite) }
    let player = "org.example.Player"
    let app = LessonInput.application(bundle: player, name: "Player")
    func previous(_ source: String, _ scope: String, _ id: String) {
      let saved = LessonInput.options(in: prefs)
      precondition(saved["source"] as? String == source)
      precondition(saved["scope"] as? String == scope)
      precondition(saved["bundle"] as? String == id)
    }
    previous("microphone", "application", "")
    app.remember(in: prefs)
    previous("application", "application", player)
    LessonInput.microphone.remember(in: prefs)
    previous("microphone", "application", player)
    LessonInput.all.remember(in: prefs)
    previous("all", "all", player)
    let missing = "does.not.exist.\(UUID().uuidString)"
    for source in ["application", "", "typo"] {
      do {
        _ = try LessonInput.resolve(source: source, bundle: missing)
        preconditionFailure("Missing players and invalid modes must never expand capture")
      } catch is Problem {}
    }
    let mic = try LessonInput.resolve(source: "microphone", bundle: player)
    let global = try LessonInput.resolve(source: "all", bundle: player)
    precondition(!mic.computer && app.computer && global.computer)
    let capture = ComputerAudio()
    precondition((try? capture.description(for: mic)) == nil)
    let selected = try capture.description(for: app)
    precondition(selected.isPrivate && selected.isMixdown && !selected.isExclusive)
    precondition(selected.isProcessRestoreEnabled && selected.muteBehavior == .unmuted)
    precondition(Set(selected.bundleIDs) == Set([player, player + ".helper"]))
    let all = try capture.description(for: global)
    precondition(all.isExclusive && all.isPrivate && all.muteBehavior == .unmuted)
    precondition(
      all.bundleIDs.contains(Bundle.main.bundleIdentifier ?? "io.github.tzuo5.notetaker"))
    capture.stop()
    capture.stop()

    var listening = ListeningState(start: 10)
    precondition(listening.status(at: 10) == "waiting")
    precondition(listening.status(at: 16) == "silent")
    listening.lastSound = 18
    precondition(listening.status(at: 18.1) == "sound")
    precondition(listening.status(at: 23.8) == "sound")
    precondition(listening.status(at: 24) == "silent")
    listening.lastSound = 184
    precondition(listening.status(at: 184.1) == "sound")
    print("AUDIO SCOPE, PRIVACY, RESTORE AND SILENCE OK")
    try await checkConnection()

    for rate in [44100.0, 48000.0] {
      for interleaved in [true, false] {
        try checkPCM(rate: rate, interleaved: interleaved)
      }
    }
  }

  static func checkConnection() async throws {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(
      UUID().uuidString + ".caf")
    defer { try? FileManager.default.removeItem(at: url) }
    let fmt = AVAudioFormat(
      commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: false)!
    let file = try AVAudioFile(forWriting: url, settings: fmt.settings)
    file.close()
    var attempts = 0
    let value = try ComputerAudio.connect(url: url) {
      attempts += 1
      if attempts == 1 { throw ComputerAudio.ConnectionTimedOut() }
      return "connected"
    }
    precondition(attempts == 2 && value == "connected")
    attempts = 0
    do {
      try ComputerAudio.connect(url: url) {
        attempts += 1
        throw Problem("Access denied")
      }
    } catch is Problem {}
    precondition(attempts == 1)
    let cancelled = Task.detached {
      try ComputerAudio.connect(url: url) {
        precondition(!Task.isCancelled)
        withUnsafeCurrentTask { $0?.cancel() }
        throw ComputerAudio.ConnectionTimedOut()
      }
    }
    do {
      _ = try await cancelled.value
      preconditionFailure("A cancelled connection must not be restarted")
    } catch is CancellationError {}
    let written = try AVAudioFile(forWriting: url, settings: fmt.settings)
    let buf = AVAudioPCMBuffer(pcmFormat: written.processingFormat, frameCapacity: 100)!
    buf.frameLength = 100
    try written.write(from: buf)
    written.close()
    attempts = 0
    do {
      try ComputerAudio.connect(url: url) {
        attempts += 1
        throw ComputerAudio.ConnectionTimedOut()
      }
    } catch is ComputerAudio.ConnectionTimedOut {}
    precondition(attempts == 1)
    print("CONNECTION TIMEOUT, DENIAL, CANCELLATION AND AUDIO PRESERVATION OK")
  }

  static func checkPCM(rate: Double, interleaved: Bool) throws {
    let src = AVAudioFormat(
      commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: 2, interleaved: interleaved)!
    let dst = AVAudioFormat(
      commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: false)!
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(
      UUID().uuidString + ".caf")
    defer { try? FileManager.default.removeItem(at: file) }
    var signals = 0
    let audio = try AudioPipe(input: src, format: dst, url: file, signal: { signals += 1 }) {
      fatalError($0.localizedDescription)
    }
    let frames = Int(rate / 100)
    // 3s of silence followed by a tone present only in the right channel.
    let pcm = AVAudioPCMBuffer(pcmFormat: src, frameCapacity: AVAudioFrameCount(frames))!
    for segment in 0..<400 {
      pcm.frameLength = AVAudioFrameCount(frames)
      for i in 0..<frames {
        let signal = segment < 300 ? 0 : 0.25 * sin(Double(i) * 2 * Double.pi * 500 / rate)
        pcm.floatChannelData![0][i * pcm.stride] = 0
        pcm.floatChannelData![interleaved ? 0 : 1][i * pcm.stride + (interleaved ? 1 : 0)] = Float(
          signal)
      }
      audio.push(pcm)
    }
    audio.close()
    let saved = try AVAudioFile(forReading: file)
    precondition(abs(saved.length - 64000) < 100, "Missing audio or timestamp drift")
    precondition(signals >= 1, "Right channel was dropped")
    func peak(at start: AVAudioFramePosition) throws -> Float {
      saved.framePosition = start
      let buf = AVAudioPCMBuffer(pcmFormat: saved.processingFormat, frameCapacity: 1024)!
      try saved.read(into: buf)
      return UnsafeBufferPointer(start: buf.floatChannelData![0], count: Int(buf.frameLength))
        .map(abs).max() ?? 0
    }
    let before = try peak(at: 16000)
    let after = try peak(at: 56000)
    precondition(before < 0.0001 && after > 0.05)
    print("STEREO → MONO CAF OK", Int(rate), interleaved ? "interleaved" : "planar")
  }
}
