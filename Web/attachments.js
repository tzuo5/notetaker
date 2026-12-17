"use strict";
const Pictures = (() => {
  const work = [];
  let working = false,
    imports = 0,
    clearTimer,
    lastPointer;
  function received(data) {
    if (data.error) {
      toast(data.error);
      return;
    }
    if (data.pdf) {
      if (isDemo()) {
        upcomingSlides = data.pdf;
        toast("将附加到下一堂课 · " + data.pdf.name);
      } else {
        doc.slides = data.pdf;
        save();
        refresh();
        toast("课件将用于后续要点和追问。");
      }
      return;
    }
    const { asset, name, width, height, ocr } = data;
    if (!asset) return;
    const item = {
      asset,
      name,
      width,
      height,
      title: name.replace(/\.[a-z0-9]+$/i, "") || "课堂插图",
    };
    // No cursor bias. OCR finds the best starting point before a network
    // call can finish. Nothing waits in an inbox, even on the first slide.
    PictureData.place(doc, item, ocr);
    (doc.images ||= []).push(item);
    if (account.provider === "local") {
      item.local = true;
      Gallery.refresh(item);
      notify(item);
    } else enqueue(item, ocr);
  }
  function notify(item) {
    const b = doc.blocks.find((t) => t.id === item.block);
    if ($("dialog").open) return;
    toast("已插入 · " + (b?.title || "课堂大纲"));
    const btn = action(
      "查看",
      () => {
        $("toast").hidden = true;
        Gallery.locate(item);
      },
      "small",
    );
    if (!$("dialog").open) $("toast").append(btn);
    if (
      !mode &&
      !document.activeElement.closest(
        ".ProseMirror, #draft, .chapter-title, dialog",
      )
    )
      Gallery.locate(item);
  }
  function enqueue(item, query) {
    if (Gallery.pending.has(item)) return;
    Gallery.pending.add(item);
    item.analyzing = true;
    delete item.error;
    work.push({ item, lesson: doc, query });
    Gallery.refresh(item);
    run();
  }
  async function run() {
    if (working) return;
    working = true;
    try {
      while (work.length) {
        const { item, lesson, query } = work.shift();
        try {
          if (lesson !== doc || !doc.images.includes(item)) continue;
          if (account.provider === "local") {
            item.local = true;
            continue;
          }
          const result = Core.readJSON(
            await mac("analyzePicture", {
              id: lesson.id,
              asset: item.asset,
              language: lesson.language,
              payload: JSON.stringify(
                PictureData.candidates(lesson, query, item),
              ),
            }),
          );
          if (lesson !== doc || !doc.images.includes(item)) continue;
          const update = PictureData.read(result);
          const match = [
            query,
            update.title,
            update.description,
            JSON.stringify(update.drawing),
          ].join(" ");
          PictureData.place(lesson, item, match, {
            ...result,
            title: update.title,
          });
          Object.assign(item, update);
          delete item.local;
        } catch (e) {
          item.error =
            "识图未完成，原图已保留。" + String(e.message || e).slice(0, 160);
        } finally {
          Gallery.pending.delete(item);
          delete item.analyzing;
          if (lesson === doc && doc.images.includes(item)) {
            Gallery.refresh(item);
            notify(item);
          }
        }
      }
    } finally {
      working = false;
    }
  }
  function retry(p) {
    if (account.provider !== "local")
      enqueue(p, [p.title, p.description].join(" "));
  }
  async function load(fn) {
    const lesson = doc;
    imports++;
    $("slides").setAttribute("aria-busy", "true");
    try {
      await fn((item) => {
        if (lesson === doc) received(item);
      });
    } catch (e) {
      toast(e);
    } finally {
      if (!--imports) $("slides").removeAttribute("aria-busy");
    }
  }
  function choose() {
    return load(async (insert) => {
      for (const item of await mac("attach", { id: doc.id })) insert(item);
    });
  }
  function takeDrop(key, id) {
    if (!doc || id !== doc.id || $("dialog").open) return;
    return load(async (insert) => {
      for (const item of await mac("takeDrop", { id, key })) insert(item);
    });
  }
  function highlight(state) {
    if (state && !$("dialog").open) document.body.dataset.dragging = state;
    else clear();
  }
  function syncTarget() {
    if (!doc) return;
    const { left, top, width, height } = $("slides").getBoundingClientRect();
    mac("imageTarget", {
      id: doc.id,
      rect: $("dialog").open ? [] : [left, top, width, height],
    });
  }
  function files(e) {
    return e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  }
  function near(e) {
    const box = $("slides").getBoundingClientRect();
    return (
      Math.hypot(
        Math.max(0, box.left - e.clientX, e.clientX - box.right),
        Math.max(0, box.top - e.clientY, e.clientY - box.bottom),
      ) <= 74
    );
  }
  function clear() {
    clearTimeout(clearTimer);
    delete document.body.dataset.dragging;
    lastPointer = null;
  }
  function over(e) {
    if (!files(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if ($("dialog").open) {
      e.dataTransfer.dropEffect = "none";
      return;
    }
    const target = near(e);
    e.dataTransfer.dropEffect = target ? "copy" : "none";
    lastPointer = target;
    document.body.dataset.dragging = target ? "over" : "file";
    clearTimeout(clearTimer);
    clearTimer = setTimeout(clear, 1200);
  }
  function drop(e) {
    if (!files(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const accept =
      !$("dialog").open &&
      (near(e) || (!e.clientX && !e.clientY && lastPointer === true));
    clear();
    if (!accept) return;
    const dropped = [...e.dataTransfer.files];
    return load(async (insert) => {
      for (const file of dropped) {
        if (file.size > 24 * 1024 * 1024) {
          toast("单张图片最多 24 MB。");
          continue;
        }
        if (file.type && !file.type.startsWith("image/")) {
          toast("请拖入图片，PDF 请点击「添加文件」选择。");
          continue;
        }
        const encoded = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () =>
            reject(Error("无法读取图片，请点击「添加文件」重试。"));
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.readAsDataURL(file);
        });
        try {
          insert(
            await mac("dropImage", {
              id: doc.id,
              name: file.name,
              data: encoded,
            }),
          );
        } catch (e) {
          toast(e);
        }
      }
    });
  }
  function init() {
    $("slides").onclick = choose;
    const layout = new ResizeObserver(syncTarget);
    for (const id of ["slides", "title", "page", "continueLesson"])
      layout.observe($(id));
    new MutationObserver(syncTarget).observe($("dialog"), {
      attributeFilter: ["open"],
    });
    window.addEventListener("dragenter", over, true);
    window.addEventListener("dragover", over, true);
    window.addEventListener("drop", drop, true);
    window.addEventListener("dragend", clear, true);
    window.addEventListener(
      "dragleave",
      (e) => {
        if (!e.relatedTarget && document.body.dataset.dragging) {
          clearTimeout(clearTimer);
          clearTimer = setTimeout(clear, 90);
        }
      },
      true,
    );
  }
  return {
    init,
    choose,
    retry,
    syncTarget,
    highlight,
    takeDrop,
    busy: () => working || imports > 0,
  };
})();
