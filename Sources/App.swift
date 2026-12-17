import AVFoundation
import AppKit
import UniformTypeIdentifiers
import WebKit

private enum Appearance: String {
  case system, light, dark

  var override: NSAppearance? {
    switch self {
    case .system: return nil
    case .light: return NSAppearance(named: .aqua)
    case .dark: return NSAppearance(named: .darkAqua)
    }
  }
}

// WebKit lays out the toolbar. Start drags synchronously in AppKit so
// buttons and selectable lecture text retain the usual WebKit behavior.
final class NotebookView: ImageDropView {
  var dragAreas: [NSRect] = []
  var onZoom: ((Int) -> Void)?

  override func performKeyEquivalent(with event: NSEvent) -> Bool {
    let flags = event.modifierFlags
    if flags.contains(.command), flags.intersection([.control, .option]).isEmpty {
      switch event.charactersIgnoringModifiers {
      case "+", "=":
        onZoom?(1)
        return true
      case "-":
        onZoom?(-1)
        return true
      case "0":
        onZoom?(0)
        return true
      default: break
      }
    }
    return super.performKeyEquivalent(with: event)
  }

  override func mouseDown(with event: NSEvent) {
    let point = pagePoint(event.locationInWindow)
    guard dragAreas.contains(where: { $0.contains(point) }) else {
      super.mouseDown(with: event)
      return
    }
    if event.clickCount == 2 {
      window?.performZoom(nil)
    } else {
      window?.performDrag(with: event)
    }
  }
}

