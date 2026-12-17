"use strict";
// The notebook remains a single document. Rendering and inference use the same
// semantic IDs, independent of caption boundaries and the selected audio input.
const Manuscript = (() => {
  let scheduled = 0,
    waitingAt = 0,
    reviewing = false,
    trackLine = false,
    sourceEditor,
    lastTopic;
  const unread = new Set();
  function clearUnread() {
    unread.clear();
    $("follow").textContent = "回到最新";
    $("follow").removeAttribute("title");
  }
  const titleOf = (b) => b.title || "未命名小节";
  const row = (b) => $("row-" + b.id);
  const chapterRow = (c) => $("chapter-" + c.id);
  const locate = (b, id) =>
    row(b)?.querySelector(
      '.ProseMirror > [data-line="' + CSS.escape(id) + '"]',
    );
  const chapterOf = (b) => doc.book.chapters.find((c) => c.id === b.chapter);
  const timeFor = (b, id) =>
    doc.captions[b.lines.find((l) => l.id === id)?.source]?.start ?? b.start;
  const editorFor = (b) => Workspace.editing(b);
  function reset() {
    scheduled = 0;
    waitingAt = 0;
    reviewing = false;
    trackLine = false;
    sourceEditor = undefined;
    lastTopic = undefined;
    clearUnread();
    $("pending").classList.remove("following-line");
    $("outline").classList.toggle("paper", !!doc.book);
    $("toc").hidePopover();
    $("backfill").hidden = true;
    $("revisions").hidden = true;
  }
  function project(b, rows, changed) {
    const prior = b.lines,
      kept = new Set(rows.map((x) => x.id));
    const last = prior.find((l) => l.source !== undefined)?.source;
    b.lines = rows.map((item, i) => {
      const old = prior.find((l) => l.id === item.id);
      // Editing a sibling should not mark normalized Markdown as a student edit.
      if (old && !changed.has(item.id)) return old;
      const line = {
        source: old?.source ?? prior[i - 1]?.source ?? last,
        ...old,
        ...item,
      };
      if (!old || old.md !== line.md) {
        if (old && (old.suggestion || !old.user))
          Paper.remember(doc, b, old, "手动修改前");
        Paper.touched(doc, b, line, old?.md || "");
      } else line.user = true;
      return line;
    });
    for (const old of prior)
      if (!kept.has(old.id)) {
        const target =
          b.lines[Math.min(prior.indexOf(old), b.lines.length - 1)];
        if (old.md.trim()) {
          Paper.remember(doc, b, old, "已删除");
          Paper.touched(doc, b, { id: old.id, md: "" }, old.md);
        }
        for (const c of doc.captions)
          if (c.block === b.id && c.line === old.id) c.line = target?.id;
        for (const n of [...doc.notes, ...(doc.images || [])])
          if (n.block === b.id && n.line === old.id) n.line = target?.id;
      }
    b.edited = true;
    Paper.sync(b);
    // Ordinary typing only needs to realign this margin. A new peer heading
    // can also change the numbers of subsequent editors.
    const structureChanged =
      prior.length !== b.lines.length ||
      prior.some(
        (l, i) =>
          l.id !== b.lines[i].id ||
          Paper.headingLevel(l) !== Paper.headingLevel(b.lines[i]),
      );
    const titleChanged = b.lines.some(
      (l) => changed.has(l.id) && Paper.headingLevel(l),
    );
    requestAnimationFrame(() => {
      if (doc.blocks.includes(b)) {
        if (structureChanged) layout();
        else {
          if (titleChanged) collapsed(b);
          align(b);
        }
        status();
      }
    });
  }
  function chapter(c) {
    const el = mk("section", "grid chapter");
    el.id = "chapter-" + c.id;
    const body = mk("div", "chapter-body"),
      aside = mk("div");
    const fold = action(
      "",
      () => {
        if (mode) setFollow(false, captionFollow);
        c.closed = !c.closed;
        layout();
        save();
      },
      "fold-title",
    );
    fold.append(icon("down"));
    const name = mk("h1", "chapter-title", c.title);
    name.contentEditable = "plaintext-only";
    name.setAttribute("aria-label", "编辑大标题");
    name.spellcheck = false;
    name.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        name.blur();
      }
    };
    name.oninput = () => {
      const value = name.textContent.trim().slice(0, 120);
      if (value) {
        const old = c.title;
        c.title = value;
        Paper.touched(doc, null, { id: c.id, md: value }, old);
        c.user = true;
        save();
      }
    };
    name.onblur = () => {
      name.textContent = c.title;
    };
    body.append(fold, name);
    el.append(body, aside);
    return el;
  }
  function describeFold(btn, closed, number, name) {
    btn.setAttribute("aria-expanded", String(!closed));
    btn.title = btn.ariaLabel =
      (closed ? "展开" : "折叠") + " · " + number + " " + name;
  }
  function layout() {
    const outline = Paper.outline(doc);
    const root = $("outline"),
      want = [];
    for (const c of doc.book.chapters) {
      const title = chapterRow(c) || chapter(c);
      const field = title.querySelector("h1");
      if (document.activeElement !== field) field.textContent = c.title;
      field.dataset.sectionNumber = outline.chapters.get(c.id);
      describeFold(
        title.querySelector("button"),
        c.closed,
        field.dataset.sectionNumber,
        c.title,
      );
      want.push(title);
      for (const b of doc.blocks.filter((b) => b.chapter === c.id)) {
        const r = row(b);
        if (!r) continue;
        r.hidden = !!c.closed;
        collapsed(b, outline.blocks.get(b.id));
        want.push(r);
      }
    }
    const keep = new Set(want);
    for (const r of [...root.children])
      if (!keep.has(r)) {
        if (r.classList.contains("block")) Workspace.release(r.id.slice(4));
        r.remove();
      }
    for (let i = 0; i < want.length; i++)
      if (root.children[i] !== want[i])
        root.insertBefore(want[i], root.children[i] || null);
    for (const b of doc.blocks) align(b);
    if ($("toc").matches(":popover-open")) toc(outline);
  }
  function fold(b, id = b.lines[0].id) {
    if (!b.lines.some((l) => l.id === id && Paper.headingLevel(l))) return;
    if (mode) setFollow(false, captionFollow);
    b.folded ||= [];
    b.folded = b.folded.includes(id)
      ? b.folded.filter((x) => x !== id)
      : [...b.folded, id];
    collapsed(b);
    align(b);
    save();
  }
  function collapsed(b, rows = Paper.outline(doc).blocks.get(b.id)) {
    const el = row(b);
    if (!el || !rows) return;
    editorFor(b)?.setOutline(rows);
    const first = rows.get(b.lines[0]?.id);
    const btn = el.querySelector(".fold-title");
    if (btn) {
      btn.hidden = !first?.number;
      if (!btn.hidden)
        describeFold(btn, first.closed, first.number, titleOf(b));
    }
    // A student can type another ## inside the same editor. It is a sibling.
    el.classList.toggle(
      "rolled",
      !!first?.closed && b.lines.slice(1).every((l) => rows.get(l.id).hidden),
    );
    const tail = rows.get(b.lines.at(-1)?.id);
    $("extras-" + b.id).hidden = !!(tail?.hidden || tail?.closed);
    for (const toggle of el.querySelectorAll(".fold-inline")) {
      const node = toggle.closest("[data-line]");
      const info = rows.get(node.dataset.line);
      if (info)
        describeFold(toggle, info.closed, info.number, node.textContent);
    }
    for (const fig of el.querySelectorAll(".gallery[data-photo-line]")) {
      const info = rows.get(fig.dataset.photoLine);
      fig.classList.toggle("rolled-line", !!(info?.hidden || info?.closed));
    }
  }
  function markSource(b, line) {
    const api = editorFor(b);
    if (api !== sourceEditor) sourceEditor?.markSource();
    sourceEditor = api;
    api?.markSource(line);
    return line && locate(b, line);
  }
  function reveal(b, line) {
    const c = chapterOf(b);
    if (!c) return;
    const id = line || b.lines[0]?.id;
    const path =
      b.folded?.length && Paper.outline(doc).blocks.get(b.id)?.get(id);
    if (c.closed || path?.hidden || path?.closed) {
      c.closed = false;
      if (path)
        b.folded = b.folded.filter(
          (x) => x !== id && !path.parents.includes(x),
        );
      layout();
      save();
    }
    return markSource(b, line);
  }
  function tools(b, body, head) {
    const foldBtn = action("", () => fold(b), "fold-title");
    foldBtn.append(icon("down"));
    body.append(foldBtn);
    const seek = action(
      "",
      () => {
        const api = editorFor(b);
        const line = api?.view.state.selection.$from.parent.attrs.line;
        const l = b.lines.find((l) => l.id === line);
        if (!l || !(l.sources?.length > 1)) {
          jump(b, l?.source ?? b.lines[0].source, l?.id);
          return;
        }
        const panel = dialog("这段笔记的课堂原话");
        for (const index of [...l.sources].sort((a, b) => a - b)) {
          const c = doc.captions[index];
          if (!c) continue;
          const ref = action(
            Core.time(c.start) + "　" + c.text,
            () => {
              close();
              jump(b, index, l.id);
            },
            "wide source-choice",
          );
          panel.append(ref);
        }
      },
      "small line-source",
    );
    seek.title = seek.ariaLabel = "定位到原话";
    seek.append(icon("sound"));
    head.append(seek);
    body.addEventListener("click", (e) => {
      const el = e.target.closest("[data-line]");
      if (
        !el ||
        e.target.closest("[data-review],[data-annotation],[data-term],button")
      )
        return;
      const l = b.lines.find((x) => x.id === el.dataset.line);
      if (
        !l ||
        !Number.isInteger(l.source) ||
        !window.getSelection().isCollapsed
      )
        return;
      selection = { ...doc.captions[l.source], block: b.id, line: l.id };
      setFollow(false, false);
      highlight(l.source, true);
    });
  }
  function nearby(b, y) {
    let line;
    for (const el of row(b).querySelectorAll(".ProseMirror>[data-line]")) {
      if (!el.offsetHeight) continue;
      if (el.getBoundingClientRect().top <= y + 5) line = el.dataset.line;
    }
    return line;
  }
  function align(b) {
    const el = row(b);
    if (!el || !b.lines || el.hidden) return;
    const side = $("side-" + b.id);
    const origin = el.getBoundingClientRect().top;
    for (const note of side.querySelectorAll("button.note")) {
      note.style.marginTop = "";
      const anchor = locate(b, note.dataset.line || "");
      note.hidden = !!anchor?.matches(".rolled-line, .closed-heading");
      if (note.hidden || !anchor?.offsetHeight) continue;
      const target = anchor.getBoundingClientRect().top - origin;
      const delta = target - (note.getBoundingClientRect().top - origin);
      if (delta > 0) note.style.marginTop = delta + "px";
    }
  }
  function toc(outline = doc.book && Paper.outline(doc)) {
    const box = $("toc"),
      bar = $("contents").getBoundingClientRect();
    const entry = (label, level, fn, number) => {
      const item = action(
        label,
        () => {
          box.hidePopover();
          fn();
        },
        "toc-link toc-" + Math.min(level, 4),
      );
      if (number) item.prepend(mk("span", "toc-number", number + " "));
      item.title = item.textContent;
      box.append(item);
    };
    box.style.left =
      Math.max(8, Math.min(innerWidth - 335, bar.left - 6)) + "px";
    box.style.top = bar.bottom + 6 + "px";
    box.style.maxHeight = Math.max(150, innerHeight - bar.bottom - 18) + "px";
    box.replaceChildren(mk("div", "toc-caption", "本文目录"));
    if (!doc.book)
      for (const b of doc.blocks) entry(titleOf(b), 2, () => jump(b));
    else
      for (const c of doc.book.chapters) {
        entry(
          c.title,
          1,
          () => {
            c.closed = false;
            layout();
            setFollow(false, captionFollow);
            $("scroll").scrollTop = chapterRow(c).offsetTop;
            save();
          },
          outline.chapters.get(c.id),
        );
        for (const b of doc.blocks.filter((b) => b.chapter === c.id)) {
          for (const l of b.lines) {
            const number = outline.blocks.get(b.id).get(l.id).number;
            if (!number) continue;
            const label =
              l.md.replace(/^#{1,6}\s+|\*\*|__/g, "") || "未命名小节";
            entry(
              label,
              number.split(".").length,
              () => {
                setFollow(false, captionFollow);
                const target = reveal(b, l.id) || row(b);
                $("scroll").scrollTop +=
                  target.getBoundingClientRect().top -
                  $("scroll").getBoundingClientRect().top -
                  10;
              },
              number,
            );
          }
        }
      }
    if (!doc.blocks.length)
      box.append(mk("p", "hint", "出现第一个主题后就能从这里跳转。"));
  }
  function review(b, id) {
    const l = b.lines.find((l) => l.id === id);
    if (!l?.suggestion) return;
    const q = l.suggestion,
      c = doc.captions[q.source];
    const panel = dialog("核对课堂原话");
    const text = (kind, value) => {
      const line = mk("p", "review-line");
      line.append(NotebookEditor.preview(value, math));
      panel.append(mk("b", "hint", kind), line);
    };
    text("我的原文", l.md);
    text("建议替换为", q.md);
    if (q.reason) panel.append(mk("p", "hint", q.reason));
    if (c) {
      panel.append(mk("blockquote", "evidence", c.text));
      panel.append(
        action(
          "定位原话 · " + Core.time(c.start),
          () => {
            close();
            jump(doc.blocks.find((t) => t.id === c.block) || b, q.source);
          },
          "small locate",
        ),
      );
    }
    const act = (pick) => {
      if (l.suggestion !== q) {
        close();
        return;
      }
      Paper.decide(doc, b, l, pick);
      close();
      paint(b);
      layout();
      status();
      save();
    };
    const bar = mk("div", "row");
    bar.append(
      mk("div", "grow"),
      action("保留我的", () => act(false), "outline"),
      action("替换", () => act(true), "primary"),
    );
    panel.append(bar);
  }
  function revisions() {
    const panel = dialog("正文历史版本");
    for (const b of doc.blocks)
      for (const l of b.lines)
        if (l.suggestion)
          panel.append(
            action(
              "待确认 · " + l.md.slice(0, 70),
              () => review(b, l.id),
              "wide review-list",
            ),
          );
    for (const h of [...doc.book.history].reverse()) {
      const b = doc.blocks.find((b) => b.id === h.topic);
      if (!b) continue;
      const item = mk("section", "revision");
      const restore = action(
        "恢复",
        () => {
          const l = b.lines.find((l) => l.id === h.line);
          if (l) Paper.restore(doc, b, l, h);
          else {
            const entry = {
              id: h.line,
              md: h.md,
              node: h.node,
              source: h.source,
              sources: h.sources,
            };
            b.lines.push(entry);
            Paper.touched(doc, b, entry, "");
            Paper.sync(b);
          }
          close();
          paint(b);
          layout();
          jump(b, h.source);
          status();
          save();
        },
        "small locate",
      );
      const bar = mk("div", "row");
      bar.append(mk("b", "", titleOf(b)), mk("div", "grow"), restore);
      const preview = mk("p", "review-line");
      preview.append(NotebookEditor.preview(h.md, math));
      item.append(
        bar,
        mk(
          "span",
          "hint",
          h.reason + " · " + new Date(h.time).toLocaleTimeString("zh-CN"),
        ),
        preview,
      );
      panel.append(item);
    }
  }
  function init() {
    $("contents").onclick = () => {
      if ($("toc").matches(":popover-open")) return $("toc").hidePopover();
      toc();
      $("toc").showPopover();
      $("toc").querySelector("button")?.focus();
    };
    $("toc").ontoggle = () => {
      $("contents").setAttribute(
        "aria-expanded",
        String($("toc").matches(":popover-open")),
      );
    };
    $("revisions").onclick = revisions;
    $("continueLesson").onclick = () => begin("record", true);
    new ResizeObserver(() => {
      if (doc?.book) for (const b of doc.blocks) align(b);
    }).observe($("scroll"));
  }
  function progress() {
    const count = doc.book.chapters.length;
    const pending = doc.captions.length - doc.book.cursor;
    const reviews = doc.blocks.reduce(
      (n, b) => n + b.lines.filter((l) => l.suggestion).length,
      0,
    );
    $("revisions").hidden = !doc.book.history.length && !reviews;
    $("revisions").classList.toggle("review-alert", !!reviews);
    $("revisions").title = reviews ? reviews + " 处替换待确认" : "正文历史版本";
    $("progress").textContent = pausedAI
      ? "已暂停整理"
      : count
        ? count +
          " 个主题" +
          (pumping ? " · 整理中" : reviewing ? " · 核对层级" : "")
        : pumping
          ? "正在整理…"
          : "";
    const checkpoint = doc.captions[doc.book.cursor - 1];
    if (mode === "record" && checkpoint && !pausedAI && !pumping && !reviewing)
      $("progress").textContent += " · 已整理至 " + Core.time(checkpoint.end);
    $("suspend").hidden = !pumping || pausedAI || pending < 6;
    $("retry").hidden = !(
      pending &&
      account.provider !== "local" &&
      !pumping &&
      (!mode || pausedAI)
    );
    $("contents").title = "展开目录";
  }
  function received(c) {
    const i = doc.captions.length;
    const line = { start: c.start, end: c.end, text: c.text, block: null };
    doc.captions.push(line);
    for (const n of new Set([...doc.notes, ...(editor ? [editor] : [])])) {
      if (!n.block && n.waiting == null && n.at < c.end) {
        n.waiting = i;
        n.quote = c.text;
        n.at = c.start;
        if (editor === n) {
          $("quote").textContent = c.text.slice(0, 240);
          $("editorTitle").textContent = "旁注　" + Core.time(n.at);
        }
      }
    }
    $("provisional")?.remove();
    newLine(line, i);
    latestCaption();
    partial = "";
    $("partial").textContent = "";
    doc.duration = Math.max(doc.duration, c.end);
    if (mode === "record") {
      const from = Math.max(scheduled, doc.book.cursor);
      const first = doc.captions[from];
      const fresh = !from;
      if (first && (c.end - first.start >= (fresh ? 4 : 12) || i - from >= 6))
        flush();
      else if (!waitingAt) {
        waitingAt = Date.now();
        batchTimer = setTimeout(flush, fresh ? 2000 : 8000);
      }
    } else if (mode === "import" && !doc.textOnly && i - doc.book.cursor >= 100)
      flush();
    $("duration").textContent =
      (mode === "import" ? Core.time(c.end) + " / " : "") +
      Core.time(doc.duration);
    status();
    save();
  }
  function flush() {
    clearTimeout(batchTimer);
    waitingAt = 0;
    if (!doc.book) return;
    scheduled = doc.captions.length;
    if (!pumping && doc.book.cursor === scheduled) reviewIfNeeded();
    else processUpdates();
  }
  function bind() {
    for (const n of new Set([...doc.notes, ...(editor ? [editor] : [])])) {
      if (n.block && doc.blocks.some((b) => b.id === n.block)) continue;
      let c = doc.captions[n.waiting];
      if (!c && !mode) c = doc.captions.at(-1);
      if (!c?.block) continue;
      n.block = c.block;
      n.line = c.line;
      n.at = c.start;
      n.quote = c.text;
      delete n.waiting;
    }
  }
  function updateVisible() {
    const box = $("scroll"),
      edge = box.getBoundingClientRect().top;
    const anchor = [...$("outline").children].find(
      (el) => !el.hidden && el.getBoundingClientRect().bottom > edge,
    );
    const offset = anchor?.getBoundingClientRect().top;
    const previous = follow;
    follow = false;
    bind();
    PictureData.validate(doc);
    Gallery.unattached();
    for (const b of doc.blocks) {
      paint(b);
      paintNotes(b);
      if (
        b.graph &&
        !b.plot &&
        !b.plotError &&
        !plots.includes(b) &&
        !plannedGraphs.has(b)
      ) {
        plannedGraphs.add(b);
        queuePlot(b);
      }
    }
    layout();
    follow = previous;
    if (
      mode &&
      follow &&
      (trackLine || doc.book.active === doc.blocks.at(-1)?.id)
    )
      latest();
    else if (anchor?.isConnected)
      box.scrollTop += anchor.getBoundingClientRect().top - offset;
    status();
  }
  const plannedGraphs = new WeakSet();
  // The most recent edit and the last paragraph may be many pages apart.
  function followRecent(explicit) {
    if (!trackLine && !explicit) return false;
    const dest = Paper.recent(doc);
    if (!dest) return false;
    const { block, line } = dest;
    let target = explicit ? reveal(block, line.id) : locate(block, line.id);
    if (!target || !target.getClientRects().length) return true;
    const previous = $("outline").querySelector(".source-line");
    if (previous && previous !== target) target = markSource(block, line.id);
    const box = $("scroll"),
      bounds = box.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    trackLine =
      block !== doc.blocks.at(-1) ||
      box.scrollHeight - (rect.top - bounds.top + box.scrollTop) >
        box.clientHeight;
    $("pending").classList.toggle("following-line", trackLine);
    const visible =
      Panes.visibleHeight() - (trackLine ? $("pending").offsetHeight : 0);
    if (
      explicit ||
      rect.top < bounds.top ||
      rect.bottom > bounds.top + visible
    ) {
      box.scrollTop +=
        rect.top - bounds.top - Math.max(0, (visible - rect.height) * 0.4);
    }
    return trackLine || explicit;
  }
  // A single aside stays out of the reader's way. Follow a sustained
  // return to the same topic only while the reader is still following.
  function showDestination(changed) {
    const link = $("backfill");
    if (mode !== "record" || !changed.size) return;
    const dest = Paper.recent(doc);
    if (!dest) return;
    const { block: b, line } = dest;
    if (!follow) {
      for (const id of changed) unread.add(id);
      $("follow").textContent = unread.size + " 处更新 · 回到最新";
      $("follow").title = titleOf(b) + " · " + line.md;
    } else if (lastTopic === b.id && b !== doc.blocks.at(-1)) {
      trackLine = true;
    }
    lastTopic = b.id;
    if (b === doc.blocks.at(-1)) {
      link.hidden = true;
      return;
    }
    link.textContent = "↑ 已补入「" + titleOf(b) + "」";
    link.title = line.md;
    link.onclick = () => {
      const current = Paper.recent(doc);
      if (current) jump(current.block, current.source, current.line.id);
    };
    link.hidden = false;
  }
  function busy() {
    return reviewing;
  }
  async function reviewIfNeeded() {
    if (
      reviewing ||
      pumping ||
      pausedAI ||
      account.provider === "local" ||
      !doc?.book
    )
      return;
    const book = doc.book,
      g = generation;
    const pending = book.cursor - (book.reviewed || 0);
    const elapsed =
      (doc.captions[book.cursor - 1]?.end || 0) - (book.reviewTime || 0);
    if (
      !doc.blocks.length ||
      pending < 24 ||
      (mode && (book.imported || elapsed < 540))
    )
      return;
    reviewing = true;
    status();
    try {
      const request = Paper.reviewRequest(doc);
      const answer = await infer("review", request);
      if (g !== generation) return;
      Paper.review(doc, answer, request);
      updateVisible();
      save();
    } catch {
      // Failure of optional global cleanup must not stall live writing.
      if (g === generation) {
        book.reviewTime = doc.captions[book.cursor - 1]?.end || 0;
        toast("这次未能重新核对层级，已保留原来的笔记和字幕。");
      }
    } finally {
      if (g === generation) {
        reviewing = false;
        status();
      }
    }
  }
  async function processUpdates() {
    if (
      pumping ||
      pausedAI ||
      account.provider === "local" ||
      !doc?.book ||
      doc.book.cursor >= scheduled
    )
      return;
    const g = generation;
    pumping = true;
    status();
    try {
      if (doc.book.imported && !doc.book.planned && doc.captions.length > 36) {
        const plan = await infer("structure", Paper.planRequest(doc));
        if (g !== generation) return;
        doc.book.forecast = Paper.forecast(plan.forecast);
        doc.book.planned = true;
      }
      let retried = false;
      while (g === generation && !pausedAI && doc.book.cursor < scheduled) {
        // If another update became due while the model was busy, include
        // everything finalized since then. Never start a second writer.
        if (mode === "record") {
          scheduled = doc.captions.length;
          clearTimeout(batchTimer);
          waitingAt = 0;
        }
        const end = Paper.batchEnd(doc, doc.book.imported, scheduled);
        const request = Paper.context(doc, end);
        let response;
        try {
          response = await infer("compose", request);
        } catch (error) {
          if (g !== generation || pausedAI) return;
          // Only recover a timeout on the subscription path. Never repeat a
          // paid API call, authorization error or deliberate pause automatically.
          if (
            !retried &&
            account.provider === "sub" &&
            String(error?.message || error).includes("订阅请求超时")
          ) {
            retried = true;
            toast("整理超时，正在重试。字幕已保存在本机。");
            // Rebuild the request from the same cursor, taking any new edits
            // and accumulated captions into account.
            continue;
          }
          throw error;
        }
        retried = false;
        if (g !== generation) return;
        // Wait for an active input method to commit before reconciling the view.
        while (
          g === generation &&
          doc.blocks.some((b) => editorFor(b)?.view.composing)
        )
          await new Promise((resolve) => setTimeout(resolve, 80));
        if (g !== generation) return;
        const changed = Paper.apply(doc, response, end, request);
        showDestination(changed);
        updateVisible();
        save();
      }
    } catch (error) {
      if (g === generation) {
        pausedAI = true;
        toast(error);
      }
    } finally {
      if (g === generation) {
        pumping = false;
        reviewIfNeeded();
        if (
          !mode &&
          doc.book.cursor === doc.captions.length &&
          !doc.blocks.length &&
          !$("outline").children.length
        )
          $("outline").append(
            mk("div", "empty", "字幕已保留，暂未提取出课程要点。"),
          );
        status();
        save();
      }
    }
  }
  return {
    init,
    reset,
    layout,
    tools,
    fold,
    reveal,
    review,
    project,
    progress,
    received,
    flush,
    bind,
    updateVisible,
    align,
    timeFor,
    nearby,
    busy,
    clearUnread,
    followRecent,
  };
})();
