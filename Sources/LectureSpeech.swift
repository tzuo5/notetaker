import AVFoundation
import Foundation
import Speech

struct Problem: LocalizedError {
  let message: String
  init(_ text: String) { message = text }
  var errorDescription: String? { message }
}

struct Caption: Codable {
  let start: Double
  let end: Double
  let text: String
  let final: Bool
}

// The audio tap only copies frames. Conversion and recording run off the render thread.
final class AudioPipe {
  private let queue = DispatchQueue(label: "Notetaker.audio")
  private let finish: () -> Void
  private let append: (AVAudioPCMBuffer) -> Void
  let stream: AsyncStream<AnalyzerInput>

  init(input: AVAudioFormat, format: AVAudioFormat, url: URL, failure: @escaping (Error) -> Void)
    throws
  {
    guard input.sampleRate > 0, input.channelCount > 0,
      let converter = AVAudioConverter(from: input, to: format)
    else { throw Problem("未找到可用麦克风") }
    let writer = try AVAudioFile(
      forWriting: url, settings: format.settings,
      commonFormat: format.commonFormat, interleaved: format.isInterleaved)
    let (stream, sink) = AsyncStream<AnalyzerInput>.makeStream()
    self.stream = stream
    finish = {
      writer.close()
      sink.finish()
    }
    append = { [queue] buffer in
      guard let copy = AVAudioPCMBuffer(pcmFormat: input, frameCapacity: buffer.frameLength) else {
        return
      }
      copy.frameLength = buffer.frameLength
      let source = UnsafeMutableAudioBufferListPointer(buffer.mutableAudioBufferList)
      for (i, target) in UnsafeMutableAudioBufferListPointer(copy.mutableAudioBufferList)
        .enumerated()
      {
        memcpy(target.mData!, source[i].mData!, Int(source[i].mDataByteSize))
      }
      queue.async {
        let capacity = ceil(Double(copy.frameLength) * format.sampleRate / input.sampleRate) + 64
        guard
          let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(capacity))
        else { return }
        var supplied = false
        var error: NSError?
        converter.convert(to: out, error: &error) { _, status in
          if supplied {
            status.pointee = .noDataNow
            return nil
          }
          supplied = true
          status.pointee = .haveData
          return copy
        }
        if let error {
          failure(error)
          return
        }
        if out.frameLength > 0 {
          do { try writer.write(from: out) } catch {
            failure(error)
            return
          }
          sink.yield(AnalyzerInput(buffer: out))
        }
      }
    }
  }

  func push(_ buffer: AVAudioPCMBuffer) { append(buffer) }
  func close() { queue.sync { finish() } }
}

private final class Microphone {
  let engine = AVAudioEngine()
  var pipe: AudioPipe?

  func start(format: AVAudioFormat, url: URL, failure: @escaping (Error) -> Void) throws
    -> AsyncStream<AnalyzerInput>
  {
    let node = engine.inputNode
    let input = node.outputFormat(forBus: 0)
    let audio = try AudioPipe(input: input, format: format, url: url, failure: failure)
    pipe = audio
    node.installTap(onBus: 0, bufferSize: 2048, format: input) { buffer, _ in audio.push(buffer) }
    do { try engine.start() } catch {
      stop()
      throw error
    }
    return audio.stream
  }

  func stop() {
    guard let pipe else { return }
    self.pipe = nil
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    pipe.close()
  }
}

@MainActor
final class LectureSpeech {
  private let mic = Microphone()
  private var analyzer: SpeechAnalyzer?
  private var interrupted = false
  private var live = false
  private var error: Error?
  private var exporter: AVAssetExportSession?
  func stop() {
    interrupted = true
    mic.stop()
    exporter?.cancelExport()
    if !live, let analyzer { Task { await analyzer.cancelAndFinishNow() } }
  }

  func run(
    language: String, source: URL?, folder: URL,
    onState: @escaping (String, Double) -> Void, onText: @escaping (Caption) -> Void
  ) async throws {
    guard SpeechTranscriber.isAvailable,
      let locale = await SpeechTranscriber.supportedLocale(
        equivalentTo: Locale(identifier: language))
    else { throw Problem("当前 Mac 未提供所选语言的本机语音识别。") }
    if source == nil {
      guard await AVCaptureDevice.requestAccess(for: .audio) else {
        throw Problem("请在系统设置的「隐私与安全性 → 麦克风」允许 Notetaker 录音。")
      }
    }
    let recognizer = SpeechTranscriber(locale: locale, preset: .timeIndexedProgressiveTranscription)
    if await AssetInventory.status(forModules: [recognizer]) != .installed,
      let install = try await AssetInventory.assetInstallationRequest(supporting: [recognizer])
    {
      onState("正在下载系统语音模型…", 0)
      try await install.downloadAndInstall()
    }
    if interrupted { return }
    let engine = SpeechAnalyzer(modules: [recognizer])
    analyzer = engine
    var file: AVAudioFile?
    var input: AsyncStream<AnalyzerInput>?
    if let source {
      onState("正在读取音轨…", 0)
      let audio = folder.appendingPathComponent("audio").appendingPathExtension(
        source.pathExtension.lowercased())
      if (try? AVAudioFile(forReading: source)) != nil,
        !["mov", "mp4", "m4v"].contains(source.pathExtension.lowercased())
      {
        try await Task.detached { try FileManager.default.copyItem(at: source, to: audio) }.value
        file = try AVAudioFile(forReading: audio)
      } else {
        let target = folder.appendingPathComponent("audio.m4a")
        guard
          let export = AVAssetExportSession(
            asset: AVURLAsset(url: source), presetName: AVAssetExportPresetAppleM4A)
        else { throw Problem("这份文件没有可读的音轨。") }
        exporter = export
        try await export.export(to: target, as: .m4a)
        file = try AVAudioFile(forReading: target)
      }
      guard !interrupted, let file else { return }
      onState("正在本机转写", Double(file.length) / file.processingFormat.sampleRate)
    } else {
      guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [recognizer])
      else {
        throw Problem("语音格式不可用")
      }
      try await engine.prepareToAnalyze(in: format)
      if interrupted { return }
      live = true
      input = try mic.start(format: format, url: folder.appendingPathComponent("audio.caf")) {
        [weak self] error in
        Task { @MainActor in
          self?.error = error
          self?.stop()
        }
      }
      onState("正在录音", 0)
    }
    defer { mic.stop() }
    let reader = Task {
      var last = Date.distantPast
      for try await result in recognizer.results {
        if !result.isFinal && (source != nil || Date().timeIntervalSince(last) < 0.09) { continue }
        let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, result.range.start.seconds.isFinite, result.range.end.seconds.isFinite
        else { continue }
        last = Date()
        onText(
          Caption(
            start: result.range.start.seconds, end: result.range.end.seconds, text: text,
            final: result.isFinal))
      }
    }
    do {
      if let file { _ = try await engine.analyzeSequence(from: file) }
      if let input { _ = try await engine.analyzeSequence(input) }
      if !interrupted || live { try await engine.finalizeAndFinishThroughEndOfInput() }
      try await reader.value
    } catch {
      reader.cancel()
      await engine.cancelAndFinishNow()
      if !interrupted { throw error }
    }
    if let error { throw error }
  }
}
