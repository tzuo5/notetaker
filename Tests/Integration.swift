import AppKit
import Foundation
import WebKit

extension App {
  func runIntegration() {
    guard let directory = ProcessInfo.processInfo.environment["NOTE_TEST"],
      ProcessInfo.processInfo.environment["NOTE_AUDIO"] != nil
    else { exit(2) }
    let target = URL(fileURLWithPath: directory)
    if ProcessInfo.processInfo.environment["NOTE_LIGHT"] == "1" {
      NSApp.appearance = NSAppearance(named: .aqua)
    }
    Task {
      func wait(_ ms: UInt64) async { try? await Task.sleep(nanoseconds: ms * 1_000_000) }
      func js(_ text: String) async throws -> String {
        let value: Any? = try await web.evaluateJavaScript(text)
        return String(describing: value ?? "null")
      }
      @MainActor func shot(_ name: String) async throws {
        await wait(350)
        let config = WKSnapshotConfiguration()
        config.snapshotWidth = 1100
        let img = try await web.takeSnapshot(configuration: config)
        let bitmap = NSBitmapImageRep(data: img.tiffRepresentation!)!
        try bitmap.representation(using: .png, properties: [:])!.write(
          to: target.appendingPathComponent(name + ".png"))
      }
      do {
        try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
        if ProcessInfo.processInfo.environment["NOTE_SUB"] == "1" {
          try Account().store(key: "", remove: false)
        } else {
          try Account(provider: "local", model: "local").store(key: "", remove: false)
        }
        await wait(1600)
        print(try await js("document.title"))
        if ProcessInfo.processInfo.environment["NOTE_RESUME"] == "1" {
          _ = try await js("$('retry').click();'resumed'")
          if ProcessInfo.processInfo.environment["NOTE_RETRY_PLOTS"] == "1" {
            _ = try await js(
              "for(let b of doc.blocks)if(b.graph&&!b.plot){b.plotError=false;queuePlot(b)};'plots'"
            )
          }
          if ProcessInfo.processInfo.environment["NOTE_CHART"] == "1" {
            _ = try await js("if(!doc.blocks[0].graph)requestChart(doc.blocks[0]);'plot'")
          }
        } else {
          try await shot("sample")
          print(try await js("document.querySelector('.term').click();$('sticker').innerText"))
          try await shot("sticker")
          _ = try await js("$('sticker').hidden=true;settings();'settings'")
          try await shot("settings")
          _ = try await js("close();startNew('import');'started'")
        }
        for _ in 0..<1900 {
          await wait(500)
          if try await js("!!doc && !isDemo() && !mode && !pumping && !plotBusy") == "1" { break }
        }
        print(
          try await js(
            "JSON.stringify({mode,pumping,pausedAI,toast:$('toast').textContent,blocks:doc.blocks.length,count:doc.captions.length})"
          ))
        try await shot("result")
        guard try await js("doc.captions.length>2") == "1" else { throw Problem("No captions") }
        if ProcessInfo.processInfo.environment["NOTE_IMPORT_ONLY"] == "1" {
          _ = try await js("persist();'ok'")
          await wait(750)
          guard try await js("doc.blocks.every(b=>!!b.points)") == "1" else {
            throw Problem("AI incomplete")
          }
          exit(0)
        }
        _ = try await js(
          "document.querySelector('.add').click();$('draft').value='Why is the area 32?';$('draft').oninput();'ok'"
        )
        if ProcessInfo.processInfo.environment["NOTE_SUB"] == "1" {
          _ = try await js("$('ask').click();'ok'")
          for _ in 0..<92 {
            await wait(500)
            if try await js("!!editor.messages[0]?.answer") == "1" { break }
          }
        }
        try await shot("question")
        _ = try await js("endEdit();persist();jump(doc.blocks[0],2);'ok'")
        await wait(500)
        let docID = try await js("doc.id")
        let saved = try library.read(docID)
        guard (saved["notes"] as? [Object])?.count == 1 else { throw Problem("Missing side note") }
        print("PERSIST OK")
        _ = try await js(
          "document.querySelectorAll('.words')[2].click();document.querySelector('.add').click();'ok'"
        )
        guard
          try await js("editor.quote===doc.captions[2].text && editor.at===doc.captions[2].start")
            == "1"
        else { throw Problem("Wrong source quote") }
        _ = try await js("endEdit();'ok'")
        let reopened = try library.read(docID)
        guard (reopened["captions"] as? [Object])?.count == (saved["captions"] as? [Object])?.count
        else { throw Problem("Missing transcript") }
        print("ANCHOR OK")
        if ProcessInfo.processInfo.environment["NOTE_SUB"] == "1" {
          guard try await js("!!doc.blocks[0].points") == "1" else {
            throw Problem("AI unavailable")
          }
        }
        exit(0)
      } catch {
        print("TEST FAILURE", error)
        exit(1)
      }
    }
  }
}
