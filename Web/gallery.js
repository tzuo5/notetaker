"use strict";
const Gallery = (() => {
  const selected = new Map(),
    originals = new Set();
  const pending = new Set();
  const entryID = (p) => p.asset || (p.plot ? "plot" : "generated");
  function groups(b) {
    const byLine = new Map();
    const attachments = (doc.images || []).filter(
      (p) => p.block === (b?.id ?? null),
    );
    for (const p of attachments) {
      const key = b?.lines ? p.line : "";
      if (!byLine.has(key)) byLine.set(key, { line: key, items: [] });
      byLine.get(key).items.unshift(p);
    }
    const result = [...byLine.values()];
    if (!b || !result.length) return result;
    const diagram = Diagrams.choose(b);
    if (diagram) {
      const group =
        result.find((g) => g.items.some((p) => p.joinDiagram)) ||
        result.find((g) =>
          g.items.some((p) => p.drawing?.kind === diagram.kind),
        );
      if (group) {
        group.diagram = diagram;
        group.items.push({
          generated: diagram,
          title: Diagrams.title(diagram, doc.language === "en-en"),
        });
      }
    }
    if (b.plot) {
      const group =
        result.find((g) => g.items.some((p) => p.joinPlot)) ||
        result.find((g) =>
          g.items.some(
            (p) => !p.manual && PictureData.sharesTopic(p.title, b.plot.title),
          ),
        );
      if (group) {
        group.plot = b.plot;
        group.items.push({ plot: b.plot, title: b.plot.title });
      }
    }
    return result;
  }
  function widgets(b) {
    if (!b.lines || !doc.images?.length) return [];
    return groups(b).map((g) => ({
      line: g.line,
      // Stable between text updates. A newly analyzed image invalidates only
      // its own widget. No image bytes are part of the editor/history.
      key: JSON.stringify(
        g.items.map((p) => [
          p.asset,
          p.title,
          p.drawing,
          p.error,
          p.generated,
          p.plot,
          pending.has(p),
        ]),
      ),
      make: () => render(g, b),
    }));
  }
  function tool(name, title, fn, cls = "") {
    const button = action("", fn, "icon-button " + cls);
    button.type = "button";
    button.title = button.ariaLabel = title;
    button.append(icon(name));
    return button;
  }
  function render(g, b, wide = false) {
    const host = mk("figure", "gallery" + (wide ? " gallery-large" : ""));
    host.contentEditable = "false";
    host.setAttribute("aria-label", "课堂插图");
    host.dataset.photoLine = g.line || "";
    const key = (b?.id || "") + "/" + g.line;
    const lesson = doc.id;
    const entries = g.items;
    let current = Math.max(
      0,
      entries.findIndex((p) => entryID(p) === selected.get(key)),
    );
    let wheelAt = 0;
    const shift = (delta) => {
      current = (current + delta + entries.length) % entries.length;
      selected.set(key, entryID(entries[current]));
      update();
    };
    host.revealPhoto = (asset) => {
      const to = entries.findIndex((p) => p.asset === asset);
      if (to >= 0 && to !== current) shift(to - current);
      return to >= 0;
    };
    const adjust = () => {
      if (b?.lines && doc.blocks.includes(b)) Manuscript.align(b);
    };
    function update() {
      host.stopImage?.();
      host.stopImage = null;
      const p = entries[current],
        en = doc.language === "en-en";
      const focus = host.contains(document.activeElement)
        ? document.activeElement?.dataset.tool
        : null;
      const orig = originals.has(p.asset);
      const head = mk("div", "gallery-head"),
        box = mk("div", "gallery-view"),
        foot = mk("figcaption", "gallery-foot");
      host.dataset.asset = entryID(p);
      const heading = rich(mk("strong"), p.title || "课堂插图");
      heading.title = heading.textContent;
      head.append(heading, mk("div", "grow"));
      if (entries.length > 1) {
        const prev = tool("left", "上一张", () => shift(-1), "previous"),
          next = tool("right", "下一张", () => shift(1), "next");
        prev.dataset.tool = "prev";
        next.dataset.tool = "next";
        const count = mk(
          "span",
          "gallery-count",
          current + 1 + " / " + entries.length,
        );
        count.setAttribute("aria-live", "polite");
        head.append(prev, count, next);
      }
      const image = p.generated || (!orig && p.drawing);
      const drawing = image && Illustration.draw(image, p.title, en);
      if (drawing || p.plot) {
        box.append(drawing || chart(p.plot));
      } else {
        const img = mk("img");
        img.alt = p.description || p.title;
        img.draggable = false;
        img.width = p.width;
        img.height = p.height;
        if (p.width && p.height)
          img.style.aspectRatio = p.width + " / " + p.height;
        img.onload = adjust;
        box.append(img);
        const load = () => {
          mac("image", { id: lesson, asset: p.asset, full: true })
            .then((src) => {
              img.src = src;
            })
            .catch(() => {
              box.replaceChildren(mk("span", "hint", "原图暂时无法读取。"));
            });
        };
        if (
          wide ||
          pending.has(p) ||
          typeof IntersectionObserver === "undefined"
        )
          load();
        else {
          const observer = new IntersectionObserver(
            (records) => {
              if (records.some((r) => r.isIntersecting)) {
                observer.disconnect();
                load();
              }
            },
            { rootMargin: "450px" },
          );
          observer.observe(img);
          host.stopImage = () => observer.disconnect();
        }
      }
      if (!wide) {
        const enlarge = () => {
          const panel = dialog("查看插图");
          panel.append(render(g, b, true));
        };
        box.onclick = enlarge;
        box.title = "放大查看";
        head.append(tool("expand", "放大查看", enlarge, "enlarge"));
      }
      if (pending.has(p)) {
        const status = mk("span", "image-status");
        status.setAttribute("role", "status");
        status.append(mk("span", "loader"), "正在识别与重绘…");
        foot.append(status);
      } else if (p.drawing) {
        const modes = mk("div", "image-modes");
        modes.setAttribute("role", "group");
        modes.setAttribute("aria-label", "对照原图");
        for (const original of [false, true]) {
          const btn = action(original ? "原图" : "重绘图", () => {
            if (original) originals.add(p.asset);
            else originals.delete(p.asset);
            update();
          });
          btn.dataset.tool = original ? "original" : "drawing";
          btn.setAttribute("aria-pressed", String(orig === original));
          modes.append(btn);
        }
        foot.append(modes);
      } else
        foot.append(
          mk(
            "span",
            "hint",
            p.generated || p.plot
              ? "自动配图"
              : p.error
                ? "已保留原图"
                : "原图",
          ),
        );
      if (
        p.asset &&
        account.provider !== "local" &&
        !pending.has(p) &&
        (p.error || p.incomplete || p.local)
      ) {
        const retry = action(
          p.local ? "识别并归位" : "重试识图",
          () => {
            if (wide) close();
            Pictures.retry(p);
          },
          "small",
        );
        retry.title = p.error || "把这张图片和相关正文交给当前模型识别";
        foot.append(retry);
      }
      foot.append(mk("div", "grow"));
      if (p.asset && !wide) {
        const pos = action("移动", () => moveDialog(p), "small move-picture");
        pos.prepend(icon("move"));
        pos.title = "移动图片到其他段落";
        pos.disabled = !doc.blocks.length;
        foot.append(
          pos,
          tool(
            "trash",
            "从笔记移除图片",
            () => removeDialog(p),
            "remove-picture",
          ),
        );
      }
      host.replaceChildren(head, box, foot);
      if (p.uncertain && p.drawing && !orig) {
        host.append(
          mk(
            "div",
            "image-warning",
            "待核对 · " + p.uncertain.replace(/^待核对[：: ·]*/, ""),
          ),
        );
      } else if (p.incomplete || p.error)
        host.append(
          mk(
            "div",
            "image-warning",
            p.error || p.uncertain || "没有足够信息准确重绘。",
          ),
        );
      if (wide && p.description)
        host.append(rich(mk("div", "gallery-description"), p.description));
      if (focus)
        host
          .querySelector('[data-tool="' + CSS.escape(focus) + '"]')
          ?.focus({ preventScroll: true });
      requestAnimationFrame(adjust);
    }
    if (entries.length > 1) {
      host.tabIndex = 0;
      host.addEventListener("keydown", (e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          e.stopPropagation();
          shift(e.key === "ArrowLeft" ? -1 : 1);
        }
      });
      host.addEventListener(
        "wheel",
        (e) => {
          if (
            Math.abs(e.deltaX) < 8 ||
            Math.abs(e.deltaY) > Math.abs(e.deltaX) * 0.6
          )
            return;
          e.preventDefault();
          const now = performance.now();
          if (!wheelAt || now - wheelAt > 460) shift(e.deltaX > 0 ? 1 : -1);
          wheelAt = now;
        },
        { passive: false },
      );
    }
    update();
    return host;
  }
  function locate(p) {
    const b = doc.blocks.find((item) => item.id === p.block);
    if (b?.lines) Manuscript.reveal(b, p.line);
    const node = [...$("scroll").querySelectorAll(".gallery")].find((el) =>
      el.revealPhoto?.(p.asset),
    );
    if (!node) return;
    setFollow(false, captionFollow);
    $("scroll").scrollTop +=
      node.getBoundingClientRect().top -
      $("scroll").getBoundingClientRect().top -
      Math.max(10, (Panes.visibleHeight() - node.offsetHeight) / 2);
  }
  function moveDialog(p) {
    const panel = dialog("移动图片");
    const section = mk("label", "field", "小节"),
      blocks = mk("select"),
      anchor = mk("label", "field", "插在这段之后"),
      lines = mk("select"),
      preview = mk("div", "move-preview");
    blocks.id = "moveBlock";
    lines.id = "moveLine";
    for (const b of doc.blocks)
      blocks.add(new Option(b.title || Core.time(b.start), b.id));
    blocks.value = p.block || doc.blocks[0]?.id;
    function update() {
      const b = doc.blocks.find((t) => t.id === blocks.value);
      if (!b) return;
      anchor.hidden = preview.hidden = !b.lines;
      lines.replaceChildren();
      for (const l of b.lines || [])
        lines.add(new Option(l.md.slice(0, 46), l.id));
      lines.value = p.block === b.id ? p.line : b.lines?.at(-1)?.id;
      lines.onchange = () => {
        preview.textContent =
          b.lines?.find((l) => l.id === lines.value)?.md || "";
      };
      lines.onchange();
    }
    blocks.onchange = update;
    update();
    section.append(blocks);
    anchor.append(lines);
    const row = mk("div", "row");
    const move = action(
      "移动到这里",
      () => {
        if (!PictureData.move(doc, p, blocks.value, lines.value))
          return toast("正文已有变化，请重新选取段落。");
        close();
        refresh(p);
        locate(p);
      },
      "primary",
    );
    move.id = "confirmMove";
    row.append(mk("div", "grow"), action("取消", close), move);
    panel.append(section, anchor, preview, row);
  }
  function removeDialog(p) {
    const panel = dialog("从笔记移除图片？");
    const row = mk("div", "row");
    row.append(
      mk("div", "grow"),
      action("取消", close),
      action(
        "移除",
        () => {
          doc.images = doc.images.filter((x) => x !== p);
          close();
          refresh();
        },
        "outline danger",
      ),
    );
    panel.append(
      mk("p", "", "「" + p.title + "」会从这篇笔记移除。本机源文件不受影响。"),
      row,
    );
  }
  function unattached() {
    const box = $("firstImages");
    const all = groups(null);
    box.hidden = !all.length;
    box.replaceChildren(...all.map((g) => render(g, null)));
  }
  function refresh(prefer) {
    const top = $("scroll").getBoundingClientRect().top;
    const anchor =
      doc.book && !follow
        ? [...$("outline").querySelectorAll(".ProseMirror>[data-line]")].find(
            (l) => l.offsetHeight && l.getBoundingClientRect().bottom > top,
          )
        : null;
    const y = anchor?.getBoundingClientRect().top;
    PictureData.validate(doc);
    if (prefer)
      selected.set(
        (prefer.block || "") + "/" + (prefer.line || ""),
        prefer.asset,
      );
    for (const b of doc.blocks) {
      const host = $("extras-" + b.id);
      if (!host) continue;
      Workspace.refresh(b);
      renderExtras(host, b);
    }
    if (doc.book) Manuscript.layout();
    unattached();
    if (anchor?.isConnected)
      $("scroll").scrollTop += anchor.getBoundingClientRect().top - y;
    else if (mode && follow) latest();
    save();
  }
  function reset() {
    selected.clear();
    originals.clear();
    pending.clear();
    PictureData.validate(doc);
    for (const p of doc.images || [])
      if (p.analyzing) {
        delete p.analyzing;
        p.error = "上次识图中断，原图已保留。";
      }
    unattached();
  }
  return {
    groups,
    render,
    widgets,
    pending,
    refresh,
    reset,
    locate,
    unattached,
  };
})();
