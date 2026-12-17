import AppKit
import SwiftUI
import Translation

/// Only installed dictionaries are consulted while listening. Preparing a
/// language pair is a separate, explicit action in Settings.
@MainActor
final class CaptionTranslation {
  private var current: TranslationSession?
  private var pair = ""
  private var preparing = false
  private var preparation: NSView?
  private var unavailableUntil: Date?

  private func lookup(_ from: Locale.Language, _ to: Locale.Language) async
    -> LanguageAvailability.Status
  {
    if #available(macOS 26.4, *) {
      return await LanguageAvailability(preferredStrategy: .lowLatency).status(from: from, to: to)
    }
    return await LanguageAvailability().status(from: from, to: to)
  }

  func handle(
    _ operation: String, source: String, target: String, text: String, in window: NSWindow
  ) async throws -> String {
    guard ["en", "zh-Hans"].contains(source), target.count <= 16,
      target.range(of: #"^[a-z]{2,3}(-[A-Za-z]{2,4})?$"#, options: .regularExpression) != nil,
      source != target, text.utf8.count <= 12_000
    else { return "" }
    let from = Locale.Language(identifier: source)
    let to = Locale.Language(identifier: target)
    let key = source + "/" + target
    if operation == "downloadTranslation" {
      guard !preparing else { throw Problem("语言包正在准备中。") }
      preparing = true
      defer {
        preparation?.removeFromSuperview()
        preparation = nil
        preparing = false
        unavailableUntil = nil
      }
      guard await lookup(from, to) != .installed else { return "installed" }
      let ok: Bool = await withCheckedContinuation { result in
        var completed = false
        let loader = LanguageDownload(source: from, target: to) { success in
          guard !completed else { return }
          completed = true
          result.resume(returning: success)
        }
        // The SwiftUI task presents Apple's own language download confirmation
        // in this window. It has no access to lecture text or audio.
        let view = NSHostingView(rootView: loader)
        view.frame = NSRect(x: 0, y: 0, width: 1, height: 1)
        preparation = view
        window.contentView?.addSubview(view)
      }
      return ok ? "installed" : "supported"
    }
    if operation == "translationStatus" {
      switch await lookup(from, to) {
      case .installed:
        unavailableUntil = nil
        return "installed"
      case .supported: return "supported"
      default: return "unsupported"
      }
    }
    guard !text.isEmpty else { return "" }
    if pair != key || current == nil {
      if pair == key, let until = unavailableUntil, until > Date() { return "" }
      let installed = await lookup(from, to) == .installed
      pair = key
      current = nil
      guard installed else {
        unavailableUntil = Date().addingTimeInterval(20)
        return ""
      }
      unavailableUntil = nil
      if #available(macOS 26.4, *) {
        current = TranslationSession(
          installedSource: from, target: to, preferredStrategy: .lowLatency)
      } else {
        current = TranslationSession(installedSource: from, target: to)
      }
    }
    do {
      let value = try await current?.translate(text).targetText ?? ""
      if target == "zh-Hans" || target == "zh-Hant" {
        // The local model can mix variants on short, incomplete fragments.
        return value.applyingTransform(
          StringTransform("Traditional-Simplified"), reverse: target == "zh-Hant") ?? value
      }
      return value
    } catch {
      if key == pair { current = nil }
      return ""
    }
  }
}

private struct LanguageDownload: View {
  let source: Locale.Language
  let target: Locale.Language
  let finish: @MainActor (Bool) -> Void
  var body: some View {
    let config = TranslationSession.Configuration(source: source, target: target)
    Color.clear.translationTask(config) { session in
      do {
        try await session.prepareTranslation()
        finish(true)
      } catch {
        finish(false)
      }
    }
  }
}
