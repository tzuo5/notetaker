"use strict";
const Workspace = (() => {
  let shelf,
    entries = [],
    zoom = 100;
  const narrow = matchMedia("(max-width: 1010px)");
  const editors = new Map();
  const searchClosed = new Set();
  let selected;
  // User preferences live next to the library, independent of a lecture.
  function preference(key, value) {
    shelf[key] = value;
    return mac("shelf", { shelf });
  }
  function syncShelf() {
    renderTree();
    return mac("shelf", { shelf });
  }
  function showSide(shown) {
    $("sidebar").hidden = !shown;
    $("library").setAttribute("aria-expanded", String(shown));
    $("shade").hidden = !narrow.matches || !shown;
    hideFormat();
  }
  function current(note) {
    if (!shelf) return;
    if (note.id !== "sample") {
      let entry = entries.find((x) => x.id === note.id);
      if (!entry) {
        entry = { id: note.id };
        entries.unshift(entry);
      }
      const changed = entry.title !== note.title;
      entry.title = note.title;
      if (
        !changed &&
        $("tree").querySelector('[aria-current="page"]')?.dataset.id === note.id
      )
        return;
    }
    renderTree();
  }
  function controls(panel, ...items) {
    const row = mk("div", "row");
    row.append(...items);
    panel.append(row);
  }
  function folderDialog(folder) {
    const panel = dialog(folder ? "管理文件夹" : "新建文件夹");
    const label = mk("label", "field", "名称"),
      input = mk("input");
    input.value = folder?.name || "";
    input.placeholder = "例如　物理学";
    input.maxLength = 60;
    input.id = "folderName";
    label.append(input);
    panel.append(label);
    async function submit() {
      const name = input.value.trim();
      if (!name) return input.focus();
      if (shelf.folders.some((f) => f !== folder && f.name === name))
        return toast("已有同名文件夹");
      if (folder) folder.name = name;
      else shelf.folders.push({ id: uid(), name });
      $("findNote").value = "";
      await syncShelf();
      close();
    }
    const remove = action(
      "移除文件夹",
      async () => {
        shelf.folders = shelf.folders.filter((f) => f !== folder);
        for (const [id, dest] of Object.entries(shelf.locations))
          if (dest === folder.id) delete shelf.locations[id];
        await syncShelf();
        close();
      },
      "danger",
    );
    if (folder)
      panel.append(
        mk("p", "hint", "移除文件夹后，其中的笔记和录音仍保留在「未归档」。"),
      );
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) submit();
    };
    controls(
      panel,
      ...(folder ? [remove] : []),
      mk("div", "grow"),
      action("取消", close),
      action(folder ? "保存" : "创建", submit, "primary"),
    );
    input.focus();
    input.select();
  }
  async function move(id, folder) {
    if (folder) {
      shelf.locations[id] = folder;
      shelf.folders.find((x) => x.id === folder).closed = false;
    } else delete shelf.locations[id];
    await syncShelf();
  }
  function manage(entry) {
    const panel = dialog("管理笔记");
    const label = mk("label", "field", "移到文件夹"),
      select = mk("select");
    select.id = "destination";
    select.add(new Option("未归档", ""));
    shelf.folders.forEach((f) => select.add(new Option(f.name, f.id)));
    select.value = shelf.locations[entry.id] || "";
    label.append(select);
    panel.append(mk("b", "", entry.title || "未命名课堂"), label);
    controls(
      panel,
      action(
        "移到废纸篓",
        async () => {
          if (
            pumping ||
            Manuscript.busy() ||
            plotBusy ||
            mode ||
            editor ||
            doc.notes.some((n) => n.messages.some((m) => !m.answer))
          )
            return toast("请先完成当前编辑或录音。");
          if (await mac("delete", { id: entry.id })) {
            clearTimeout(saveTimer);
            entries = entries.filter((x) => x.id !== entry.id);
            delete shelf.locations[entry.id];
            if (entry.id === doc.id) display(example());
            else save();
            await syncShelf();
            close();
          }
        },
        "danger",
      ),
      mk("div", "grow"),
      action("取消", close),
      action(
        "移动",
        async () => {
          await move(entry.id, select.value);
          close();
        },
        "primary",
      ),
    );
  }
  async function openNote(id) {
    if (narrow.matches) showSide(false);
    if (id === doc.id) return;
    if (!(await readyToLeave())) return;
    const note = id === "sample" ? example() : await mac("load", { id });
    display(note);
  }
  function renderTree() {
    if (!shelf || !doc) return;
    const tree = $("tree"),
      top = tree.scrollTop;
    const query = $("findNote").value.trim().toLowerCase();
    tree.replaceChildren();
    function group(folder) {
      const id = folder?.id || "",
        name = folder?.name || "未归档";
      const group = mk("section", "folder");
      const groupItems = entries.filter(
        (x) =>
          (shelf.locations[x.id] || "") === id &&
          (!query ||
            (x.title || "").toLowerCase().includes(query) ||
            name.toLowerCase().includes(query)),
      );
      if (query && !groupItems.length) return;
      const head = mk("div", "tree-row folder-head");
      const folded = query
        ? searchClosed.has(id)
        : folder
          ? folder.closed
          : shelf.closed;
      const open = action(
        "",
        () => {
          if (query) {
            if (folded) searchClosed.delete(id);
            else searchClosed.add(id);
            return renderTree();
          }
          if (folder) folder.closed = !folded;
          else shelf.closed = !folded;
          syncShelf();
        },
        "tree-item",
      );
      open.append(
        icon(folded ? "right" : "down"),
        icon(folder ? "folder" : "tray"),
        mk("span", "tree-name", name),
        mk("span", "count", String(groupItems.length)),
      );
      open.setAttribute("aria-expanded", String(!folded));
      head.append(open);
      if (folder)
        head.append(more("管理文件夹 " + name, () => folderDialog(folder)));
      group.append(head);
      group.ondragover = (e) => {
        if (e.dataTransfer.types.includes("application/x-notetaker")) {
          e.preventDefault();
          group.classList.add("dropping");
        }
      };
      group.ondragleave = (e) => {
        if (!group.contains(e.relatedTarget))
          group.classList.remove("dropping");
      };
      group.ondrop = (e) => {
        e.preventDefault();
        group.classList.remove("dropping");
        const source = e.dataTransfer.getData("application/x-notetaker");
        if (entries.some((x) => x.id === source)) move(source, id);
      };
      if (!folded) {
        if (!groupItems.length)
          group.append(
            mk(
              "p",
              "empty-folder",
              folder ? "拖入笔记以归档" : "录音或导入后在此查看",
            ),
          );
        for (const entry of groupItems) {
          const row = mk("div", "tree-row file-row");
          const title = entry.title || "未命名课堂";
          const link = action("", () => openNote(entry.id), "tree-item");
          link.title = title;
          link.append(icon("file"), mk("span", "tree-name", title));
          link.dataset.id = entry.id;
          if (doc.id === entry.id) link.setAttribute("aria-current", "page");
          row.draggable = true;
          row.ondragstart = (e) => {
            e.dataTransfer.setData("application/x-notetaker", entry.id);
            e.dataTransfer.effectAllowed = "move";
          };
          row.append(
            link,
            more("移动或移除 " + title, () => manage(entry)),
          );
          group.append(row);
        }
      }
      tree.append(group);
    }
    shelf.folders.forEach(group);
    group(null);
    if (!tree.childElementCount)
      tree.append(mk("p", "empty-folder", "没有匹配的笔记"));
    $("sample").setAttribute("aria-current", isDemo() ? "page" : "false");
    tree.scrollTop = top;
  }
  function more(title, fn) {
    const btn = action("•••", fn, "more");
    btn.title = title;
    btn.setAttribute("aria-label", title);
    return btn;
  }
  function scale(percent) {
    zoom = percent;
    document.documentElement.style.setProperty("--zoom", percent / 100);
    if ($("scaleValue")) $("scaleValue").textContent = percent + "%";
    hideFormat();
    $("sticker").hidden = true;
  }
  function scaleControls() {
    const row = mk("div", "row scale-controls"),
      value = action(zoom + "%", () => mac("zoom", { step: 0 }));
    value.id = "scaleValue";
    value.title = "恢复实际大小　⌘0";
    const minus = action("−", () => mac("zoom", { step: -1 }), "outline"),
      plus = action("+", () => mac("zoom", { step: 1 }), "outline");
    minus.title = "缩小　⌘−";
    plus.title = "放大　⌘+";
    row.append(
      mk("span", "", "界面缩放"),
      mk("div", "grow"),
      minus,
      value,
      plus,
    );
    return row;
  }
  function init(info) {
    entries = info.library.slice();
    shelf = { folders: [], locations: {}, ...info.shelf };
    scale(info.zoom);
    showSide(!narrow.matches && !shelf.hidden);
    Panes.init(shelf.layout, preference);
    narrow.onchange = () => showSide(!narrow.matches && !shelf.hidden);
    $("library").onclick = () => {
      showSide($("sidebar").hidden);
      if (!narrow.matches) {
        shelf.hidden = $("sidebar").hidden;
        syncShelf();
      }
    };
    $("newFolder").onclick = () => folderDialog(null);
    $("shade").onclick = () => showSide(false);
    $("sample").onclick = () => openNote("sample");
    $("findNote").oninput = () => {
      searchClosed.clear();
      renderTree();
    };
    $("cards").onclick = () => showCards();
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("dialog").open) {
        if (!narrow.matches || $("sidebar").hidden) return;
        showSide(false);
      }
    });
    setupFormat();
  }
  function dispose() {
    hideFormat();
    for (const api of editors.values()) api.destroy();
    editors.clear();
  }
  function notes(b) {
    const list = doc.notes.filter((n) => n.block === b.id);
    if (editor?.block === b.id && !list.includes(editor)) list.push(editor);
    return list;
  }
  function hideFormat() {
    $("format").hidden = true;
    selected = null;
  }
  function showFormat(api) {
    if (api.view.isDestroyed || !api.quote()) return hideFormat();
    if (!api.view.hasFocus()) return;
    const { from } = api.view.state.selection;
    const r = api.view.coordsAtPos(from);
    if (
      r.top < $("scroll").getBoundingClientRect().top - 1 ||
      r.top > $("captions").getBoundingClientRect().top
    )
      return hideFormat();
    const dock = $("format");
    selected = api;
    dock.hidden = false;
    for (const btn of dock.querySelectorAll("[data-mark]"))
      btn.setAttribute("aria-pressed", String(api.active(btn.dataset.mark)));
    dock.style.left =
      Math.max(8, Math.min(innerWidth - dock.offsetWidth - 8, r.left - 34)) +
      "px";
    dock.style.top = Math.max(8, r.top - dock.offsetHeight - 7) + "px";
  }
  function setupFormat() {
    const dock = $("format");
    dock.onmousedown = (e) => e.preventDefault();
    const tool = (label, tip, fn, cls) => {
      const button = action(label, fn, cls);
      button.title = tip;
      button.setAttribute("aria-label", tip);
      return button;
    };
    const mark = (name, label, title) => {
      const btn = tool(label, title, () => selected?.format(name), name);
      btn.dataset.mark = name;
      return btn;
    };
    const add = tool(
      "旁注",
      "添加旁注　⌘⇧M",
      () => {
        if (selected) annotate(selected.block, selected.quote());
      },
      "comment",
    );
    add.prepend(icon("pen"));
    dock.append(
      add,
      mk("span", "divider"),
      mark("bold", "B", "加粗　⌘B"),
      mark("italic", "I", "斜体　⌘I"),
      mark("underline", "U", "下划线　⌘U"),
    );
    const palette = mk("div", "palette");
    let kind = "highlight";
    const highlighter = tool(
      "高亮",
      "设置高亮颜色",
      () => {
        kind = "highlight";
        populate();
      },
      "color-mode",
    );
    const ink = tool(
      "字色",
      "设置文字颜色",
      () => {
        kind = "ink";
        populate();
      },
      "color-mode ink-mode",
    );
    function populate() {
      highlighter.setAttribute("aria-pressed", String(kind === "highlight"));
      ink.setAttribute("aria-pressed", String(kind === "ink"));
      palette.replaceChildren();
      for (const [tone, label] of Object.entries({
        amber: "金黄",
        rose: "玫瑰",
        sage: "青绿",
        sky: "湖蓝",
        violet: "紫色",
      })) {
        const swatch = tool(
          "",
          (kind === "ink" ? "文字颜色 · " : "高亮 · ") + label,
          () => selected?.format(kind, tone),
          "swatch " + kind + "-" + tone,
        );
        swatch.dataset.tone = tone;
        palette.append(swatch);
      }
      palette.append(
        tool("×", "移除当前颜色", () => selected?.format(kind), "clear-color"),
      );
    }
    populate();
    dock.append(
      mk("span", "divider"),
      highlighter,
      ink,
      palette,
      mk("span", "divider"),
      tool(
        "清除",
        "清除所选文字的格式",
        () => selected?.format("clear"),
        "clear-format",
      ),
    );
    $("scroll").addEventListener("scroll", hideFormat);
    window.addEventListener("resize", hideFormat);
    document.addEventListener("pointerdown", (e) => {
      if (!dock.contains(e.target)) hideFormat();
    });
    document.addEventListener("focusin", (e) => {
      if (!dock.contains(e.target) && !e.target.closest(".ProseMirror"))
        hideFormat();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") hideFormat();
    });
    $("outline").addEventListener("mouseup", (e) => {
      const row = e.target.closest(".block");
      const api = row && editors.get(row.id.slice(4));
      if (api) requestAnimationFrame(() => showFormat(api));
    });
  }
  function annotate(b, selection) {
    if (!selection) return;
    hideFormat();
    edit(b, {
      id: uid(),
      block: b.id,
      at:
        selection.line && b.lines
          ? Manuscript.timeFor(b, selection.line)
          : b.start,
      draft: "",
      messages: [],
      excerpt: true,
      ...selection,
    });
    refresh(b);
  }
  function refresh(b) {
    editors.get(b.id)?.refresh();
  }
  function mount(host, b) {
    const old = editors.get(b.id);
    if (old) old.destroy();
    const api = NotebookEditor.mount(host, b, {
      math,
      transcript: raw(b),
      notes: () => notes(b),
      widgets: () => Gallery.widgets(b),
      visibleBottom: () => $("captions").getBoundingClientRect().top,
      scrollBy: (pixels) => {
        $("scroll").scrollTop += pixels;
      },
      project: (rows, changed) => Manuscript.project(b, rows, changed),
      fold: (id) => Manuscript.fold(b, id),
      foldIcon: () => icon("down"),
      focus: () => {
        requestAnimationFrame(() => {
          if (api.view.hasFocus()) showFormat(api);
        });
      },
      change: (changed) => {
        if (changed) visualChanged(b);
        save();
      },
      select: showFormat,
      annotate: (value) => annotate(b, value),
      editMath: (text, accept) => equationDialog(text, accept),
    });
    editors.set(b.id, api);
    host.onclick = (e) => {
      if (!window.getSelection().isCollapsed) return;
      const suggestion = e.target.closest("[data-review]");
      if (suggestion) return Manuscript.review(b, suggestion.dataset.review);
      const term = e.target.closest("[data-term]"),
        ref = e.target.closest("[data-annotation]");
      if (ref) {
        const n = notes(b).find((n) => n.id === ref.dataset.annotation);
        if (n) {
          edit(b, n);
          return;
        }
      }
      if (term) sticker(term, b.terms[+term.dataset.term], b);
    };
    return api;
  }
  return {
    init,
    scale,
    scaleControls,
    preference,
    current,
    dispose,
    release(b) {
      const api = editors.get(b);
      if (api) api.destroy();
      editors.delete(b);
    },
    mount,
    refresh,
    annotate,
    editing: (b) => editors.get(b.id),
  };
})();
