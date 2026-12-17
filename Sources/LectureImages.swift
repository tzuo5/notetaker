import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

// Keep source bytes off the document bridge. Only a freshly encoded, oriented
// still (no EXIF, GPS, animation, file name or auxiliary images) goes to a model.
struct LectureImages {
  static let maxBytes = 24 * 1024 * 1024
  private let scratch = FileManager.default.temporaryDirectory.appendingPathComponent(
    UUID().uuidString, isDirectory: true)

  private func base(_ id: String) throws -> URL {
    if id == "sample" { return scratch }
    let root = try Library().folder(id)
    guard FileManager.default.fileExists(atPath: root.path) else {
      throw Problem("这份笔记已不在笔记库。")
    }
    return root.appendingPathComponent("images", isDirectory: true)
  }

  func preview(_ id: String, _ asset: String) throws -> URL {
    guard UUID(uuidString: asset) != nil else { throw Problem("图片编号无效。") }
    return try base(id).appendingPathComponent(asset).appendingPathExtension("jpg")
  }

  func load(_ id: String, _ asset: String, full: Bool) throws -> String {
    let path = try preview(id, asset)
    let jpeg = path.deletingPathExtension().appendingPathExtension(
      "original." + (UTType.jpeg.preferredFilenameExtension ?? "jpg"))
    if full && FileManager.default.fileExists(atPath: jpeg.path) {
      return "data:image/jpeg;base64," + (try Data(contentsOf: jpeg)).base64EncodedString()
    }
    let display = path.deletingPathExtension().appendingPathExtension("png")
    if full && FileManager.default.fileExists(atPath: display.path) {
      return "data:image/png;base64," + (try Data(contentsOf: display)).base64EncodedString()
    }
    return "data:image/jpeg;base64," + (try Data(contentsOf: path)).base64EncodedString()
  }

  func read(_ id: String, url: URL) throws -> Object {
    let values = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
    guard values.isRegularFile == true else { throw Problem("请选择文件。") }
    if url.pathExtension.lowercased() == "pdf" {
      return ["pdf": try slideText(url)]
    }
    guard let size = values.fileSize, size <= Self.maxBytes else { throw Problem("单张图片最多 24 MB。") }
    return try store(id, bytes: Data(contentsOf: url), name: url.lastPathComponent)
  }

  func store(_ id: String, bytes: Data, name: String) throws -> Object {
    guard !bytes.isEmpty, bytes.count <= Self.maxBytes,
      let src = CGImageSourceCreateWithData(bytes as CFData, nil),
      let type = CGImageSourceGetType(src) as String?,
      let format = UTType(type),
      format.conforms(to: .image), !format.conforms(to: .svg),
      let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
      let w = props[kCGImagePropertyPixelWidth] as? Int,
      let h = props[kCGImagePropertyPixelHeight] as? Int,
      (1...32768).contains(w), (1...32768).contains(h), w * h <= 96_000_000
    else { throw Problem("无法打开图片。请使用有效的 PNG、JPEG、HEIC 等图片，单张最多 24 MB。") }
    func render(_ max: Int) throws -> CGImage {
      let opts: [CFString: Any] = [
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceThumbnailMaxPixelSize: max,
        kCGImageSourceShouldCacheImmediately: true,
      ]
      guard let image = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else {
        throw Problem("图片解码失败。")
      }
      return image
    }
    func encode(_ image: CGImage, as type: UTType) throws -> Data {
      let data = NSMutableData()
      guard let dest = CGImageDestinationCreateWithData(data, type.identifier as CFString, 1, nil)
      else { throw Problem("无法创建图片。") }
      if type == .jpeg {
        let settings: [CFString: Any] = [
          kCGImageDestinationLossyCompressionQuality: 0.94,
          kCGImageDestinationBackgroundColor: CGColor(gray: 1, alpha: 1),
        ]
        CGImageDestinationAddImage(dest, image, settings as CFDictionary)
      } else {
        CGImageDestinationAddImage(dest, image, nil)
      }
      guard CGImageDestinationFinalize(dest) else { throw Problem("无法保存图片。") }
      return data as Data
    }
    let image = try render(1920)
    let asset = UUID().uuidString
    let jpg = try preview(id, asset)
    let root = jpg.deletingLastPathComponent()
    let source = root.appendingPathComponent(
      asset + ".original." + (format.preferredFilenameExtension ?? "img"))
    try FileManager.default.createDirectory(
      at: root, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let png = root.appendingPathComponent(asset + ".png")
    do {
      try bytes.write(to: source, options: .atomic)
      try encode(image, as: .jpeg).write(to: jpg, options: .atomic)
      // The original toggle keeps fine text and transparency. Bound the decoded
      // presentation size on very large images without altering the source.
      if format != .jpeg || max(w, h) > 1920 {
        let display = try encode(max(w, h) > 1920 ? render(3000) : image, as: .png)
        if display.count <= Self.maxBytes { try display.write(to: png, options: .atomic) }
      }
    } catch {
      for file in [source, jpg, png] { try? FileManager.default.removeItem(at: file) }
      throw error
    }
    let reader = VNRecognizeTextRequest()
    reader.recognitionLanguages = ["en-US", "zh-Hans"]
    reader.recognitionLevel = .accurate
    reader.usesLanguageCorrection = false
    try? VNImageRequestHandler(cgImage: image).perform([reader])
    let words =
      reader.results?.compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ") ?? ""
    return [
      "asset": asset, "name": String(name.prefix(180)), "width": image.width,
      "height": image.height,
      "ocr": String(words.prefix(1800)),
    ]
  }
  /// Markdown keeps relative paths. Create a fresh directory next to the
  /// chosen file, never write into an existing directory or link, and commit
  /// the .md only after all the images have been saved.
  func export(_ document: Object, to url: URL) throws {
    guard let text = document["text"] as? String else { throw Problem("缺少导出内容。") }
    let images = document["images"] as? [Object] ?? []
    if images.isEmpty {
      try text.write(to: url, atomically: true, encoding: .utf8)
      return
    }
    guard let id = document["id"] as? String,
      let folder = document["folder"] as? String,
      folder.hasPrefix("Notetaker-"), let token = UUID(uuidString: String(folder.dropFirst(10))),
      folder.lowercased() == "notetaker-" + token.uuidString.lowercased()
    else { throw Problem("无法创建插图文件夹。") }
    let dir = url.deletingLastPathComponent().appendingPathComponent(folder, isDirectory: true)
    let files = FileManager.default
    try files.createDirectory(
      at: dir, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    do {
      for item in images {
        guard let key = item["asset"] as? String else { throw Problem("找不到插图。") }
        let source = try preview(id, key)
        try files.copyItem(at: source, to: dir.appendingPathComponent(key + ".jpg"))
        if let png = item["diagram"] as? String {
          guard let data = Data(base64Encoded: png), data.count <= Self.maxBytes,
            let image = CGImageSourceCreateWithData(data as CFData, nil),
            CGImageSourceGetType(image) as String? == UTType.png.identifier
          else { throw Problem("无法导出重绘图。") }
          try data.write(to: dir.appendingPathComponent(key + ".png"), options: .withoutOverwriting)
        }
      }
      try text.write(to: url, atomically: true, encoding: .utf8)
    } catch {
      try? files.removeItem(at: dir)
      throw error
    }
  }
  func clearExample() { try? FileManager.default.removeItem(at: scratch) }
}
