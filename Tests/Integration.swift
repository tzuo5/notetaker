import AppKit
import Foundation
import WebKit

// DOM drag events alone don't exercise the optional AppKit completion callback.
private final class TestDrag: NSObject, NSDraggingInfo {
  var draggingSourceOperationMask: NSDragOperation = .move
  let draggingPasteboard = NSPasteboard.withUniqueName()
  let draggingSequenceNumber = 1
  let draggingLocation = NSPoint.zero
  let draggedImageLocation = NSPoint.zero
  var draggedImage: NSImage? { nil }
  weak var source: NSView?
  var draggingSource: Any? { source }
  var draggingDestinationWindow: NSWindow? { source?.window }
  var draggingFormation: NSDraggingFormation = .none
  var animatesToDestination = false
  var numberOfValidItemsForDrop = 1
  var springLoadingHighlight: NSSpringLoadingHighlight { .none }
  func resetSpringLoading() {}
  func slideDraggedImage(to screenPoint: NSPoint) {}
  func enumerateDraggingItems(
    options: NSDraggingItemEnumerationOptions, for view: NSView?, classes: [AnyClass],
    searchOptions: [NSPasteboard.ReadingOptionKey: Any] = [:],
    using block: (NSDraggingItem, Int, UnsafeMutablePointer<ObjCBool>) -> Void
  ) {}
}

