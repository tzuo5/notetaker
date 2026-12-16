import AVFoundation
import AppKit
import CoreAudio
import Speech

enum LessonInput {
  case microphone
  case application(bundle: String, name: String)
  case all

  var computer: Bool {
    if case .microphone = self { return false }
    return true
  }

  var description: String {
    switch self {
    case .microphone: return "麦克风"
    case .application(_, let name): return name
    case .all: return "整台 Mac"
    }
  }

  // Retain the last video scope independently when alternating between lectures and videos.
  func remember(in defaults: UserDefaults = .standard) {
    switch self {
    case .microphone: defaults.set("microphone", forKey: "lessonSource")
    case .application(let bundle, _):
      defaults.set("application", forKey: "lessonSource")
      defaults.set("application", forKey: "lessonScope")
      defaults.set(bundle, forKey: "lessonBundle")
    case .all:
      defaults.set("all", forKey: "lessonSource")
      defaults.set("all", forKey: "lessonScope")
    }
  }

  @MainActor static func options(in defaults: UserDefaults = .standard) -> [String: Any] {
    [
      "apps": applications(),
      "source": defaults.string(forKey: "lessonSource") ?? "microphone",
      "scope": defaults.string(forKey: "lessonScope") ?? "application",
      "bundle": defaults.string(forKey: "lessonBundle") ?? "",
    ]
  }

  @MainActor static func applications() -> [[String: String]] {
    var apps = [String: String]()
    for app in NSWorkspace.shared.runningApplications {
      guard !app.isTerminated, app.activationPolicy == .regular, let id = app.bundleIdentifier,
        id != Bundle.main.bundleIdentifier, let name = app.localizedName
      else { continue }
      apps[id] = name
    }
    return apps.sorted { $0.value.localizedStandardCompare($1.value) == .orderedAscending }
      .map { ["id": $0.key, "name": $0.value] }
  }

  @MainActor static func resolve(source: String, bundle: String) throws -> LessonInput {
    switch source {
    case "microphone": return .microphone
    case "all": return .all
    case "application":
      guard let name = applications().first(where: { $0["id"] == bundle })?["name"] else {
        throw Problem("选定的应用未打开。请先打开课程应用，再重新选择。")
      }
      return .application(bundle: bundle, name: name)
    default: throw Problem("请选择上课音源。")
    }
  }
}

private func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(
    mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal,
    mElement: kAudioObjectPropertyElementMain)
}

// Process taps consume rendered audio. They never configure the microphone or the output device.
final class ComputerAudio {
  struct ConnectionTimedOut: LocalizedError {
    var errorDescription: String? {
      "连接电脑声音超时。请确认系统音频录制授权，检查输出设备后重试。"
    }
  }
  private var tap: AudioObjectID = 0
  private var device: AudioObjectID = 0
  private var io: AudioDeviceIOProcID?
  private var pipe: AudioPipe?
  private let queue = DispatchQueue(label: "Notetaker.computer-input", qos: .userInitiated)
  private let system = AudioObjectID(kAudioObjectSystemObject)

  private func check(_ status: OSStatus) throws {
    switch status {
    case noErr: return
    case MACH_RCV_TIMED_OUT: throw ConnectionTimedOut()
    case kAudioDevicePermissionsError:
      throw Problem("请在系统设置 → 隐私与安全性 → 屏幕与系统音频录制中允许 Notetaker 录制系统音频，然后重试。")
    case kAudioHardwareBadDeviceError, kAudioHardwareNotReadyError,
      kAudioDeviceUnsupportedFormatError, kAudioHardwareBadStreamError:
      throw Problem("音频设备尚未就绪（\(status)）。请检查当前输出设备后重试。")
    default:
      throw Problem("无法连接电脑声音（\(status)）。请检查课程应用、输出设备和系统音频录制权限后重试。")
    }
  }

  private func clients(_ bundle: String) throws -> ([AudioObjectID], [String]) {
    var p = address(kAudioHardwarePropertyProcessObjectList)
    var size: UInt32 = 0
    try check(AudioObjectGetPropertyDataSize(system, &p, 0, nil, &size))
    var objects = [AudioObjectID](
      repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.stride)
    if !objects.isEmpty {
      try check(AudioObjectGetPropertyData(system, &p, 0, nil, &size, &objects))
    }
    var ids = [AudioObjectID]()
    // Browsers often play sound in a separate helper process, even before playback begins.
    var names: Set<String> = [bundle, bundle + ".helper"]
    for obj in objects {
      var ref: Unmanaged<CFString>?
      var length = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
      var key = address(kAudioProcessPropertyBundleID)
      guard AudioObjectGetPropertyData(obj, &key, 0, nil, &length, &ref) == noErr, let ref else {
        continue
      }
      let id = ref.takeRetainedValue() as String
      guard id == bundle || id.hasPrefix(bundle + ".helper.") || id == bundle + ".helper" else {
        continue
      }
      ids.append(obj)
      names.insert(id)
    }
    return (ids, Array(names))
  }

