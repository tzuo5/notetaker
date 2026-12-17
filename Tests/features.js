// Offline WebKit integration exercising actual native storage, without reaching a provider.
async function checkFeatures(phase, id) {
  const check = (ok, reason) => {
    if (!ok) throw Error(phase + " · " + reason);
  };
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (condition) => {
    for (let i = 0; i < 140; i++) {
      if (condition()) return;
      await pause(50);
    }
    throw Error("Timeout in " + phase + " · " + condition.toString());
  };
  const rect = (id) => $(id).getBoundingClientRect();
  const key = (id, key) =>
    $(id).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  const reset = (id) =>
    $(id).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  const resize = () => [
    rect("sidebar").width,
    rect("captions").height,
    rect("page").width - rect("captions").width,
  ];
  const switchMode = (s) => {
    $("captionMode").value = s;
    $("captionMode").onchange();
  };
  const same = (m, n) => Math.abs(m - n) <= 2;
  if (phase === "layout") {
    // Both native and web providers remain local for this fixture.
    account = { ...account, provider: "local", model: "local" };
    await mac("settings", { account, key: "", remove: false });
    const lecture = example();
    for (const c of lecture.captions) delete c.translation;
    lecture.id = id;
    lecture.audioLabel = "Video";
    lecture.audioSource = "application";
    display(lecture);
    if ($("sidebar").hidden) $("library").click();
    for (const handle of ["sideSplit", "noteSplit", "captionSplit"])
      reset(handle);
    renderTheme("light");
    await pause(50);
    const before = resize();
    key("sideSplit", "ArrowRight");
    const noteBefore = resize()[2];
    key("noteSplit", "ArrowLeft");
    key("captionSplit", "ArrowUp");
    const after = resize();
    check(
      after.every((x, i) => same((i === 2 ? noteBefore : before[i]) + 10, x)),
      "separator directions " + before + " -> " + after,
    );
    check(
      same(rect("captions").right, rect("noteSplit").left + 5),
      "transcript spills into margin",
    );
    check(same(rect("scroll").bottom, rect("page").bottom), "short margin");
    $("fold").click();
    check($("lines").hidden && rect("captions").height < 60, "folded captions");
    $("fold").click();
    check(same(rect("captions").height, after[1]), "lost size on disclosure");
    const stored = (await mac("boot")).shelf.layout;
    check(
      same(stored.note, after[2]) &&
        same(stored.side, after[0]) &&
        same(stored.caption, after[1]),
      "persisted sizes",
    );
    display(lecture);
    check(
      resize().every((x, i) => same(x, after[i])),
      "shared preference lost",
    );
    for (const handle of ["sideSplit", "noteSplit", "captionSplit"])
      reset(handle);
    check(
      resize().every((x, i) => same(x, before[i])),
      "double-click reset",
    );
    const note = $("side-b").querySelector(".note");
    const line = $("row-b").querySelector('[data-line="b1"]');
    check(
      Math.abs(
        note.getBoundingClientRect().top - line.getBoundingClientRect().top,
      ) < 18,
      "annotations not aligned",
    );
    check($("captionMode").value === "both", "default language");
    check(
      !$("lines").querySelector(".translation"),
      "old captions were translated",
    );
    check($("slides").textContent.trim() === "添加文件", "attachment label");
    await persist();
  }
  if (phase === "thread") {
    const n = doc.notes[0];
    n.messages = [
      {
        question: "速度改变方向后，面积该怎么算？",
        answer: "位移取带符号的面积。时间轴下方的部分计负值。",
        source: "课堂内容",
      },
      {
        question: "路程也会减小吗？",
        answer: "路程要把各段面积的绝对值相加。只要还在运动，路程就会增加。",
        source: "AI 补充",
      },
      {
        question: "往返同一条路呢？",
        answer:
          "从车站向前走 8 米，再沿原路退回 8 米。两段位移相加为零，路程是 16 米。",
        source: "AI 补充",
      },
    ];
    for (const [i, c] of example().captions.entries())
      LiveCaptions.restore($("line-" + i).querySelector(".words"), c);
    edit(doc.blocks[1], n);
    $("draft").value = "能举个反向运动的例子吗？";
    $("draft").oninput();
    check(
      same(rect("editor").bottom, rect("page").bottom) &&
        same(rect("editor").left, rect("captions").right),
      "thread does not use the full margin",
    );
    check(
      same(rect("editor").top, rect("workpane").top),
      "thread not aligned at top",
    );
    const bottom = rect("draft").bottom;
    $("scroll").scrollTop = $("scroll").scrollHeight;
    $("thread").scrollTop = 0;
    key("captionSplit", "ArrowUp");
    check(
      same(rect("draft").bottom, bottom) && bottom > rect("captions").top,
      "draft moved",
    );
    check(
      $("thread").scrollHeight > $("thread").clientHeight,
      "thread cannot scroll",
    );
    renderTheme("dark");
    $("scroll").scrollTop += rect("row-b").top - rect("scroll").top - 10;
    $("lines").scrollTop +=
      $("line-2").getBoundingClientRect().top - rect("lines").top;
  }
  if (phase === "drop") {
    endEdit();
    reset("captionSplit");
    const canvas = document.createElement("canvas");
    canvas.width = 760;
    canvas.height = 310;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fcfaf4";
    context.fillRect(0, 0, 760, 310);
    context.fillStyle = "#312c26";
    context.font = "bold 32px Georgia";
    context.fillText("Velocity and displacement", 54, 54);
    context.beginPath();
    context.moveTo(70, 96);
    context.lineTo(70, 255);
    context.lineTo(663, 255);
    context.strokeStyle = "#645c50";
    context.lineWidth = 3;
    context.stroke();
    context.fillStyle = "#f5ddcf";
    context.beginPath();
    context.moveTo(70, 221);
    context.lineTo(570, 96);
    context.lineTo(570, 255);
    context.lineTo(70, 255);
    context.fill();
    context.beginPath();
    context.moveTo(70, 221);
    context.lineTo(570, 96);
    context.strokeStyle = "#b55334";
    context.lineWidth = 4;
    context.stroke();
    context.font = "24px Georgia";
    context.fillStyle = "#252421";
    context.fillText("v", 46, 111);
    context.fillText("t", 657, 282);
    context.fillText("Δx", 343, 224);
    const png = await new Promise((r) => canvas.toBlob(r, "image/png"));
    const transfer = new DataTransfer();
    transfer.items.add(new File([png], "Velocity.png", { type: "image/png" }));
    mode = "record";
    refresh();
    window.dragFixture = (type) => {
      const r = rect("slides");
      const event = new DragEvent(type, {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
        clientX: r.left - 28,
        clientY: r.top + 5,
      });
      $("slides").dispatchEvent(event);
      return event.defaultPrevented;
    };
    check(
      dragFixture("dragover") && document.body.dataset.dragging === "over",
      "missing magnetic drop",
    );
  }
  if (phase === "clear") {
    check(dragFixture("drop"), "drop not handled");
    await until(() => doc.images?.length === 1 && !Pictures.busy());
    check(!document.body.dataset.dragging, "drop state did not clear");
    const p = doc.images[0];
    check(p.local && !p.drawing, "local image analysis must stay on device");
    check(!p.error, "image rejected");
    check($("scroll").querySelector(".gallery"), "missing image widget");
    await until(
      () => $("scroll").querySelector(".gallery img")?.naturalWidth === 760,
    );
    mode = "";
    refresh();
    // English text in a Chinese lecture. This simulated vision response
    // contains no candidate IDs or plot flags.
    Object.assign(
      p,
      PictureData.read({
        title: "速度–时间图与位移",
        description: "阴影面积是位移 $\\Delta x$。",
        redraw: false,
      }),
    );
    PictureData.place(doc, p, p.title, { title: p.title });
    Gallery.refresh(p);
    Gallery.locate(p);
    const clear = () => $("row-b")?.querySelector(".gallery");
    check(
      p.block === "b" &&
        clear()?.querySelector(".gallery-count")?.textContent === "1 / 2",
      "matching graph not grouped",
    );
    check(!clear().querySelector(".image-modes"), "clear slide was redrawn");
    clear().querySelector(".next").click();
    check(
      clear().dataset.asset === "plot" && clear().querySelector("svg"),
      "related plot missing",
    );
    clear().querySelector(".previous").click();
    clear().querySelector(".enlarge").click();
    check(
      $("panel").querySelector(".gallery-description .katex"),
      "missing formatted math",
    );
    close();
    $("toast").hidden = true;
    await until(() => clear().querySelector("img")?.naturalWidth === 760);
    Gallery.locate(p);
    check(
      clear().getBoundingClientRect().bottom <= rect("captions").top + 2,
      "image controls hidden under captions",
    );
  }
  if (phase === "gallery") {
    const p = doc.images[0];
    const svg = Illustration.draw(
      {
        kind: "map",
        nodes: [
          { x: 20, y: 50, label: "Input" },
          { x: 80, y: 50, label: "Output" },
        ],
        edges: [{ from: 0, to: 1, style: "arrow" }],
      },
      "Overview",
    );
    check(
      svg?.querySelectorAll("text").length === 2 &&
        !svg.outerHTML.includes("NaN"),
      "map rendering",
    );
    const spec = {
      kind: "architecture",
      cpu: "CPU",
      inside: ["registers", "PC", "ALU"],
      registerLink: "both",
      memory: "RAM",
      cache: "cache",
      bus: "bus",
      layers: ["Application", "OS", "Hardware"],
      devices: [
        { type: "screen", label: "screen" },
        { type: "unknown", label: "" },
      ],
    };
    const hw = Illustration.draw(spec, "Architecture");
    check(
      hw.querySelectorAll("text").length >= 10 && !hw.outerHTML.includes("NaN"),
      "architecture",
    );
    // Move via the actual controls, then simulate a late result and regroup.
    const current = document.querySelector(".gallery");
    current.querySelector(".move-picture").click();
    $("moveBlock").value = "d";
    $("moveBlock").onchange();
    $("moveLine").value = "d1";
    $("confirmMove").click();
    PictureData.place(doc, p, "acceleration", { block: "a", line: "a1" });
    check(
      p.block === "d" && p.line === "d1" && p.manual,
      "late AI overwrote student move",
    );
    p.joinDiagram = true;
    p.drawing = {
      kind: "forces",
      forces: [
        { angle: 90, name: "N" },
        { angle: -90, name: "mg" },
      ],
    };
    p.title = "受力分析";
    Gallery.refresh(p);
    Gallery.locate(p);
    const get = () => $("row-d").querySelector(".gallery");
    check(
      get().querySelector(".gallery-count")?.textContent === "1 / 2",
      "pair with generated diagram",
    );
    check(
      !$("extras-d").querySelector(".schematic"),
      "duplicate generated diagram",
    );
    get().querySelector(".next").click();
    check(get().dataset.asset === "generated", "next figure");
    get().querySelector(".previous").click();
    check(get().dataset.asset === p.asset, "previous figure");
    get().querySelector("[data-tool=original]").click();
    check(get().querySelector("img"), "missing original");
    get().querySelector("[data-tool=drawing]").click();
    check(get().querySelector(".gallery-view svg"), "no diagram");
    get().querySelector(".enlarge").click();
    check($("panel").querySelector(".gallery-large"), "missing detail");
    close();
    $("row-d").querySelector(".fold-title").click();
    check(!get().offsetHeight, "folding left the figure visible");
    $("row-d").querySelector(".fold-title").click();
    await persist();
    display(await mac("load", { id }));
    check(
      $("row-d").querySelector(".gallery .gallery-count"),
      "gallery failed to reopen",
    );
    Gallery.locate(doc.images[0]);
    check(
      !$("lines").querySelector(".translation"),
      "backfilled untranslated history",
    );
  }
  if (phase === "languages") {
    renderTheme("light");
    // Local-only fixture; this must not reach any network service. A saved
    // translation remains visible even if the next class has another target.
    const c = doc.captions.at(-1);
    c.translation = { text: "列车在水平轨道上行驶。", language: "zh-Hans" };
    display(doc);
    const words = $("lines").lastElementChild.querySelector(".words");
    const visible = (css) => !!words.querySelector(css)?.offsetHeight;
    switchMode("target");
    check(visible(".translation") && !visible(".original"), "translated only");
    switchMode("source");
    check(!visible(".translation") && visible(".original"), "original only");
    switchMode("both");
    check(visible(".translation") && visible(".original"), "bilingual");
    check(
      words.firstChild.getBoundingClientRect().top <
        words.lastChild.getBoundingClientRect().top,
      "wrong line order",
    );
    check($("lines").querySelectorAll(".translation").length === 1, "backfill");
    mode = "record";
    settings();
    check(
      !$("targetLanguage").disabled && $("service").disabled,
      "language changes while recording",
    );
    $("targetLanguage").value = "ja";
    $("targetLanguage").dispatchEvent(new Event("change"));
    await pause(120);
  }
  if (phase === "end") {
    await $("apply").onclick();
    mode = "";
    check(
      (await mac("boot")).shelf.captions.target === "ja",
      "language preference",
    );
    check(
      doc.captions.filter((c) => c.translation).length === 1,
      "unexpected backfill",
    );
    check(
      exportMarkdown().includes("列车在水平轨道上行驶。"),
      "translation export",
    );
    await persist();
  }
  return "ok";
}
