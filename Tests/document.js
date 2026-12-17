// Run only inside the integration build and its isolated library.
async function verifyDocument(id) {
  // This fixture replaces the outline provider. Keep it fully offline.
  $("captionMode").value = "source";
  $("captionMode").onchange();
  const check = (ok, msg) => {
    if (!ok) throw new Error(msg);
  };
  const key = (v, k) =>
    v.someProp("handleKeyDown", (f) =>
      f(v, new KeyboardEvent("keydown", { key: k, code: k, keyCode: 13 })),
    );
  const tick = () => new Promise((resolve) => setTimeout(resolve, 36));
  // Test a nested path after WebKit redraws the editor and after reopening
  // a saved note. A synchronous check alone missed the disappearing fold.
  {
    const copy = example();
    copy.id = id;
    const first = copy.blocks[0];
    first.lines = [
      first.lines[0],
      ...["### 速度", "正文", "#### 例题", "推导", "### 位移", "结论"].map(
        (md, i) => ({ id: "part" + i, md, source: 0 }),
      ),
    ];
    copy.captions[0].line = "part3";
    Paper.sync(first);
    display(copy);
    const node = (i) => $("row-a").querySelector('[data-line="part' + i + '"]');
    const toggle = (i) => node(i).querySelector(".fold-inline").click();
    const shown = (i) => !!node(i).getClientRects().length;
    const tocJump = (name) => {
      $("contents").click();
      const entry = [...$("toc").querySelectorAll("button")].find(
        (item) => item.textContent === name,
      );
      check(entry, "Missing numbered TOC entry " + name);
      entry.click();
    };
    toggle(2);
    toggle(0);
    toggle(4);
    await new Promise((resolve) => setTimeout(resolve, 350));
    check(
      shown(0) &&
        !shown(1) &&
        !shown(2) &&
        shown(4) &&
        !shown(5) &&
        !$("extras-a").offsetHeight,
      "A collapsed section reopened during redraw",
    );
    tocJump("1.1.1 速度");
    check(
      shown(1) && shown(2) && !shown(3) && !shown(5),
      "Navigation expanded an unrelated child or sibling",
    );
    first.lines[5].md = "### 位移与时间";
    first.lines[6].md = "更新后的结论";
    Paper.sync(first);
    Manuscript.updateVisible();
    await tick();
    check(
      !shown(5) && node(4).dataset.sectionNumber === "1.1.2",
      "Live revision lost the fold or number",
    );
    $("row-a").querySelector(".fold-title").click();
    $("chapter-c0").querySelector(".fold-title").click();
    await persist();
    display(await mac("load", { id }));
    check(!shown(0), "Chapter state lost on reopen");
    $("line-0").querySelector(".words").click();
    await tick();
    check(
      shown(3) && !shown(5) && node(3).classList.contains("source-line"),
      "Caption did not open just its ancestors",
    );
    check(
      node(2).dataset.sectionNumber === "1.1.1.1" &&
        exportMarkdown().includes("##### 1.1.1.1 例题") &&
        exportMarkdown().includes("更新后的结论") &&
        doc.blocks[0].lines[3].md === "#### 例题",
      "Numbers diverged, changed the source, or removed collapsed content from export",
    );
    tocJump("1.1.2 位移与时间");
    check(
      shown(5) && $("extras-a").offsetHeight,
      "Navigation could not expand renamed heading",
    );
  }
  const lesson = example();
  lesson.id = id;
  lesson.audioSource = "application";
  lesson.audioLabel = "Player";
  lesson.duration = 31;
  display(lesson);
  renderTheme("light");
  check(
    $("progress").textContent.includes("1 个主题") &&
      !document.querySelector(".paper .num"),
    "Not a continuous document",
  );
  check(!$("continueLesson").hidden, "Expected resume");
  $("contents").click();
  check(
    $("toc").matches(":popover-open") &&
      $("toc").querySelectorAll("button").length === 5,
    "Chapter TOC",
  );
  $("toc").querySelectorAll("button")[2].click();
  check(!$("toc").matches(":popover-open"), "Navigation failed");
  const b = doc.blocks[0],
    label = b.lines[1].id;
  $("chapter-c0").querySelector("button").click();
  check($("row-a").hidden, "Fold chapter");
  $("line-0").querySelector(".words").click();
  check(
    !$("row-a").hidden && $("row-a").querySelector(".source-line"),
    "Reveal chapter",
  );
  $("row-a").querySelector(".fold-title").click();
  check($("row-a").querySelector(".rolled-line"), "Fold topic");
  $("row-a").querySelector(".fold-title").click();
  const api = Workspace.editing(b),
    v = api.view;
  const first = v.state.doc.child(0).nodeSize + 1;
  const sel = (from, to = from) =>
    v.dispatch(
      v.state.tr.setSelection(
        v.state.selection.constructor.create(v.state.doc, from, to),
      ),
    );
  v.focus();
  sel(first, first + 5);
  api.format("highlight", "sage");
  check(
    b.lines[1].user && !b.lines[0].user && !b.lines[2].user,
    "A highlight must only mark the selected paragraph",
  );
  api.format("bold");
  const q = api.quote();
  check(q && q.line === label, "Missing stable line reference");
  Workspace.annotate(b, q);
  $("draft").value = "私下的想法";
  $("draft").oninput();
  endEdit();
  check($("row-a").querySelector(".annotated"), "Anchor before update");
  const initial = b.lines[1].md;
  const add = (md, verdict, topic = b.id, id = label) => {
    doc.captions.push({
      start: doc.duration,
      end: doc.duration + 3,
      text: "Now let us examine the evidence.",
    });
    doc.duration += 3;
    Paper.apply(
      doc,
      { updates: [{ topic, write: [{ id, md, verdict }] }] },
      doc.captions.length,
    );
    Manuscript.updateVisible();
  };
  add(initial + " 取向右为正。", "compatible");
  check(
    $("row-a").querySelector(".highlight-sage") &&
      $("row-a").querySelector(".annotated"),
    "Annotation or highlight lost",
  );
  check(
    Workspace.editing(b) === api && v.state.doc.textContent.includes("向右"),
    "Selection or view lost",
  );
  sel(first);
  v.dispatch(v.state.tr.insertText("暂定", first));
  check(b.lines[1].user && doc.book.edits.length, "Missing user memory");
  check(
    !JSON.stringify(Paper.context(doc, doc.captions.length)).includes(
      "私下的想法",
    ),
    "Right margin leaked",
  );
  add(initial + " 取向左为正。", "conflict");
  const original = b.lines[1].md;
  check(
    original.includes("暂定") && $("row-a").querySelector(".needs-review"),
    "User line was overwritten",
  );
  const openReview = () => {
    sel(first);
    document.getSelection().removeAllRanges();
    $("row-a").querySelector(".needs-review").click();
    check(
      $("dialog").open && $("panel").querySelector(".evidence"),
      "Review not open",
    );
  };
  openReview();
  $("panel").querySelector(".outline").click();
  check(
    !b.lines[1].suggestion && b.lines[1].md === original,
    "Retain own words",
  );
  add(initial + " 取列车方向为正。", "conflict");
  openReview();
  $("panel").querySelector(".primary").click();
  check(b.lines[1].md.includes("列车方向"), "Replacement not applied");
  $("revisions").click();
  $("panel").querySelector(".revision button").click();
  check(b.lines[1].md === original, "Version restore");
  const paste =
    "### 类别\n\n- **标题**\n\n> 推导\n\n1. 首先\n\n```js\nconst n = 2\n```";
  sel(v.state.doc.content.size - 1);
  const pasted = v.someProp("handlePaste", (fn) =>
    fn(v, { clipboardData: { getData: () => paste } }),
  );
  check(
    pasted &&
      $("row-a").querySelector("pre code") &&
      $("row-a").querySelector(".md-ordered"),
    "Paste markdown",
  );
  const toggle = $("row-a").querySelector(".fold-inline");
  check(toggle, "Inline subheading controls");
  toggle.click();
  check($("row-a").querySelector(".rolled-line"), "Fold nested heading");
  toggle.click();
  const last = v.state.doc.content.size - 1;
  sel(last);
  v.someProp("handleKeyDown", (fn) =>
    fn(
      v,
      new KeyboardEvent("keydown", {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        metaKey: true,
      }),
    ),
  );
  const insert = (text) => {
    const { from, to } = v.state.selection;
    if (!v.someProp("handleTextInput", (fn) => fn(v, from, to, text)))
      v.dispatch(v.state.tr.insertText(text, from, to));
  };
  insert("##");
  insert(" ");
  insert("新标题");
  check(
    v.state.doc.lastChild.type.name === "heading" &&
      v.state.doc.lastChild.attrs.level === 2,
    "Heading shortcut",
  );
  key(v, "Enter");
  insert("-");
  insert(" ");
  insert("项目");
  check(v.state.doc.lastChild.attrs.style === "bullet", "Bullet shortcut");
  await tick();
  check(
    $("row-b").querySelector("h2").dataset.sectionNumber === "1.3",
    "Manual heading insertion did not renumber following sections",
  );
  $("row-a").querySelector(".fold-title").click();
  await tick();
  check(
    $("row-a").querySelector(".md-bullet:last-child").offsetHeight,
    "Fold crossed a peer heading in the same editor",
  );
  $("row-a").querySelector(".fold-title").click();
  check(
    new Set(b.lines.map((l) => l.id)).size === b.lines.length,
    "Duplicate line IDs",
  );
  check(
    $("row-a").querySelector(".highlight-sage") &&
      $("row-a").querySelector(".annotated"),
    "Lost editing decorations",
  );
  const md = exportMarkdown();
  check(
    md.includes("## 1 速度、位移与力") &&
      md.includes("### 1.2 新标题") &&
      md.includes("- 项目") &&
      md.includes("#### 1.1.1 类别") &&
      md.includes("```js") &&
      md.includes("> 推导") &&
      md.includes('data-color="sage"'),
    "Markdown export",
  );
  await persist();
  display(await mac("load", { id }));
  check(
    $("row-a").querySelector(".annotated") &&
      $("row-a").querySelector("pre code") &&
      $("row-a").innerText.includes("项目"),
    "Persistence",
  );
  const docId = doc.id,
    former = infer;
  let seen = [];
  try {
    infer = async (kind, data) => {
      check(kind === "compose", "wrong processing path");
      seen.push(data);
      return {
        forecast: ["hidden forecast"],
        updates: [{ topic: "a", write: [{ md: "实验记录 " + seen.length }] }],
      };
    };
    for (const source of ["microphone", "application"]) {
      mode = "record";
      doc.audioSource = source;
      fromMac("caption", {
        id: docId,
        text: "new material",
        start: doc.duration + 3,
        end: doc.duration + 5,
        final: true,
      });
      if (source === "application") {
        $("early").click();
        check(
          editor.waiting === doc.captions.length - 1,
          "Late draft missed the pending caption",
        );
        $("draft").value = "等着对齐的私密想法";
        $("draft").oninput();
        endEdit();
      }
      fromMac("done", { id: docId, error: "", duration: doc.duration + 1 });
      await tick();
      check(
        !pumping && !pausedAI && doc.book.cursor === doc.captions.length,
        "Source failed " + source,
      );
      if (source === "application") {
        check(
          doc.notes.at(-1).line === doc.captions.at(-1).line &&
            !JSON.stringify(seen).includes("等着对齐的私密想法"),
          "Private note missing or sent",
        );
      }
    }
    check(
      seen.length === 2 &&
        seen[1].forecast[0] === "hidden forecast" &&
        !$("outline").textContent.includes("hidden forecast"),
      "Forecast handling",
    );
    check(
      !JSON.stringify(seen).includes("私下的想法"),
      "Personal message in request",
    );
    const accountBefore = account;
    try {
      const supply = async () => {
        mode = "record";
        fromMac("caption", {
          id: docId,
          text: "Further evidence",
          start: doc.duration + 1,
          end: doc.duration + 4,
          final: true,
        });
        fromMac("done", { id: docId, error: "", duration: doc.duration });
        await tick();
      };
      let calls = 0;
      const start = doc.book.cursor;
      account = { ...accountBefore, provider: "sub" };
      infer = async (_, data) => {
        calls++;
        check(data.transcript[0][0] === start, "Timeout moved cursor");
        if (calls === 1) throw Error("订阅请求超时。");
        return { updates: [] };
      };
      await supply();
      check(
        calls === 2 && doc.book.cursor === start + 1,
        "Retry lost a caption",
      );
      calls = 0;
      infer = async () => {
        calls++;
        throw Error("订阅请求超时。");
      };
      await supply();
      check(
        calls === 2 && pausedAI && doc.book.cursor === start + 1,
        "Retry limit",
      );
      account = { ...accountBefore, provider: "custom" };
      $("retry").click();
      await tick();
      check(calls === 3 && pausedAI, "Repeated paid provider request");
      account = { ...accountBefore, provider: "sub" };
      infer = async () => {
        calls++;
        pausedAI = true;
        throw Error("订阅请求超时。");
      };
      $("retry").click();
      await tick();
      check(calls === 4 && pausedAI, "Ignored manual pause");
      $("toast").hidden = true;
    } finally {
      account = accountBefore;
    }
  } finally {
    infer = former;
  }
  // A two-hour lecture can revisit an early idea without adding a new chapter,
  // disturbing the user's reading position or breaking source links on disk.
  const extended = {
    ...sample(),
    id,
    book: Paper.create(),
    blocks: [],
    notes: [],
    duration: 7200,
    captions: Array.from({ length: 1800 }, (_, i) => ({
      text: "A lecture observation " + i,
      start: i * 4,
      end: i * 4 + 4,
    })),
  };
  for (let i = 0; i < 30; i++) {
    const at = 60 * i;
    Paper.apply(
      extended,
      {
        updates: [
          {
            chapter: "主题 " + Math.floor(i / 10),
            topic: "应用示例 " + i,
            at,
            write: Array.from({ length: 6 }, (_, j) => ({
              at: at + j * 10,
              md: "- 记录条件 " + (i * 6 + j) + "，再用公式 $F=ma$ 验证。",
            })),
          },
        ],
      },
      at + 60,
    );
  }
  extended.book.reviewed = extended.book.cursor;
  extended.book.reviewTime = extended.duration;
  const openTime = performance.now();
  extended.blocks[0].terms.push({
    word: "记录条件",
    definition: "标出给定条件。",
  });
  display(extended);
  check(
    $("row-" + extended.blocks[0].id).querySelectorAll(".term.repeated")
      .length === 5,
    "Highlight only the first term in a section, keep the others clickable",
  );
  extended.blocks[0].terms = [];
  check(
    $("lines").childElementCount === 1800 && doc.book.chapters.length === 3,
    "Long document truncated",
  );
  const renderMs = Math.round(performance.now() - openTime);
  const originalLine = doc.blocks[0].lines[1];
  const originalID = originalLine.id;
  mode = "record";
  refresh();
  $("return").click();
  const activeEditor = Workspace.editing(doc.blocks.at(-1));
  try {
    infer = async (kind, request) => {
      check(
        kind === "compose" && request.outline.length === 3,
        "Missing other chapters",
      );
      return {
        updates: [
          {
            at: 1800,
            topic: doc.blocks[0].id,
            write: [{ id: originalID, md: "- 课堂补充的受力条件。", at: 1800 }],
          },
        ],
      };
    };
    fromMac("caption", {
      id,
      start: 7200,
      end: 7205,
      text: "One more constraint",
      final: true,
    });
    Manuscript.flush();
    await tick();
    check(
      !pausedAI &&
        !pumping &&
        doc.book.cursor === 1801 &&
        !$("backfill").hidden,
      "Missing return to early topic",
    );
    check(
      $("scroll").scrollTop > 0 &&
        activeEditor === Workspace.editing(doc.blocks.at(-1)) &&
        doc.captions[1800].line === originalID,
      "Backfill displaced reading position or source",
    );
    $("backfill").click();
    check(
      $("line-1800").classList.contains("current") &&
        $("outline").querySelector(".source-line").dataset.line === originalID,
      "Backfill link",
    );
    $("scroll").scrollTop = $("scroll").scrollHeight;
    $("follow").click();
    const marker = $("outline").querySelector(".source-line");
    check(
      follow &&
        captionFollow &&
        marker?.dataset.line === originalID &&
        marker.getBoundingClientRect().bottom <
          $("scroll").getBoundingClientRect().bottom &&
        $("progress").textContent.includes("已整理至"),
      "Return to latest missed an earlier edit",
    );
    setFollow(false, false);
    infer = async () => ({
      updates: [
        {
          at: 1801,
          topic: doc.blocks[0].id,
          write: [
            { id: doc.blocks[0].lines[2].id, md: "- 另一个新条件。", at: 1801 },
          ],
        },
      ],
    });
    fromMac("caption", {
      id,
      start: 7205,
      end: 7212,
      text: "A different observation",
      final: true,
    });
    Manuscript.flush();
    await tick();
    check(
      !follow && !captionFollow && $("follow").textContent.includes("1 处更新"),
      "An update should not force the reader to move",
    );
    $("return").click();
    check(
      follow &&
        captionFollow &&
        $("follow").textContent === "回到最新" &&
        $("outline").querySelector(".source-line")?.dataset.line ===
          doc.blocks[0].lines[2].id,
      "Return to live did not clear unread updates",
    );
    const firstView = Workspace.editing(doc.blocks[0]).view;
    firstView.dispatch(
      firstView.state.tr.setSelection(
        firstView.state.selection.constructor.create(
          firstView.state.doc,
          firstView.state.doc.child(0).nodeSize + 1,
        ),
      ),
    );
    $("row-" + doc.blocks[0].id)
      .querySelector(".line-source")
      .click();
    check(
      $("dialog").open &&
        $("panel").querySelectorAll(".source-choice").length === 2,
      "Multi-source evidence",
    );
    $("panel").querySelector(".source-choice").click();
    check($("line-0").classList.contains("current"), "Earlier source was lost");
    fromMac("done", { id, duration: 7212, error: "" });
    await persist();
    display(await mac("load", { id }));
    check(
      doc.book.cursor === 1802 &&
        doc.blocks[0].lines[1].id === originalID &&
        doc.blocks[0].lines[1].md.includes("课堂补充") &&
        doc.blocks.length === 30,
      "Long lecture reload",
    );
    // The native bridge may otherwise reuse one empty NSArray for every
    // empty list when it returns a Foundation object to WebKit.
    const containers = [
      doc.notes,
      doc.book.edits,
      ...doc.blocks.map((b) => b.terms),
    ];
    check(
      new Set(containers).size === containers.length,
      "Shared empty arrays after native reload",
    );
    doc.blocks[0].terms.push({ word: "受力", definition: "物体受到的力" });
    check(
      containers
        .slice(0, 2)
        .concat(containers.slice(3))
        .every((a) => !a.length),
      "A concept appeared elsewhere after reopening a lecture",
    );
    doc.notes.push({
      block: doc.blocks[0].id,
      draft: "Only in my margin",
      messages: [],
    });
    check(
      !JSON.stringify(Paper.context(doc, 1801)).includes("Only in my margin"),
      "Reload leaked a note",
    );
  } finally {
    infer = former;
  }
  display(example());
  const target = doc.blocks[0];
  target.lines[1].md =
    "已知初速度为 $2\\,\\mathrm{m/s}$，加速度的方向还需要确认。";
  target.lines[1].user = true;
  target.lines[1].suggestion = {
    source: 1,
    md: "已知初速度为 $2\\,\\mathrm{m/s}$，规定沿列车前进方向为正，加速度为 $3\\,\\mathrm{m/s^2}$。",
    reason:
      "四秒后速度从 2 m/s 增至 14 m/s，匀加速度为 (14 − 2) ÷ 4 = 3 m/s²，与初速度同向。",
  };
  Manuscript.updateVisible();
  Manuscript.review(target, target.lines[1].id);
  return (
    "DOCUMENT OK · shared capture pipeline, live reconciliation, history, review, privacy, navigation, annotations, Markdown, export, 2h document in " +
    renderMs +
    " ms"
  );
}