@main
@MainActor
final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply,
  WKNavigationDelegate, NSWindowDelegate
{
  private var window: NSWindow!
  var web: NotebookView!
  let library = Library()
  private let captionTranslation = CaptionTranslation()
  private let pictures = LectureImages()
  let playback = Playback()
  var speech: LectureSpeech?
  var capturing: String?
  private var continuation: ContinuationRecording?
  private var closing = false
  private var zoom = UserDefaults.standard.object(forKey: "zoomPercent") as? Int ?? 100
  private var appearance =
    Appearance(rawValue: UserDefaults.standard.string(forKey: "appearance") ?? "") ?? .system

  // Keep the title bar and the web view's backing layer in the same palette, even during launch.
  private let paper = NSColor(name: nil) { environment in
    if environment.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua {
      return NSColor(srgbRed: 38 / 255, green: 38 / 255, blue: 36 / 255, alpha: 1)
    }
    return NSColor(srgbRed: 250 / 255, green: 249 / 255, blue: 245 / 255, alpha: 1)
  }

  static func main() {
    signal(SIGPIPE, SIG_IGN)
    let app = NSApplication.shared
    let delegate = App()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    withExtendedLifetime(delegate) { app.run() }
  }
  func applicationDidFinishLaunching(_ notification: Notification) {
    NSApp.appearance = appearance.override
    setupMenu()
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "mac")
    web = NotebookView(frame: .zero, configuration: config)
    web.registerForDraggedTypes(web.registeredDraggedTypes + [.fileURL])
    zoom = min(150, max(75, zoom))
    web.pageZoom = CGFloat(zoom) / 100
    web.onZoom = { [weak self] step in self?.adjustZoom(step) }
    web.underPageBackgroundColor = paper
    web.navigationDelegate = self
    window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1180, height: 800),
      styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
      backing: .buffered, defer: false
    )
    window.title = "Notetaker"
    window.titleVisibility = .hidden
    window.toolbarStyle = .unified
    window.toolbar = NSToolbar(identifier: "Notebook")
    window.titlebarAppearsTransparent = true
    window.titlebarSeparatorStyle = .none
    window.backgroundColor = paper
    window.minSize = NSSize(width: 870, height: 610)
    window.isReleasedWhenClosed = false
    window.contentView = web
    window.delegate = self
    window.center()
    window.setFrameAutosaveName("Workspace")
    window.makeKeyAndOrderFront(nil)
    let dir = Bundle.main.resourceURL!.appendingPathComponent("Web", isDirectory: true)
    web.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
    NSApp.activate(ignoringOtherApps: true)
    #if TESTING
      runIntegration()
    #endif
  }

  func setupMenu() {
    let top = NSMenu()
    func menu(_ name: String, _ actions: [(String, String, String)]) {
      let child = NSMenu(title: name)
      top.addItem(withTitle: name, action: nil, keyEquivalent: "").submenu = child
      for (title, selector, key) in actions {
        child.addItem(withTitle: title, action: NSSelectorFromString(selector), keyEquivalent: key)
      }
    }
    menu(
      "Notetaker",
      [
        ("关于 Notetaker", "orderFrontStandardAboutPanel:", ""), ("设置…", "preferences:", ","),
        ("隐藏", "hide:", "h"), ("退出", "terminate:", "q"),
      ])
    menu(
      "文件",
      [
        ("开始或结束上课", "toggleLesson:", "R"), ("接着上课…", "resumeLesson:", "L"),
        ("导入课堂录音…", "openAudio:", "o"), ("笔记库", "history:", "l"),
        ("导出 Markdown…", "exportNote:", "e"), ("关闭窗口", "performClose:", "w"),
      ])
    menu(
      "编辑",
      [
        ("撤销", "undo:", "z"), ("重做", "redo:", "Z"), ("剪切", "cut:", "x"), ("复制", "copy:", "c"),
        ("粘贴", "paste:", "v"), ("全选", "selectAll:", "a"),
      ])
    menu(
      "显示",
      [("放大", "increaseZoom:", "+"), ("缩小", "decreaseZoom:", "-"), ("实际大小", "resetZoom:", "0")])
    menu("窗口", [("最小化", "performMiniaturize:", "m"), ("缩放", "performZoom:", "")])
    NSApp.mainMenu = top
  }
  @objc func preferences(_ sender: Any?) { emit("action", "settings") }
  @objc func toggleLesson(_ sender: Any?) { emit("action", "record") }
  @objc func resumeLesson(_ sender: Any?) { emit("action", "continueLesson") }
  @objc func openAudio(_ sender: Any?) { emit("action", "import") }
  @objc func history(_ sender: Any?) { emit("action", "library") }
  @objc func increaseZoom(_ sender: Any?) { adjustZoom(1) }
  @objc func decreaseZoom(_ sender: Any?) { adjustZoom(-1) }
  @objc func resetZoom(_ sender: Any?) { adjustZoom(0) }
  private func adjustZoom(_ step: Int) {
    let stops = [75, 80, 90, 100, 110, 120, 130, 140, 150]
    let index = stops.firstIndex(of: zoom) ?? 3
    zoom = step == 0 ? 100 : stops[min(stops.count - 1, max(0, index + step.signum()))]
    UserDefaults.standard.set(zoom, forKey: "zoomPercent")
    web.pageZoom = CGFloat(zoom) / 100
    emit("zoom", zoom)
  }
  @objc func exportNote(_ sender: Any?) { emit("action", "export") }
  func applicationWillTerminate(_ notification: Notification) {
    pictures.clearExample()
  }
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    NSApp.terminate(nil)
    return false
  }
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    if closing { return .terminateLater }
    if speech != nil {
      let alert = NSAlert()
      alert.messageText = "结束上课或停止转写并退出？"
      alert.informativeText = "已完成的内容会保存在这台 Mac 上。"
      alert.addButton(withTitle: "继续使用")
      alert.addButton(withTitle: "停止并退出")
      guard alert.runModal() == .alertSecondButtonReturn else { return .terminateCancel }
      speech?.stop()
    }
    closing = true
    Task {
      for _ in 0..<50 where speech != nil { try? await Task.sleep(nanoseconds: 100_000_000) }
      web.callAsyncJavaScript("return await window.flush?.()", arguments: [:], in: nil, in: .page) {
        _ in
        NSApp.reply(toApplicationShouldTerminate: true)
      }
    }
    return .terminateLater
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    let index = Bundle.main.resourceURL!.appendingPathComponent("Web/index.html")
    decisionHandler(
      action.request.url?.standardizedFileURL == index.standardizedFileURL ? .allow : .cancel)
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    // Recording must not outlive the interface that shows and stops it.
    speech?.stop()
    playback.stop()
    if !closing { webView.reload() }
  }
  func emit(_ event: String, _ data: Any) {
    web.callAsyncJavaScript(
      "window.fromMac(event,data)", arguments: ["event": event, "data": data], in: nil, in: .page,
      completionHandler: nil)
  }
  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    guard message.frameInfo.isMainFrame, let args = message.body as? Object,
      let method = args["method"] as? String
    else {
      replyHandler(nil, "无效请求")
      return
    }
    Task {
      do {
        let result = try await dispatch(method, args)
        replyHandler(result, nil)
      } catch { replyHandler(nil, error.localizedDescription) }
    }
  }
  var selectedSource: URL?
  func dispatch(_ method: String, _ params: Object) async throws -> Any {
    let id = params["id"] as? String ?? ""
    func str(_ key: String) -> String { params[key] as? String ?? "" }
    switch method {
    case "boot":
      return [
        "library": library.list(),
        "shelf": library.shelf(),
        "zoom": zoom,
        "appearance": appearance.rawValue,
        "account": try JSONSerialization.jsonObject(with: JSONEncoder().encode(Account.current)),
        "codex": CodexText.executable != nil,
      ] as Object
    case "zoom":
      adjustZoom(params["step"] as? Int ?? 0)
      return zoom
    case "shelf":
      guard let shelf = params["shelf"] as? Object else { throw Problem("缺少文件夹信息") }
      try library.saveShelf(shelf)
    case "appearance":
      guard let selected = Appearance(rawValue: str("value")) else { throw Problem("未知外观") }
      appearance = selected
      UserDefaults.standard.set(appearance.rawValue, forKey: "appearance")
      NSApp.appearance = appearance.override
      return appearance.rawValue
    case "dragAreas":
      web.dragAreas = (params["areas"] as? [[Double]] ?? []).compactMap { rect in
        guard rect.count == 4 else { return nil }
        return NSRect(x: rect[0], y: rect[1], width: rect[2], height: rect[3])
      }
    case "settings":
      let account = try JSONDecoder().decode(
        Account.self, from: JSONSerialization.data(withJSONObject: params["account"] ?? [:]))
      try account.store(key: str("key"), remove: params["remove"] as? Bool ?? false)
    case "translateLocal", "translationStatus", "downloadTranslation":
      return try await captionTranslation.handle(
        method, source: str("source"), target: str("target"), text: str("text"), in: window)
    case "ask":
      var account = Account.current
      if ["en-zh", "en-en", "zh-zh"].contains(str("language")) {
        account.language = str("language")
      }
      return try await Inference.run(str("kind"), payload: str("payload"), account: account)
    case "list": return library.list()
    case "load":
      var item = try library.read(id)
      if item["book"] != nil, item["audioSource"] != nil, id != capturing {
        let root = try library.folder(id)
        do { try ContinuationRecording.finish(root: root) } catch {
          item["failure"] = error.localizedDescription
        }
        if let file = try? AVAudioFile(forReading: root.appendingPathComponent("audio.caf")) {
          item["duration"] = Double(file.length) / file.processingFormat.sampleRate
        }
      }
      // Foundation can intern empty collections. Returning the nested object
      // graph directly makes unrelated arrays aliases inside WebKit, e.g.
      // adding a term to one topic also changes every other empty deck.
      // JSON decoding on the receiving side restores separate value trees.
      return String(decoding: try JSONSerialization.data(withJSONObject: item), as: UTF8.self)
    case "save":
      if let document = params["document"] as? Object { try library.save(id, document: document) }
    case "delete":
      guard capturing != id else { throw Problem("请先结束上课或停止转写。") }
      let alert = NSAlert()
      alert.messageText = "把这份笔记和本机录音移到废纸篓？"
      alert.addButton(withTitle: "取消")
      alert.addButton(withTitle: "移到废纸篓")
      if alert.runModal() == .alertSecondButtonReturn {
        playback.stop()
        try FileManager.default.trashItem(at: library.folder(id), resultingItemURL: nil)
        return true
      }
      return false
    case "slides":
      guard let url = pickFile([.pdf]) else { return NSNull() }
      return try await Task.detached { try slideText(url) }.value
    case "imageTarget":
      web.imageTarget = nil
      if let rect = params["rect"] as? [Double], rect.count == 4, !id.isEmpty {
        web.imageTarget = (id, CGRect(x: rect[0], y: rect[1], width: rect[2], height: rect[3]))
      }
    case "attach", "takeDrop":
      let urls: [URL]
      if method == "takeDrop" {
        urls = web.consume(str("key"), id: id)
      } else {
        #if TESTING
          if let url = ProcessInfo.processInfo.environment["NOTE_IMAGE"] {
            urls = [URL(fileURLWithPath: url)]
          } else {
            urls = await chooseFiles()
          }
        #else
          urls = await chooseFiles()
        #endif
      }
      let files = pictures
      return await Task.detached {
        urls.map { url -> Object in
          if method == "takeDrop" && url.pathExtension.lowercased() == "pdf" {
            return ["error": "PDF 请点击「添加文件」选择。"]
          }
          do { return try files.read(id, url: url) } catch {
            return ["error": error.localizedDescription]
          }
        }
      }.value
    case "dropImage":
      let encoded = str("data")
      let name = str("name")
      let files = pictures
      return try await Task.detached {
        guard encoded.utf8.count <= LectureImages.maxBytes * 4 / 3 + 4,
          let data = Data(base64Encoded: encoded)
        else {
          throw Problem("请拖入有效的图片，单张最多 24 MB。")
        }
        return try files.store(id, bytes: data, name: name)
      }.value
    case "image":
      let files = pictures
      let asset = str("asset")
      let full = params["full"] as? Bool == true
      return try await Task.detached { try files.load(id, asset, full: full) }.value
    case "analyzePicture":
      var account = Account.current
      if ["en-zh", "zh-zh", "en-en"].contains(str("language")) {
        account.language = str("language")
      }
      return try await Inference.run(
        "picture", payload: str("payload"), account: account,
        image: pictures.preview(id, str("asset")))
    case "export":
      let panel = NSSavePanel()
      panel.nameFieldStringValue = str("title").replacingOccurrences(of: "/", with: "-") + ".md"
      if !(params["images"] as? [Object] ?? []).isEmpty {
        panel.message = "随笔记导出图片。重绘图和去除元数据的图片副本会保存在同一位置的独立文件夹里。"
      }
      if panel.runModal() == .OK, let url = panel.url {
        let files = pictures
        try await Task.detached { try files.export(params, to: url) }.value
      }
    case "lessonOptions": return LessonInput.options()
    case "new":
      if str("mode") == "record" {
        _ = try LessonInput.resolve(source: str("source"), bundle: str("bundle"))
      }
      guard speech == nil else { throw Problem("另一份笔记正在录音或转写。") }
      selectedSource = nil
      if str("mode") == "import" {
        #if TESTING
          selectedSource = ProcessInfo.processInfo.environment["NOTE_AUDIO"].map {
            URL(fileURLWithPath: $0)
          }
        #endif
        if selectedSource == nil {
          selectedSource = pickFile([
            .audio, .movie, UTType(filenameExtension: "vtt") ?? .plainText,
            UTType(filenameExtension: "srt") ?? .plainText,
          ])
        }
        if selectedSource == nil { return NSNull() }
      }
      var info = ["name": selectedSource?.deletingPathExtension().lastPathComponent ?? ""]
      if let url = selectedSource, ["vtt", "srt"].contains(url.pathExtension.lowercased()) {
        guard (try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) <= 8_000_000 else {
          throw Problem("字幕文件过大，单次最多导入 8 MB。")
        }
        info["subtitles"] = try String(contentsOf: url, encoding: .utf8)
        selectedSource = nil
      }
      info["id"] = try library.make()
      return info
    case "start":
      guard speech == nil else { throw Problem("正在转写") }
      let folder = try library.folder(id)
      let service = LectureSpeech()
      let lesson: LessonInput
      if str("mode") == "record" {
        lesson = try LessonInput.resolve(source: str("source"), bundle: str("bundle"))
        selectedSource = nil
      } else if str("mode") == "import" {
        lesson = .microphone
      } else {
        throw Problem("请选择上课模式。")
      }
      let source = selectedSource
      if str("mode") == "import" && source == nil { throw Problem("请重新选择录音") }
      let resume = str("mode") == "record" && params["resume"] as? Bool == true
      let continued = try resume ? ContinuationRecording(root: folder) : nil
      if !resume && source == nil
        && FileManager.default.fileExists(atPath: folder.appendingPathComponent("audio.caf").path)
      {
        throw Problem("原笔记已有录音，请点「接着上课」。")
      }
      continuation = continued
      let offset = continued?.offset ?? 0
      selectedSource = nil
      speech = service
      capturing = id
      Task {
        var message = ""
        do {
          try await service.run(
            language: str("language"), source: source, folder: continued?.folder ?? folder,
            lesson: lesson,
            onState: { state, duration in
              if state == "正在录音" { lesson.remember() }
              self.emit(
                "status", ["id": id, "state": state, "duration": duration + offset] as Object)
            },
            onSignal: { status in
              self.emit("signal", ["id": id, "value": status])
            },
            onText: { c in
              self.emit(
                "caption",
                [
                  "id": id, "start": c.start + offset, "end": c.end + offset, "text": c.text,
                  "final": c.final,
                ]
                  as Object)
            })
        } catch { message = error.localizedDescription }
        if continued != nil {
          do {
            try await Task.detached(priority: .userInitiated) {
              try ContinuationRecording.finish(root: folder)
            }.value
          } catch { message = error.localizedDescription }
          continuation = nil
        }
        speech = nil
        capturing = nil
        var result: Object = ["id": id, "error": message]
        if source == nil,
          let audio = try? AVAudioFile(forReading: folder.appendingPathComponent("audio.caf"))
        {
          result["duration"] = Double(audio.length) / audio.processingFormat.sampleRate
        }
        emit("done", result)
      }
    case "stop": speech?.stop()
    case "play":
      let at = params["time"] as? Double ?? 0
      let part = capturing == id ? continuation : nil
      let usePart = at >= (part?.offset ?? .infinity)
      let offset = usePart ? part!.offset : 0
      let file = try usePart ? part!.current : library.audio(id)
      try playback.play(url: file, from: at - offset) {
        time, active in
        self.emit("position", ["id": id, "time": time + offset, "playing": active] as Object)
      }
    case "pause": playback.stop()
    default: throw Problem("无效操作")
    }
    return true
  }

  private func chooseFiles() async -> [URL] {
    let panel = NSOpenPanel()
    panel.allowedContentTypes = [.pdf, .image]
    panel.allowsMultipleSelection = true
    panel.canChooseDirectories = false
    panel.prompt = "添加文件"
    panel.message =
      Account.current.provider == "local"
      ? "图片和 PDF 保留在本机。"
      : "会把选中的图片和相关正文交给当前模型识别。PDF 只提取文字。"
    return await withCheckedContinuation { result in
      panel.beginSheetModal(for: window) { choice in
        result.resume(returning: choice == .OK ? panel.urls : [])
      }
    }
  }
}
