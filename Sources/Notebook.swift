@preconcurrency import AVFoundation
import AppKit
import Foundation
import PDFKit
import UniformTypeIdentifiers

struct Library {
  let files = FileManager.default
  var root: URL {
    #if TESTING
      if let path = ProcessInfo.processInfo.environment["NOTE_TEST"] {
        return URL(fileURLWithPath: path)
      }
    #endif
    return files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("Notetaker/Lectures", isDirectory: true)
  }
  func folder(_ id: String) throws -> URL {
    guard UUID(uuidString: id) != nil else { throw Problem("无效的笔记编号") }
    return root.appendingPathComponent(id, isDirectory: true)
  }
  // A folder only groups notebook IDs. Renaming or removing it never touches recordings.
  private var shelfURL: URL { root.appendingPathComponent("shelf.json") }
  func shelf() -> Object {
    guard let data = try? Data(contentsOf: shelfURL),
      let value = try? JSONSerialization.jsonObject(with: data) as? Object
    else { return [:] }
    return value
  }
  func saveShelf(_ value: Object) throws {
    try files.createDirectory(
      at: root, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    try JSONSerialization.data(withJSONObject: value).write(to: shelfURL, options: .atomic)
  }
  func make() throws -> String {
    let id = UUID().uuidString
    try files.createDirectory(
      at: folder(id), withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    return id
  }
  func save(_ id: String, document: Object) throws {
    let path = try folder(id)
    guard document["id"] as? String == id, let title = document["title"] as? String else {
      throw Problem("保存失败，请检查文件。")
    }
    let summary: Object = [
      "id": id, "title": title, "updated": Date().timeIntervalSince1970,
      "count": (document["blocks"] as? [Object])?.count ?? 0,
    ]
    try JSONSerialization.data(withJSONObject: document).write(
      to: path.appendingPathComponent("lecture.json"), options: .atomic)
    try JSONSerialization.data(withJSONObject: summary).write(
      to: path.appendingPathComponent("index.json"), options: .atomic)
  }
  func read(_ id: String, index: Bool = false) throws -> Object {
    let url = try folder(id).appendingPathComponent(index ? "index.json" : "lecture.json")
    guard let json = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? Object else {
      throw Problem("无法打开这份笔记")
    }
    return json
  }
  func list() -> [Object] {
    let paths = (try? files.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []
    return paths.compactMap { try? read($0.lastPathComponent, index: true) }
      .sorted { ($0["updated"] as? Double ?? 0) > ($1["updated"] as? Double ?? 0) }
  }
  func audio(_ id: String) throws -> URL {
    let items = try files.contentsOfDirectory(at: folder(id), includingPropertiesForKeys: nil)
    guard let audio = items.first(where: { $0.lastPathComponent.hasPrefix("audio.") }) else {
      throw Problem("该笔记没有本机录音。")
    }
    return audio
  }
}

@MainActor
final class Playback {
  var player: AVAudioPlayer?
  var ticker: Timer?
  func stop() {
    ticker?.invalidate()
    player?.stop()
    player = nil
  }
  func play(url: URL, from: Double, emit: @escaping (Double, Bool) -> Void) throws {
    stop()
    let item = try AVAudioPlayer(contentsOf: url)
    item.currentTime = max(0, min(from, item.duration))
    guard item.play() else { throw Problem("暂时无法回放这段音频。") }
    player = item
    ticker = .scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] timer in
      Task { @MainActor in
        guard let current = self?.player, current === item else {
          timer.invalidate()
          return
        }
        emit(item.currentTime, item.isPlaying)
        if !item.isPlaying { self?.stop() }
      }
    }
  }
}

@MainActor
func pickFile(_ types: [UTType]) -> URL? {
  let panel = NSOpenPanel()
  panel.allowedContentTypes = types
  panel.allowsMultipleSelection = false
  panel.canChooseDirectories = false
  return panel.runModal() == .OK ? panel.url : nil
}

func slideText(_ url: URL) throws -> Object {
  guard let doc = PDFDocument(url: url) else { throw Problem("无法打开这份 PDF。") }
  var pages: [String] = []
  var left = 180000
  for i in 0..<min(doc.pageCount, 400) where left > 0 {
    guard let text = doc.page(at: i)?.string?.trimmingCharacters(in: .whitespacesAndNewlines),
      !text.isEmpty
    else { continue }
    let page = String(text.prefix(min(2400, left)))
    pages.append("[p.\(i + 1)] " + page)
    left -= page.count
  }
  guard !pages.isEmpty else { throw Problem("这份 PDF 没有可提取的文本。首版不支持扫描件 OCR。") }
  return ["name": url.lastPathComponent, "pages": pages]
}
