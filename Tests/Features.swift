import AVFoundation
import AppKit
import Foundation
import Speech
import WebKit

// The integration build always uses an isolated library. Network checks are
// opt-in, separate from Scripts/test.sh, and use synthetic speech.
extension App {
  func testFeature(
    _ feature: String, target: URL, shot: @escaping @MainActor (String) async throws -> Void
  ) async throws {
    func eval(_ code: String, _ args: Object = [:]) async throws -> String {
      let value = try await web.callAsyncJavaScript(
        code, arguments: args, in: nil, contentWorld: .page)
      return String(describing: value ?? "nil")
    }
    func pause(_ ms: Int) async throws { try await Task.sleep(nanoseconds: UInt64(ms) * 1_000_000) }
    func verifyExport() async throws {
      let value = try await web.callAsyncJavaScript(
        "return await exportBundle()", arguments: [:], in: nil, contentWorld: .page)
      guard let payload = value as? Object, let folder = payload["folder"] as? String,
        let assets = payload["images"] as? [Object], assets.count == 1,
        let asset = assets[0]["asset"] as? String
      else { throw Problem("Missing picture export") }
      let url = target.appendingPathComponent("sample.md")
      try LectureImages().export(payload, to: url)
      let text = try String(contentsOf: url, encoding: .utf8)
      for ext in ["png", "jpg"] {
        let path = folder + "/" + asset + "." + ext
        guard text.components(separatedBy: path).count == 2,
          let image = NSImage(contentsOf: target.appendingPathComponent(path)),
          image.size.width >= 500
        else { throw Problem("Invalid image file or reference: " + ext) }
      }
      let existing: Void? = try? LectureImages().export(payload, to: url)
      guard existing == nil else { throw Problem("Reused existing folder") }
      print("MARKDOWN AND IMAGE EXPORT OK")
    }
    func until(_ code: String, _ seconds: Int = 40) async throws {
      for _ in 0..<(seconds * 5) {
        if try await eval("return Boolean(" + code + ")") == "1" { return }
        try await pause(200)
      }
      print(
        try await eval(
          "return [$('toast').textContent, $('dialogMsg')?.textContent, $('translationStatus')?.textContent].join(' ')"
        ))
      throw Problem("Timed out " + code)
    }
    if feature == "workspace" {
      let script = try String(contentsOfFile: "Tests/features.js", encoding: .utf8)
      let id = try library.make()
      for phase in ["layout", "thread", "drop", "clear", "gallery", "languages", "end"] {
        let result = try await eval(
          "return await (" + script + ")(phase,id)", ["phase": phase, "id": id])
        guard result == "ok" else { throw Problem("Feature check failed " + phase) }
        try await shot(phase)
      }
      try await verifyExport()
      print("PANES, TRANSCRIPT, DRAG, GALLERY, MOVING AND RELOAD OK")
      return
    }
    if feature == "local" {
      let result = try await eval(
        """
        const accountLocal={provider:"local",model:"local",endpoint:"",language:"zh-zh"};
        await mac("settings",{account:accountLocal,key:"",remove:false});
        account=accountLocal;
        const original=example();
        original.id=id;
        original.language="zh-zh";
        original.captions=[{start:0,end:3,text:"旧笔记中的原文不应补译。"}];
        original.blocks=[];original.notes=[];delete original.book;
        display(original);
        mode="record";
        fromMac("status",{id:doc.id,state:"正在录音",duration:3});
        const say=(text,start,final=true)=>fromMac("caption",{id:doc.id,text,start,end:start+3,final});
        $("captionMode").value="source";$("captionMode").onchange();
        say("仅原文期间的内容。",3);
        $("captionMode").value="both";$("captionMode").onchange();
        say("处理器可以",6,false);
        window.completeLocal=()=>say("处理器可以访问主存。",6);
        return await mac("translationStatus",{source:"zh-Hans",target:"en"});
        """, ["id": try library.make()])
      guard result == "installed" else {
        throw Problem("Install English and Chinese to run this optional test")
      }
      try await until("!!$('provisional')?.querySelector('.translated')")
      _ = try await eval("window.completeLocal()")
      try await until("!LiveCaptions.busy()")
      _ = try await eval("fromMac('done',{id:doc.id,error:'',duration:9});await persist();")
      let text = try await eval(
        """
        const saved=await mac('load',{id:doc.id});
        const cs=saved.captions;
        return cs.length===3&&!cs[0].translation&&!cs[1].translation&&cs[2].translation?.language==='en'
          ? cs[2].translation.text : "";
        """)
      guard !text.isEmpty else {
        throw Problem("Local language switch backfilled or lost captions")
      }
      try await shot("local")
      print("LOCAL CHINESE TO ENGLISH OK · " + text)
      return
    }
    if feature == "stream" {
      guard let path = ProcessInfo.processInfo.environment["NOTE_AUDIO"] else {
        throw Problem("Missing audio fixture")
      }
      let id = try library.make()
      _ = try await eval(
        """
        mode="record";
        display({id,title:"处理器与主存 · 实时双语测试",book:Paper.create(),blocks:[],notes:[],captions:[],date:Date.now(),
          duration:0,language:"en-zh",audioSource:"application",audioLabel:"Test Player"});
        fromMac("status",{id,state:"正在录音",duration:0});
        window.startedAt=performance.now();
        window.events=[];
        new MutationObserver(()=>{
          const now=performance.now()-startedAt;
          const line=$("provisional");
          const draft=line?.querySelector(".translated .translation")?.textContent;
          const count=doc.captions.filter(c=>c.translation?.text).length;
          if(events.at(-1)?.text!==draft||events.at(-1)?.count!==count)
            events.push({ms:Math.round(now),text:draft,count,partial:!!line});
        }).observe($("lines"),{subtree:true,childList:true});
        """, ["id": id])
      let audio = try AVAudioFile(forReading: URL(fileURLWithPath: path))
      let transcriber = SpeechTranscriber(
        locale: Locale(identifier: "en-US"), preset: .timeIndexedProgressiveTranscription)
      guard let out = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber])
      else {
        throw Problem("No speech model")
      }
      let pipe = try AudioPipe(
        input: audio.processingFormat, format: out,
        url: try library.folder(id).appendingPathComponent("audio.caf")
      ) { error in fatalError(error.localizedDescription) }
      let analyzer = SpeechAnalyzer(modules: [transcriber])
      let reader = Task {
        for try await r in transcriber.results {
          let text = String(r.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
          if text.isEmpty { continue }
          self.emit(
            "caption",
            [
              "id": id, "start": r.range.start.seconds, "end": r.range.end.seconds, "text": text,
              "final": r.isFinal,
            ] as Object)
        }
      }
      let engine = Task {
        _ = try await analyzer.analyzeSequence(pipe.stream)
        try await analyzer.finalizeAndFinishThroughEndOfInput()
      }
      let at = Date()
      let early = Task {
        try await pause(5900)
        try await shot("live")
      }
      while audio.framePosition < audio.length {
        let buf = AVAudioPCMBuffer(pcmFormat: audio.processingFormat, frameCapacity: 2048)!
        try audio.read(into: buf)
        pipe.push(buf)
        let remain =
          Double(audio.framePosition) / audio.processingFormat.sampleRate + at.timeIntervalSinceNow
        if remain > 0 { try await pause(Int(remain * 1000)) }
      }
      pipe.close()
      try await engine.value
      try await reader.value
      try await early.value
      _ = try await eval("fromMac('done',{id:doc.id,error:'',duration:doc.duration})")
      try await until("!pumping && !LiveCaptions.busy() && !Manuscript.busy()", 150)
      try await shot("complete")
      print(
        try await eval(
          """
          await persist();
          return JSON.stringify({first:events.find(e=>e.text),fragments:events.filter(e=>e.text).length,
            translated:doc.captions.filter(c=>c.translation?.text).length,total:doc.captions.length,topics:doc.blocks.length});
          """))
      guard
        try await eval(
          """
          const saved=await mac("load",{id:doc.id});
          return events.some(e=>e.text&&e.partial)&&saved.captions.length>=3&&saved.captions.every(c=>c.translation?.text)
            &&saved.blocks.length>0&&saved.book.cursor===saved.captions.length;
          """) == "1"
      else { throw Problem("Missing live transcript, translation or outline") }
      print("PACED AUDIO TO BILINGUAL NOTE OK")
      return
    }
    if feature == "import-image" || feature == "view-image" {
      if feature == "import-image" {
        guard ProcessInfo.processInfo.environment["NOTE_IMAGE"] != nil else {
          throw Problem("Missing image")
        }
        _ = try await eval("await Pictures.choose()")
        try await until("doc.images?.length > 0")
        _ = try await eval("Gallery.locate(doc.images.at(-1))")
        try await shot("image-pending")
        try await until("!Pictures.busy()", 110)
        _ = try await eval("await persist();display(await mac('load',{id:doc.id}))")
      }
      _ = try await eval(
        """
        renderTheme("dark");
        $('toast').hidden=true;
        Gallery.locate(doc.images.at(-1));
        """)
      try await shot("image-dark")
      try await verifyExport()
      print(
        try await eval(
          "return JSON.stringify([doc.captions.length,doc.images.length, doc.images.at(-1).drawing?.kind,doc.images.at(-1).block,doc.images.at(-1).line,$('outline').querySelector('.gallery-count')?.textContent])"
        ))
      try await until("!!document.querySelector('.gallery')")
      _ = try await eval("renderTheme('light')")
      try await shot("image-light")
      _ = try await eval("document.querySelector('.gallery .enlarge')?.click()")
      try await shot("image-large")
      _ = try await eval("close();document.querySelector('.gallery [data-tool=original]')?.click()")
      try await shot("image-original")
      _ = try await eval("document.querySelector('.gallery .next')?.click()")
      try await shot("image-related")
      _ = try await eval(
        "document.querySelector('.gallery .previous')?.click();document.querySelector('.gallery .move-picture')?.click()"
      )
      try await shot("image-move")
      print("IMAGE RENDER OK")
      return
    }
    if feature == "download" {
      _ = try await eval("settings()")
      try await until("!$('translationStatus').textContent.includes('检查')")
      try await shot("language-packs")
      print(try await eval("return $('translationStatus').textContent"))
      if try await eval("return !$('downloadTranslation').hidden") == "1" {
        _ = try await eval("$('downloadTranslation').click()")
        try await until("!$('downloadTranslation').disabled", 600)
      }
      let result = try await eval("return $('translationStatus').textContent")
      print(result)
      guard result.contains("本机先译") else { throw Problem("Pack unavailable") }
      print("LANGUAGE DOWNLOAD OK")
      return
    }
    if feature == "cloud" || feature == "translate" {
      _ = try await eval(
        """
        const lesson=example();
        for(const c of lesson.captions) delete c.translation;
        lesson.id=uid;
        lesson.title='计算机体系结构 · 双语课堂';
        lesson.blocks[2].title='CPU 与主存';
        lesson.blocks[2].terms=[{word:"缓存（cache）",definition:"处理器与主存之间的高速存储。"}];
        lesson.book.active=lesson.blocks[2].id;
        lesson.audioSource="application"; lesson.audioLabel="Test Player";
        display(lesson);
        mode="record";
        fromMac('status',{id:doc.id,state:"正在录音",duration:31});
        window.t0=performance.now();
        window.liveTest=[];
        new MutationObserver(()=>{
          const v=[...$('lines').querySelectorAll(".translation")].map(e=>e.textContent).join(" | ");
          if(v&&liveTest.at(-1)?.[1]!==v)liveTest.push([Math.round(performance.now()-t0),v]);
        }).observe($('lines'),{subtree:true,childList:true});
        window.speechPart=(text,final=false)=>fromMac('caption',{id:doc.id,start:31,end:35,text,final});
        speechPart("Between the CPU and main memory");
        """, ["uid": try library.make()])
      try await until("$('provisional')?.querySelector('.translation')?.textContent")
      _ = try await eval("speechPart('Between the CPU and main memory, we have the cash.')")
      try await pause(feature == "cloud" ? 400 : 690)
      try await shot("draft")
      _ = try await eval(
        """
        speechPart('Between the CPU and main memory, we have the cash.',true);
        fromMac("caption",{id:doc.id,start:35,end:39,final:true,text:"It holds frequently accessed data so the processor can read it faster."});
        fromMac('done',{id:doc.id,error:""});
        """)
      try await until("!LiveCaptions.busy()", 60)
      try await shot("final")
      print(try await eval("await persist();return JSON.stringify(liveTest)"))
      guard
        try await eval(
          """
          const r=await mac("load",{id:doc.id});
          const c=r.captions;
          return c.slice(0,-2).every(x=>!x.translation)&&c.slice(-2).every(x=>!!x.translation?.text)
            && c.at(-2).text.includes("cash") && c.at(-2).translation.text.includes("缓存");
          """) == "1"
      else { throw Problem("No calibrated cache translation") }
      try await until("!pumping && !Manuscript.busy()", 130)
      _ = try await eval("await persist()")
      print("LIVE TRANSLATION OK")
      return
    }
    throw Problem("Unknown test mode")
  }
}
