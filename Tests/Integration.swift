import AppKit
import Foundation
import WebKit

extension App {
  func runIntegration() {
    let checkThemes = ProcessInfo.processInfo.environment["NOTE_THEME_TEST"] == "1"
    guard let directory = ProcessInfo.processInfo.environment["NOTE_TEST"],
      checkThemes || ProcessInfo.processInfo.environment["NOTE_AUDIO"] != nil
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
        if ProcessInfo.processInfo.environment["NOTE_SUB"] == "1" || checkThemes {
          try Account().store(key: "", remove: false)
        } else {
          try Account(provider: "local", model: "local").store(key: "", remove: false)
        }
        await wait(1600)
        print(try await js("document.title"))
        if checkThemes {
          guard let window = web.window else { throw Problem("Missing window") }
          window.setContentSize(NSSize(width: 1180, height: 800))
          _ = try await js("display(sample());'ok'")
          for name in ["light", "dark"] {
            _ = try await js(
              "$('appearance').click(); document.querySelector('#themeMenu [data-choice=\(name)]').click();'ok'"
            )
            await wait(220)
            guard try await js("document.documentElement.dataset.theme") == name,
              UserDefaults.standard.string(forKey: "appearance") == name,
              NSApp.appearance?.name == (name == "light" ? .aqua : .darkAqua)
            else { throw Problem("Native appearance mismatch") }
            let color = try await js("getComputedStyle(document.documentElement).backgroundColor")
            guard color == (name == "light" ? "rgb(250, 249, 245)" : "rgb(38, 38, 36)") else {
              throw Problem("Wrong notebook color")
            }
            try await shot("notebook-" + name)
            _ = try await js("$('appearance').click();'ok'")
            try await shot("menu-" + name)
            _ = try await js(
              "$('themeMenu').hidePopover(); document.querySelector('.term').click();'ok'")
            try await shot("sticker-" + name)
            _ = try await js(
              "$('sticker').hidden=true; jump(doc.blocks[1],2);document.querySelector('.note').click();'ok'"
            )
            try await shot("chart-" + name)
            _ = try await js(
              "endEdit();$('fold').click();$('scroll').scrollTop=$('row-b').offsetTop; 'ok'")
            try await shot("plot-" + name)
            _ = try await js("$('fold').click();$('settings').click();'ok'")
            try await shot("settings-" + name)
            _ = try await js("close(); display(sample());'ok'")
          }
          _ = try await js(
            "edit(doc.blocks[0]);$('draft').value='keep';$('draft').oninput();$('settings').click();$('model').value='unsaved';document.querySelector('#panel [data-choice=light]').click();'ok'"
          )
          await wait(300)
          guard
            try await js(
              "editor.draft==='keep' && $('model').value==='unsaved' && account.model!=='unsaved' && document.documentElement.dataset.theme==='light'"
            ) == "1"
          else { throw Problem("Appearance change interrupted editing") }
          web.reload()
          await wait(1000)
          guard try await js("document.documentElement.dataset.theme==='light' && !!doc") == "1"
          else { throw Problem("Appearance was lost on reload") }
          window.setContentSize(NSSize(width: 870, height: 610))
          _ = try await js(
            "$('settings').click(); $('service').value='custom'; $('service').onchange();'ok'")
          try await shot("custom")
          _ = try await js("close();display(sample());'ok'")
          try await shot("compact")
          _ = try await js(
            """
              const longFormula = 'a_1+'.repeat(42)+'a_{43}';
              doc.blocks[0].points.push('Term $'+longFormula+'$');
              doc.blocks[0].formula = longFormula;
              paint(doc.blocks[0]); 'ok'
            """)
          try await shot("equations")
          guard
            try await js(
              "['.math','.inline-math'].every(s=>Array.from(document.querySelectorAll(s)).some(el=>el.scrollWidth>el.clientWidth))"
            ) == "1"
          else { throw Problem("Long math needs its own scroll area") }
          _ = try await js(
            "mode='record'; working='正在录音'; partial='Simulating a recording';doc.blocks[2].graph='test';paint(doc.blocks[2]); refresh();latest();$('early').click();'ok'"
          )
          try await shot("compact-editor")
          guard
            try await js(
              "['scroll','lines'].every(id=>$(id).scrollWidth<=$(id).clientWidth) && document.body.scrollWidth<=innerWidth"
            ) == "1"
          else { throw Problem("Horizontal overflow") }
          _ = try await js(
            "$('appearance').click();document.querySelector('#themeMenu [data-choice=system]').click();'ok'"
          )
          await wait(200)
          guard NSApp.appearance == nil,
            try await js("document.documentElement.dataset.theme") == "system"
          else { throw Problem("System appearance was not restored") }
          guard
            try await js("editor && mode==='record' && !$('editor').hidden && !$('pending').hidden")
              == "1"
          else {
            throw Problem("Theme change interrupted live notes")
          }
          print("THEMES OK")
          exit(0)
        }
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
