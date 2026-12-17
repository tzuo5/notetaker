import AppKit
import WebKit

/// Finder needs a synchronous decision on mouse-up, even if the WebKit
/// process hasn't finished handling the previous dragover. File URLs never
/// enter the page. A dropped batch can be consumed once by its own lecture.
class ImageDropView: WKWebView {
  var imageTarget: (id: String, box: CGRect)?
  private var drops: [String: (id: String, urls: [URL])] = [:]
  private var trackingFiles = false
  private var indicator = ""

  func consume(_ token: String, id: String) -> [URL] {
    guard let batch = drops.removeValue(forKey: token), batch.id == id else { return [] }
    return batch.urls
  }

  private func showTarget(_ state: String) {
    guard indicator != state else { return }
    indicator = state
    callAsyncJavaScript(
      "Pictures.highlight(state)", arguments: ["state": state], in: nil, in: .page,
      completionHandler: nil)
  }

  private func track(_ sender: NSDraggingInfo) -> NSDragOperation {
    guard let target = imageTarget, sender.draggingSourceOperationMask.contains(.copy)
    else {
      showTarget("")
      return []
    }
    let pt = pagePoint(sender.draggingLocation)
    let box = target.box
    let near =
      hypot(max(0, box.minX - pt.x, pt.x - box.maxX), max(0, box.minY - pt.y, pt.y - box.maxY))
      <= 74
    showTarget(near ? "over" : "file")
    return near ? .copy : []
  }

  func pagePoint(_ windowPoint: NSPoint) -> NSPoint {
    var p = convert(windowPoint, from: nil)
    if !isFlipped { p.y = bounds.height - p.y }
    return NSPoint(x: p.x / pageZoom, y: p.y / pageZoom)
  }

  override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
    trackingFiles = sender.draggingPasteboard.availableType(from: [.fileURL]) != nil
    return trackingFiles ? track(sender) : super.draggingEntered(sender)
  }

  override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
    trackingFiles ? track(sender) : super.draggingUpdated(sender)
  }

  override func draggingExited(_ sender: NSDraggingInfo?) {
    if trackingFiles { showTarget("") } else { super.draggingExited(sender) }
  }

  override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool {
    trackingFiles ? track(sender) == .copy : super.prepareForDragOperation(sender)
  }

  override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
    guard trackingFiles else { return super.performDragOperation(sender) }
    defer { showTarget("") }
    guard track(sender) == .copy, let id = imageTarget?.id,
      let urls = sender.draggingPasteboard.readObjects(
        forClasses: [NSURL.self],
        options: [.urlReadingFileURLsOnly: true]) as? [URL], !urls.isEmpty
    else { return false }
    let key = UUID().uuidString
    drops[key] = (id, urls)
    callAsyncJavaScript(
      "return await Pictures.takeDrop(key, id)",
      arguments: ["key": key, "id": id], in: nil, in: .page
    ) { [weak self] _ in
      self?.drops[key] = nil
    }
    return true
  }

  override func concludeDragOperation(_ sender: NSDraggingInfo?) {
    if !trackingFiles { super.concludeDragOperation(sender) }
  }

  override func draggingEnded(_ sender: NSDraggingInfo) {
    // AppKit also calls this for internal WebKit drags. WKWebView has no
    // implementation of this optional callback, so only clean up our file UI.
    guard trackingFiles else { return }
    trackingFiles = false
    showTarget("")
  }
}