  // The selection stays app-scoped even when a paused player has no active audio processes.
  func description(for selection: LessonInput) throws -> CATapDescription {
    let bundle: String
    switch selection {
    case .all: bundle = Bundle.main.bundleIdentifier ?? "io.github.tzuo5.notetaker"
    case .application(let id, _) where !id.isEmpty: bundle = id
    default: throw Problem("请选择课程应用。")
    }
    let (ids, names) = try clients(bundle)
    let capture: CATapDescription
    if case .all = selection {
      capture = CATapDescription(stereoGlobalTapButExcludeProcesses: ids)
    } else {
      capture = CATapDescription(stereoMixdownOfProcesses: ids)
    }
    capture.name = "Notetaker · " + selection.description
    capture.isPrivate = true
    capture.isProcessRestoreEnabled = true
    capture.bundleIDs = names
    capture.muteBehavior = .unmuted
    return capture
  }

  func start(
    _ selection: LessonInput, format: AVAudioFormat, url: URL, signal: @escaping () -> Void,
    failure: @escaping (Error) -> Void
  ) throws -> AsyncStream<AnalyzerInput> {
    let capture = try description(for: selection)
    do {
      try check(AudioHardwareCreateProcessTap(capture, &tap))
      var stream = AudioStreamBasicDescription()
      var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
      var key = address(kAudioTapPropertyFormat)
      try check(AudioObjectGetPropertyData(tap, &key, 0, nil, &size, &stream))
      guard stream.mFormatID == kAudioFormatLinearPCM, stream.mBytesPerFrame > 0,
        let input = AVAudioFormat(streamDescription: &stream), input.sampleRate > 0
      else {
        throw Problem("电脑音频格式不可用，请检查输出设备。")
      }
      let aggregate: [String: Any] = [
        kAudioAggregateDeviceNameKey: "Notetaker · 电脑声音",
        kAudioAggregateDeviceUIDKey: UUID().uuidString,
        kAudioAggregateDeviceIsPrivateKey: true,
        kAudioAggregateDeviceTapAutoStartKey: false,
        kAudioAggregateDeviceTapListKey: [
          [
            kAudioSubTapUIDKey: capture.uuid.uuidString,
            kAudioSubTapDriftCompensationKey: true,
          ] as [String: Any]
        ],
      ]
      try check(AudioHardwareCreateAggregateDevice(aggregate as CFDictionary, &device))
      let audio = try AudioPipe(
        input: input, format: format, url: url, signal: signal, failure: failure)
      pipe = audio
      let bufferCount: UInt32 = input.isInterleaved ? 1 : input.channelCount
      let bytesPerFrame = stream.mBytesPerFrame
      try check(
        AudioDeviceCreateIOProcIDWithBlock(&io, device, queue) { _, buffers, _, _, _ in
          guard buffers.pointee.mNumberBuffers == bufferCount,
            buffers.pointee.mBuffers.mData != nil,
            buffers.pointee.mBuffers.mDataByteSize > 0,
            buffers.pointee.mBuffers.mDataByteSize % bytesPerFrame == 0,
            let pcm = AVAudioPCMBuffer(
              pcmFormat: input, bufferListNoCopy: buffers, deallocator: nil),
            pcm.frameLength > 0
          else { return }
          audio.push(pcm)
        })
      guard let io else { throw Problem("未能连接电脑音频。") }
      try Task.checkCancellation()
      try check(AudioDeviceStart(device, io))
      try Task.checkCancellation()
      return audio.stream
    } catch {
      stop()
      throw error
    }
  }

  // The system consent panel can outlive the HAL request. In that case its
  // teardown may block until the student responds. Only retry an empty take
  // after that teardown has completed, never a denial or a cancelled lesson.
  static func connect<T>(url: URL, operation: () throws -> T) throws -> T {
    try Task.checkCancellation()
    do { return try operation() } catch is ConnectionTimedOut {
      try Task.checkCancellation()
      if FileManager.default.fileExists(atPath: url.path) {
        guard let file = try? AVAudioFile(forReading: url), file.length == 0 else {
          throw ConnectionTimedOut()
        }
      }
      return try operation()
    }
  }

  func stop() {
    if let io {
      AudioDeviceStop(device, io)
      AudioDeviceDestroyIOProcID(device, io)
      self.io = nil
      queue.sync {}
    }
    if device != 0 {
      AudioHardwareDestroyAggregateDevice(device)
      device = 0
    }
    if tap != 0 {
      AudioHardwareDestroyProcessTap(tap)
      tap = 0
    }
    pipe?.close()
    pipe = nil
  }
  deinit { stop() }
}