extension App {
  func runIntegration() {
    if ProcessInfo.processInfo.environment["NOTE_INTERACTIVE"] == "1",
      ProcessInfo.processInfo.environment["NOTE_TEST"] != nil
    {
      return
    }
    let checkWorkspace = ProcessInfo.processInfo.environment["NOTE_DESK"] == "1"
    let checkThemes = ProcessInfo.processInfo.environment["NOTE_THEME_TEST"] == "1"
    let checkLong = ProcessInfo.processInfo.environment["NOTE_LONG"] == "1"
    let checkDocument = ProcessInfo.processInfo.environment["NOTE_DOCUMENT"] == "1"
    let feature = ProcessInfo.processInfo.environment["NOTE_FEATURE"]
    guard let directory = ProcessInfo.processInfo.environment["NOTE_TEST"],
      checkThemes || checkWorkspace || checkLong || checkDocument || feature != nil
        || ProcessInfo.processInfo.environment["NOTE_AUDIO"] != nil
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
        if !checkLong
          && (ProcessInfo.processInfo.environment["NOTE_SUB"] == "1" || checkThemes
            || checkWorkspace || checkDocument || feature != nil)
        {
          try Account().store(key: "", remove: false)
        } else {
          try Account(provider: "local", model: "local").store(key: "", remove: false)
        }
        await wait(1600)
        print(try await js("document.title"))
        if let feature {
          guard let window = web.window else { throw Problem("Missing window") }
          window.setContentSize(NSSize(width: 1240, height: 845))
          try await testFeature(feature, target: target, shot: shot)
          exit(0)
        }
        if checkDocument {
          guard let window = web.window else { throw Problem("Missing window") }
          window.setContentSize(NSSize(width: 1240, height: 845))
          _ = try await js("renderTheme('light');'ok'")
          try await shot("document")
          _ = try await js("$('contents').click();'ok'")
          try await shot("contents")
          _ = try await js("$('toc').hidePopover();renderTheme('dark');'ok'")
          try await shot("document-dark")
          if ProcessInfo.processInfo.environment["NOTE_VIEW_ONLY"] == "1" {
            _ = try await js("jump(doc.blocks.at(-2));'ok'")
            try await shot("material")
            _ = try await js("jump(doc.blocks.at(-1));'ok'")
            try await shot("last")
            print("DOCUMENT PREVIEW OK")
            exit(0)
          }
          let test = try String(contentsOfFile: "Tests/document.js", encoding: .utf8)
          let result = try await web.callAsyncJavaScript(
            "return await (" + test + ")(lessonID)", arguments: ["lessonID": try library.make()],
            in: nil, contentWorld: .page)
          guard let result = result as? String, result.hasPrefix("DOCUMENT OK") else {
            throw Problem("Document test did not finish")
          }
          print(result)
          try await shot("suggestion")
          exit(0)
        }
        if checkLong {
          let test = try String(contentsOfFile: "Tests/long-lesson.js", encoding: .utf8)
          let result = try await web.callAsyncJavaScript(
            "return await (" + test + ")(lessonID)", arguments: ["lessonID": try library.make()],
            in: nil, contentWorld: .page)
          guard let times = result as? String, times.hasPrefix("LONG LESSON OK") else {
            throw Problem("Failed to validate the long lesson")
          }
          print(times)
          exit(0)
        }
        if checkWorkspace {
          guard let window = web.window else { throw Problem("Missing window") }
          window.setContentSize(NSSize(width: 1180, height: 800))
          func run(_ code: String) async throws {
            _ = try await js(code + ";'done'")
            await wait(120)
          }
          func check(_ value: String) async throws {
            let result = try await js("!!(" + value + ")")
            if result != "1" {
              throw Problem(
                "Check failed: " + value + " " + (try await js("$('toast').textContent")))
            }
          }
          let identifier = try library.make()
          try await run(
            """
            display(example()); doc.id='\(identifier)';persist();
            if($('sidebar').hidden)$('library').click();
            $('newFolder').click(); $('folderName').value='物理学';$('panel').querySelector('.primary').click()
            """)
          try await check("document.querySelector('.folder-head').innerText.includes('物理学')")
          // Drag into an empty folder, then out again. AppKit also notifies the view
          // when a drag ends without an accepted drop.
          let drag = TestDrag()
          drag.source = web
          defer { drag.draggingPasteboard.releaseGlobally() }
          for destination in [0, 1] {
            try await run(
              """
              (() => {
                const dataTransfer = new DataTransfer();
                const send = (el, type) => el.dispatchEvent(new DragEvent(type,
                  { bubbles: true, cancelable: true, dataTransfer }));
                const row = document.querySelector('.file-row');
                const head = document.querySelectorAll('.folder-head')[\(destination)];
                send(row, 'dragstart');
                if (send(head, 'dragover')) throw Error('Folder rejected note');
                send(head, 'drop');
                send(row, 'dragend');
              })()
              """)
            web.draggingEnded(drag)
            try await check(
              "document.querySelectorAll('.folder')[\(destination)].querySelector('.file-row [aria-current=page]')"
            )
            let shelf = library.shelf()
            guard let folders = shelf["folders"] as? [Object],
              let folderID = folders.first?["id"] as? String,
              let locations = shelf["locations"] as? [String: String],
              locations[identifier] == (destination == 0 ? folderID : nil)
            else { throw Problem("Drag did not persist the note's folder") }
          }
          web.draggingEnded(drag)
          print("NATIVE NOTE DRAG COMPLETION AND FOLDER PERSISTENCE OK")
          try await run(
            "document.querySelector('.file-row .more').click();$('destination').selectedIndex=1;$('panel').querySelector('.primary').click()"
          )
          try await check(
            "document.querySelector('.folder:first-child .file-row [aria-current=page]')")
          try await run(
            """
            $('findNote').value='物理学';$('findNote').oninput();
            document.querySelector('.folder-head .tree-item').click()
            """)
          try await check("!document.querySelector('.file-row')")
          try await run("$('findNote').value='';$('findNote').oninput()")
          try await check("document.querySelector('.folder:first-child .file-row')")
          try await run(
            """
              const active=Workspace.editing(doc.blocks[0]);
              const start=active.view.state.doc.child(0).nodeSize+1;
            """)
          // Exercise WebKit click, shift-click and drag selection inside the test view.
          let bounds = try await web.evaluateJavaScript(
            """
            (() => {
              const a = active.view.coordsAtPos(start), b = active.view.coordsAtPos(start+5);
              return [a.left+1, b.left-1, (a.top+a.bottom)/2];
            })()
            """)
          guard let coords = bounds as? [Double], coords.count == 3 else {
            throw Problem("Missing text position")
          }
          @MainActor func mouse(
            _ kind: NSEvent.EventType, at x: Double, y: Double? = nil, extend: Bool = false
          )
            async throws
          {
            let point = NSPoint(x: x, y: web.bounds.height - (y ?? coords[2]))
            guard
              let event = NSEvent.mouseEvent(
                with: kind, location: point, modifierFlags: extend ? [.shift] : [],
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                context: nil,
                eventNumber: 1, clickCount: 1, pressure: kind == .leftMouseUp ? 0 : 1)
            else { throw Problem("Missing mouse event") }
            switch kind {
            case .leftMouseDown: web.mouseDown(with: event)
            case .leftMouseUp: web.mouseUp(with: event)
            default: web.mouseDragged(with: event)
            }
            await wait(65)
          }
          let selected = "!$('format').hidden && active.quote()?.quote==='已知初速度'"
          func verifySelection(_ action: String) async throws {
            if try await js("!!(" + selected + ")") != "1" {
              try await shot("selection-error")
              let details = try await js(
                "JSON.stringify({active:active.view.hasFocus(),range:active.quote(),native:window.getSelection().toString(),view:active.view.coordsAtPos(start),hidden:$('format').hidden})"
              )
              throw Problem(action + " failed at \(coords) \(details)")
            }
          }
          for i in 0...1 {
            try await mouse(.leftMouseDown, at: coords[i], extend: i == 1)
            try await mouse(.leftMouseUp, at: coords[i], extend: i == 1)
          }
          await wait(180)
          try await verifySelection("Shift click")
          try await mouse(.leftMouseDown, at: coords[1])
          try await mouse(.leftMouseUp, at: coords[1])
          try await check("!active.quote() && $('format').hidden")
          try await mouse(.leftMouseDown, at: coords[0])
          try await mouse(.leftMouseDragged, at: (coords[0] + coords[1]) / 2)
          try await mouse(.leftMouseDragged, at: coords[1])
          try await mouse(.leftMouseUp, at: coords[1])
          await wait(180)
          try await verifySelection("Drag")
          print("SHIFT CLICK AND DRAG OK")
          try await run(
            """
              const dock=$('format');
              for(const cls of ['.bold','.italic','.underline','.highlight-sky'])dock.querySelector(cls).click();
              dock.querySelector('.ink-mode').click();dock.querySelector('.ink-violet').click()
            """)
          try await check(
            "active.active('bold') && active.active('italic') && active.active('underline') && active.active('ink') && active.active('highlight')"
          )
          try await shot("format")
          try await run("dock.querySelector('.comment').click()")
          try await check("editor?.quote==='已知初速度' && editor.anchor.from===start")
          try await run(
            """
              $('draft').value='换一个初速度，面积如何变化？';
              $('draft').oninput();$('keep').click();
              const excerpt=doc.notes.find(n=>n.excerpt);
              active.view.dispatch(active.view.state.tr.insertText(' ① ',start));
              active.view.dispatch(active.view.state.tr.delete(start,start+1));
              paint(doc.blocks[0]);persist()
            """)
          try await check(
            "excerpt.anchor.from===start+2 && document.querySelector('.annotated') && doc.blocks[0].points[0].includes('$v_0') && Workspace.editing(doc.blocks[0])===active"
          )
          try await run("$('cards').click();document.querySelector('.card-review .small').click()")
          try await check(
            "doc.blocks[0].terms[0].pinned && document.querySelector('.card-review').innerText.includes('易混点')"
          )
          try await shot("deck")
          try await run("close();persist()")
          print("EDITOR OK")
          web.reload()
          await wait(1200)
          try await check(
            "doc.id==='\(identifier)' && document.querySelector('.folder:first-child .file-row') && document.querySelector('.annotated') && document.querySelector('.ink-violet') && doc.blocks[0].terms[0].pinned"
          )
          try await run(
            """
              const again=Workspace.editing(doc.blocks[0]);
              const note=doc.notes.find(n=>n.excerpt);
              again.view.dispatch(again.view.state.tr.delete(note.anchor.from,note.anchor.to))
            """)
          try await check(
            "!note.anchor && note.quote==='已知初速度' && document.querySelector('.excerpt').textContent.includes(note.quote)"
          )
          // Exercise the actual WebKit hit target, then allow a DOM observation
          // cycle to complete. Previously only the arrow remained collapsed.
          try await run(
            """
            const firstBlock = doc.blocks[0];
            firstBlock.lines.splice(1,0,{id:'example',md:'### 例题',source:0});
            Paper.sync(firstBlock);paint(firstBlock);Manuscript.layout();$('scroll').scrollTop=0
            """)
          for expanded in [false, true] {
            let center = try await web.evaluateJavaScript(
              """
              (() => {
                const r = document.querySelector('#row-a .fold-inline').getBoundingClientRect();
                return [r.left+r.width/2,r.top+r.height/2];
              })()
              """)
            guard let xy = center as? [Double], xy.count == 2 else {
              throw Problem("Missing fold control")
            }
            try await mouse(.leftMouseDown, at: xy[0], y: xy[1])
            try await mouse(.leftMouseUp, at: xy[0], y: xy[1])
            await wait(350)
            try await check(
              """
              document.querySelector('#row-a .fold-inline').ariaExpanded === '\(expanded)' &&
              !!document.querySelector('#row-a .point').offsetHeight === \(expanded) &&
              !!document.querySelector('#side-a .note').offsetHeight === \(expanded)
              """)
          }
          print("NATIVE NESTED HEADING AND MARGIN FOLD OK")
          try await run(
            "document.querySelector('.folder-head .more').click();$('folderName').value='物理';document.querySelector('#panel .primary').click()"
          )
          try await check("document.querySelector('.folder-head .tree-name').textContent==='物理'")
          try await run(
            "document.querySelector('.folder-head .more').click();document.querySelector('#panel .danger').click()"
          )
          try await check(
            "document.querySelector('.file-row') && document.querySelectorAll('.folder').length===1"
          )
          try await run("$('library').click()")
          try await check("$('sidebar').hidden")
          try await run(
            "$('library').click();$('settings').click();document.querySelector('.scale-controls button:last-child').click()"
          )
          guard abs(web.pageZoom - 1.1) < 0.001 else { throw Problem("Zoom failed") }
          try await check("$('scaleValue').textContent==='110%'")
          try await run("$('scaleValue').click();close()")
          // A cancelled image drag must clear its highlight. A subsequent
          // non-file completion must also be harmless.
          do {
            let oldTarget = web.imageTarget
            web.imageTarget = (
              identifier, CGRect(origin: web.pagePoint(.zero), size: .init(width: 20, height: 20))
            )
            drag.draggingSourceOperationMask = .copy
            drag.draggingPasteboard.setString("file:///test.png", forType: .fileURL)
            guard web.draggingEntered(drag) == .copy else { throw Problem("Image drag rejected") }
            try await check("document.body.dataset.dragging === 'over'")
            web.draggingEnded(drag)
            try await check("!document.body.dataset.dragging")
            web.imageTarget = oldTarget
            drag.draggingPasteboard.clearContents()
            drag.draggingSourceOperationMask = .move
          }
          web.draggingEnded(drag)
          print("FOLDERS OK")
          let folders = try String(contentsOfFile: "Tests/folders.js", encoding: .utf8)
          let nested = try await web.callAsyncJavaScript(
            "return await (" + folders + ")()", arguments: [:], in: nil, contentWorld: .page)
          web.draggingEnded(drag)
          guard nested as? String == "ok" else { throw Problem("Nested folder test failed") }
          web.reload()
          await wait(1200)
          try await check(
            "document.querySelector('#tree .folder .folder .folder .file-row [aria-current=page]')?.dataset.id === '\(identifier)'"
          )
          try await shot("folders")
          print("NESTED FOLDERS, MOVE, SEARCH AND REOPEN OK")
          try await run(
            """
              const lecture=sample();
              lecture.title='工程原理 · 图解课堂';
              lecture.notes=[];
              lecture.blocks=[
                {id:'p1',start:0,title:'反相积分器',points:['电容位于反馈支路。']},
                {id:'p2',start:10,title:'活塞压缩',points:['压缩气体时，体积变小。']},
                {id:'p3',start:20,title:'沿斜面下滑',points:['重力竖直向下，滑动摩擦力沿斜面向上。'],diagram:{kind:'incline',forces:[{name:'mg',angle:-90},{name:'N',angle:115},{name:'f',angle:25}]}},
                {id:'p4',start:30,title:'反馈控制',points:['输出经测量后反馈。'],diagram:{kind:'feedback',labels:['比较器','控制器','被控对象','测量环节']}}
              ];
              lecture.captions=lecture.blocks.map(({id,start},i)=>({
                block:id, start, end:start+10, text:[
                  'The capacitor is in the feedback branch of the integrator.',
                  'Pushing the piston down reduces the volume of the gas.',
                  'As the block slides down the incline, friction acts up the slope.',
                  'We measure the output and feed it back to the comparator.'
                ][i]
              }));
              lecture.duration=40;display(lecture)
            """)
          try await check(
            "document.querySelectorAll('.schematic svg').length===4 && !document.querySelector('.plot-request')"
          )
          for i in 1...4 {
            try await run("$('scroll').scrollTop=$('row-p\(i)').offsetTop")
            try await shot("diagram-\(i)")
          }
          try await run(
            """
              const specimens=Diagrams.kinds.map(kind=>Diagrams.draw(Core.diagram({kind,labels:['A','B','C','D']})));
            """)
          try await check(
            "specimens.every(svg=>svg.children.length>1&&!/NaN|undefined|Infinity/.test(svg.outerHTML))"
          )
          window.setContentSize(NSSize(width: 870, height: 610))
          try await run("for(let i=0;i<5;i++)mac('zoom',{step:1})")
          await wait(300)
          try await shot("zoom")
          try await check(
            "document.body.scrollWidth<=innerWidth+1 && $('scroll').scrollWidth<=$('scroll').clientWidth+1"
          )
          try await run("mac('zoom',{step:0})")
          guard abs(web.pageZoom - 1) < 0.001 else { throw Problem("Reset zoom failed") }
          window.setContentSize(NSSize(width: 1180, height: 630))
          try await run(
            """
            const gallery = document.createElement('section');
            gallery.style.cssText='position:fixed;inset:0;z-index:1000;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;padding:26px;background:var(--bg)';
            for (const figure of document.querySelectorAll('.figure.schematic')) {
              const copy=figure.cloneNode(true);
              copy.style.margin='0';
              gallery.append(copy);
            }
            document.body.append(gallery)
            """)
          try await check("gallery.children.length===4 && gallery.scrollHeight <= innerHeight+1")
          try await shot("diagrams")
          print("DIAGRAMS AND ZOOM OK")
          exit(0)
        }
        if checkThemes {
          guard let window = web.window else { throw Problem("Missing window") }
          window.setContentSize(NSSize(width: 1180, height: 800))
          _ = try await js("display(sample());'ok'")
          // Exercise the actual native chooser without ever requesting audio permission.
          let defaults = UserDefaults.standard
          let keys = ["lessonSource", "lessonBundle", "lessonScope"]
          let previous = keys.map { defaults.string(forKey: $0) }
          for key in keys { defaults.removeObject(forKey: key) }
          func picker(_ script: String) async throws {
            let result = try await web.callAsyncJavaScript(
              script, arguments: [:], in: nil, contentWorld: .page)
            guard result as? Bool == true else { throw Problem("Lesson picker: " + script) }
          }
          try await picker(
            """
            await begin('record');
            return $('record').textContent==='开始上课' && $('dialog').open &&
              $('microphone').getAttribute('aria-pressed')==='true' &&
              document.querySelector('.audio-scope').hidden &&
              !$('confirmLesson').disabled && !mode;
            """)
          try await picker(
            """
            $('computer').click();
            $('lessonApp').value='*';$('lessonApp').onchange();
            const ok = $('lessonHint').textContent.includes('通知') && !$('confirmLesson').disabled;
            $('closeDialog').click(); return ok && !mode;
            """)
          guard defaults.string(forKey: "lessonSource") == nil, speech == nil,
            library.list().isEmpty
          else { throw Problem("Cancel changed the lesson preference or started capture") }
          LessonInput.application(bundle: "notetaker.missing.player", name: "Absent").remember()
          try await picker(
            """
            await begin('record');
            await $('refreshApps').onclick();
            const ok = $('computer').getAttribute('aria-pressed')==='true' &&
              $('confirmLesson').disabled && !$('lessonApp').value &&
              $('lessonHint').textContent.includes('重新选择');
            $('microphone').click();
            const mic = !$('confirmLesson').disabled;
            $('computer').click();
            const disabled = $('confirmLesson').disabled;
            close();return ok && mic && disabled;
            """)
          // A player can disappear after the dialog has already queried running applications.
          try await picker(
            """
            await begin('record');
            const list=$('lessonApp');
            list.add(new Option('Unavailable','notetaker.missing.player'));
            list.value='notetaker.missing.player';list.onchange();
            const button=$('confirmLesson');
            let rejected=false;
            try { await button.onclick({currentTarget:button}); }
            catch { rejected=true; }
            const ok = rejected && $('dialog').open && !mode;
            close();return ok;
            """)
          guard speech == nil, library.list().isEmpty else {
            throw Problem("A vanished player started a new lesson")
          }
          LessonInput.all.remember()
          try await picker(
            """
            await begin('record');
            const ok = $('lessonApp').value==='*' && !$('confirmLesson').disabled;
            close();return ok;
            """)
          // Only the synthetic label is visible in the screenshot, even on another build machine.
          LessonInput.application(bundle: "com.google.Chrome", name: "Google Chrome").remember()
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
            try await picker(
              """
              await begin('record');
              const sel=$('lessonApp');
              if (!Array.from(sel.options).some(o=>o.value==='com.google.Chrome')) {
                sel.add(new Option('Google Chrome','com.google.Chrome'));
                sel.value='com.google.Chrome';sel.onchange();
              }
              $('closeDialog').blur();
              return sel.value==='com.google.Chrome' && !$('confirmLesson').disabled &&
                $('lessonHint').textContent.includes('其他标签页') &&
                $('computer').getAttribute('aria-pressed')==='true' &&
                $('dialog').scrollWidth <= $('dialog').clientWidth;
              """)
            try await shot("lesson-" + name)
            _ = try await js("$('microphone').click();'ok'")
            try await shot("mic-" + name)
            _ = try await js("close();'ok'")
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
            _ = try await js("close(); display(example());'ok'")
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
          try await picker(
            """
            await begin('record');
            return $('dialog').scrollWidth <= $('dialog').clientWidth;
            """)
          try await shot("lesson-compact")
          try await picker(
            """
            close();mode='record';doc.audioLabel='Google Chrome';
            fromMac('status',{id:doc.id,state:'正在录音',duration:0});
            fromMac('signal',{id:doc.id,value:'silent'});
            return $('record').textContent==='结束上课' &&
              $('listening').textContent.includes('暂未检测到电脑声音') &&
              $('badge').textContent.includes('等待播放') && $('pending').classList.contains('quiet');
            """)
          try await picker(
            """
            fromMac('signal',{id:doc.id,value:'sound'});
            const ok=$('listening').textContent==='正在听课' && $('badge').textContent.includes('Google Chrome')
              && !$('pending').classList.contains('quiet');
            fromMac('done',{id:doc.id,error:'',duration:390});
            return ok && !mode && $('pending').hidden && doc.duration===390;
            """)
          for (key, value) in zip(keys, previous) { defaults.set(value, forKey: key) }
          print("LESSON PICKER, CANCEL, RESUME AND MISSING APP OK")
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
            "mode='record'; working='上课中 · Google Chrome'; partial='Simulating a recording';doc.blocks[2].graph='test';paint(doc.blocks[2]); refresh();latest();$('early').click();'ok'"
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
          if try await js(
            "!!doc && !isDemo() && !mode && !pumping && !plotBusy && !Manuscript.busy()") == "1"
          {
            break
          }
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
          guard
            try await js(
              "!pausedAI && doc.blocks.every(b=>!!b.points) && (!doc.book || doc.book.cursor===doc.captions.length)"
            ) == "1"
          else {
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
