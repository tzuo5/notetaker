"use strict";
const $ = (id) => document.getElementById(id);
const mac = async (method, data = {}) => {
  const value = await window.webkit.messageHandlers.mac.postMessage({
    method,
    ...data,
  });
  return method === "load" ? JSON.parse(value) : value;
};
const paths = {
  left: "M14 6l-6 6 6 6",
  expand: "M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6",
  move: "M12 3v18M3 12h18M9 6l3-3 3 3m3 3 3 3-3 3m-9 3 3 3 3-3M6 9l-3 3 3 3",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  history: "M3 12a9 9 0 119 9 9 9 0 01-7-3M3 4v8h7M12 7v5l3 2",
  lesson: "M2 5q5-2 10 1q5-3 10-1v14q-5-2-10 1q-5-3-10-1ZM12 6v14",
  computer: "M3 17V5h18v12zM2 20h20M7 10v2m3-4v6m4-7v8m3-5v2",
  reload: "M20 10a8 8 0 1 0-.5 6M20 4v6h-6",
  sidebar: "M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM9 4v16",
  folder: "M3 7V5q0-1 1-1h5l2 3h9q1 0 1 1v10q0 2-2 2H5q-2 0-2-2ZM3 9h18",
  folderPlus:
    "M3 7V5q0-1 1-1h5l2 3h9q1 0 1 1v10q0 2-2 2H5q-2 0-2-2ZM9 14h6m-3-3v6",
  search: "M17 10a7 7 0 11-14 0 7 7 0 1114 0ZM15 15l6 6",
  tray: "M3 13l4-8h10l4 8v6H3zM3 13h6l1 3h4l1-3h6",
  file: "M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h5",
  cards: "M3 8h15v12H3zM6 5h15v12",
  books: "M4 4h4v16H4zM10 4h3v16h-3zM15 5l3-1 4 15-3 1z",
  upload: "M12 15V3M7 8l5-5 5 5M4 14v6h16v-6",
  download: "M12 3v12M7 10l5 5 5-5M4 16v4h16v-4",
  settings:
    "M3 7h3m6 0h9M3 17h9m6 0h3M6 7a3 3 0 106 0 3 3 0 10-6 0M12 17a3 3 0 106 0 3 3 0 10-6 0",
  system: "M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM12 18v3m-4 0h8",
  light:
    "M7 12a5 5 0 1010 0 5 5 0 10-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19",
  dark: "M20.7 14.4A9 9 0 019.6 3.3a9 9 0 1011.1 11.1Z",
  calendar:
    "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4",
  language: "M2 5h12M8 2v3m4 0Q10 14 3 17M5 9q2 4 6 6m1 6 5-12 5 12m-8-4h6",
  right: "M10 6l6 6-6 6",
  check: "M4 12l5 5L20 6",
  mic: "M9 6a3 3 0 016 0v6a3 3 0 01-6 0zM5 11v1a7 7 0 0014 0v-1M12 19v3M9 22h6",
  attach: "M9 12l6-6a2 2 0 013 3l-8 8a4 4 0 01-6-6l8-8a6 6 0 019 9L11 22",
  list: "M4 5h2M10 5h10M4 12h2M10 12h10M4 19h2M10 19h10",
  pen: "M4 16L16 4a3 3 0 014 4L8 20l-5 1zM14 6l4 4",
  plus: "M5 12h14M12 5v14",
  x: "M6 6l12 12M18 6L6 18",
  down: "M6 9l6 6 6-6",
  sound: "M3 10v4M7 6v12M11 3v18M15 8v8M19 5v14M22 10v4",
  stop: "M6 6h12v12H6z",
  up: "M6 15l6-6 6 6",
};
const mk = (tag, cls = "", text = "") => {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
};
function icon(name) {
  const i = mk("i");
  i.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none"><path vector-effect="non-scaling-stroke" d="' +
    paths[name] +
    '"/></svg>';
  return i;
}
document
  .querySelectorAll("i[data-i]")
  .forEach((e) => e.replaceWith(icon(e.dataset.i)));
const dragAreas = document.querySelectorAll("header > .mark, header > .grow");
const watchToolbar = new ResizeObserver(() => {
  const areas = Array.from(dragAreas, (el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [x, y, width, height];
  });
  mac("dragAreas", { areas });
});
dragAreas.forEach((el) => watchToolbar.observe(el));
const action = (title, fn, cls = "") => {
  const el = mk("button", cls, title);
  el.onclick = fn;
  return el;
};
const themes = { system: "跟随系统", light: "浅色", dark: "深色" };
function renderTheme(value) {
  document.documentElement.dataset.theme = value;
  $("appearance").replaceChildren(icon(value));
  $("appearance").title = "外观 · " + themes[value];
  for (const option of document.querySelectorAll("[data-choice]")) {
    option.setAttribute(
      "aria-pressed",
      String(option.dataset.choice === value),
    );
  }
}
function themeChoices() {
  const group = mk("div", "theme-choices");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "外观");
  for (const [value, name] of Object.entries(themes)) {
    const option = action(name, async () => {
      $("themeMenu").hidePopover();
      renderTheme(await mac("appearance", { value }));
    });
    option.dataset.choice = value;
    option.setAttribute(
      "aria-pressed",
      String(document.documentElement.dataset.theme === value),
    );
    option.prepend(icon(value));
    option.append(icon("check"));
    group.append(option);
  }
  return group;
}
const uid = () => crypto.randomUUID();
let doc,
  account,
  canSub,
  mode = "",
  working = "",
  partial = "",
  generation = 0,
  saveTimer,
  toastTimer,
  editor,
  selection;
let follow = true,
  captionFollow = true,
  playing = false,
  playIndex = -1,
  remaining = [],
  pumping = false,
  plots = [],
  plotBusy = false;
let batchTimer,
  started = 0,
  pausedAI = false;
const languages = {
  "en-zh": "英 → 中",
  "en-en": "英 → 英",
  "zh-zh": "中 → 中",
};
const providers = {
  sub: ["OpenAI 订阅 · Codex", "gpt-6.2-sol", ""],
  openai: ["OpenAI API", "gpt-6.2-sol", "https://api.openai.com/v1"],
  deepseek: ["DeepSeek", "deepseek-flash", "https://api.deepseek.com"],
  gemini: [
    "Google Gemini",
    "gemini-4-hydrogen",
    "https://generativelanguage.googleapis.com/v1beta/openai",
  ],
  router: ["OpenRouter", "openai/gpt-6.2-sol", "https://openrouter.ai/api/v1"],
  custom: ["自定义 · OpenAI 兼容", "local-model", "http://127.0.0.1:1234/v1"],
  local: ["仅本机转写", "local", ""],
};
function toast(text) {
  const msg = String(text?.message || text);
  if ($("dialog").open) {
    const err = $("dialogMsg") || mk("p", "danger");
    err.id = "dialogMsg";
    err.textContent = msg;
    $("panel").append(err);
    return;
  }
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 5000);
}
window.addEventListener("unhandledrejection", (e) => toast(e.reason));
function sample() {
  const captions = [
    [
      0,
      "Our train starts at two meters per second. Its acceleration is constant.",
      "列车初速度为 2 米每秒，加速度保持不变。",
    ],
    [
      5,
      "Four seconds later, its velocity is fourteen meters per second.",
      "4 秒后，列车的速度为 14 米每秒。",
    ],
    [
      10,
      "The area under the velocity curve gives us the displacement.",
      "速度曲线下的有向面积就是位移。",
    ],
    [
      15,
      "Split the shape into a rectangle and a triangle. That gives us thirty-two meters.",
      "把图形分成一个长方形和一个三角形，相加得到 32 米。",
    ],
    [
      21,
      "Now look at the slope of this line. It gives the acceleration.",
      "再看这条直线的斜率，它就是加速度。",
    ],
    [
      26,
      "On a level track, weight and normal force balance. The forward driving force exceeds resistance.",
      "在水平轨道上，重力与支持力平衡，向前的牵引力大于阻力。",
    ],
  ].map(([start, text, chinese], i) => ({
    start,
    text,
    translation: { language: "zh-Hans", text: chinese },
    end: start + 5,
    block: ["a", "a", "b", "b", "c", "d"][i],
  }));
  return {
    id: "sample",
    title: "运动学 · 从速度图读出位移",
    date: Date.now(),
    language: "en-zh",
    captions,
    duration: 31,
    notes: [
      {
        id: "demo",
        block: "b",
        at: 10,
        quote: captions[2].text,
        draft: "如果速度变成负的，面积怎么算？",
        messages: [],
      },
    ],
    blocks: [
      {
        id: "a",
        start: 0,
        title: "匀加速直线运动",
        points: [
          "已知初速度 $v_0 = 2\\,\\mathrm{m/s}$，加速度 $a = 3\\,\\mathrm{m/s^2}$，持续时间为 4 秒。",
          "加速度恒定时，速度随时间线性变化。",
        ],
        terms: [
          {
            word: "加速度",
            definition: "速度随时间的变化率，也是速度–时间图中曲线的斜率。",
            condition: "加速度恒定时，任意时间段的平均加速度都等于瞬时加速度。",
            example: "列车用 4 秒从 2 m/s 加速到 14 m/s，速度每秒增加 3 m/s。",
            formula: "a=\\frac{v-v_0}{t}=3\\,\\mathrm{m/s^2}",
            pitfall: "斜率表示加速度，曲线下的有向面积表示位移。",
          },
        ],
        formula:
          "v(t) = v_0 + at \\quad\\Rightarrow\\quad v(4) = 2 + 3 \\times 4 = 14\\;\\mathrm{m/s}",
      },
      {
        id: "b",
        start: 10,
        title: "位移与曲线下的面积",
        points: [
          "位移等于速度曲线与时间轴之间的有向面积。",
          "长方形对应初速度贡献的 8 m，三角形对应加速多走的 24 m。",
        ],
        terms: [
          {
            word: "位移",
            definition: "位置的变化量，Δx = x₂ − x₁。它包含方向，单位为米。",
            condition: "先约定正方向。速度为负的区间，图像在时间轴下方。",
            example:
              "前 4 秒，矩形面积为 8 m，三角形面积为 24 m，两者相加得到 32 m。",
            formula: "\\Delta x=\\int_0^T v(t)\\,dt",
            pitfall: "若中途反向，路程要累加每段位移的绝对值。",
          },
        ],
        formula:
          "\\Delta x = v_0 T + \\tfrac12 aT^2 = 8 + 24 = 32\\;\\mathrm{m}",
        graph: "v(t) = 2 + 3t",
        plot: {
          title: "速度与时间的关系",
          x: "t (s)",
          y: "v (m/s)",
          points: [
            [0, 2],
            [1, 5],
            [2, 8],
            [3, 11],
            [4, 14],
          ],
          area: true,
        },
      },
      {
        id: "c",
        start: 21,
        title: "从斜率读出加速度",
        points: ["速度每秒增加 3 m/s，斜率保持不变。"],
        formula: "a = \\frac{14-2}{4} = 3\\;\\mathrm{m/s^2}",
      },
      {
        id: "d",
        start: 26,
        title: "列车受力分析",
        points: ["竖直方向平衡。牵引力大于阻力，合力沿前进方向。"],
        diagram: {
          kind: "forces",
          title: "水平轨道上的列车",
          forces: [
            { name: "N", angle: 90 },
            { name: "mg", angle: -90 },
            { name: "牵引力", angle: 0 },
            { name: "阻力", angle: 180 },
          ],
        },
      },
    ],
  };
}
function example() {
  const note = sample();
  note.book = {
    ...Paper.create(),
    cursor: note.captions.length,
    chapters: [{ id: "c0", title: "速度、位移与力" }],
  };
  for (const b of note.blocks) {
    const first = note.captions.findIndex((c) => c.block === b.id);
    b.chapter = "c0";
    b.terms ||= [];
    b.lines = [
      { id: b.id, md: "## " + b.title, source: first },
      ...b.points.map((md, i) => ({
        id: b.id + (i + 1),
        md,
        source: note.captions[first + i]?.block === b.id ? first + i : first,
      })),
    ];
    for (const [i, c] of note.captions.entries())
      if (c.block === b.id) c.line = b.lines[i - first + 1]?.id || b.id;
  }
  note.notes[0].line = "b1";
  return note;
}
const isDemo = () => doc.id === "sample";
function persist() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!doc || isDemo()) return Promise.resolve();
  $("saved").textContent = "正在保存…";
  const id = doc.id;
  return mac("save", { id, document: doc })
    .then(() => {
      if (doc.id === id) {
        $("saved").textContent = "已保存到本机";
        Workspace.current(doc);
      }
    })
    .catch((e) => {
      $("saved").textContent = "保存失败";
      toast(e);
      throw e;
    });
}
window.flush = async () => {
  // On quit, give the last local translation a chance to settle. A slow
  // network must never hold up termination indefinitely.
  LiveCaptions.end();
  const until = performance.now() + 1200;
  while (LiveCaptions.busy() && performance.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 50));
  return persist();
};
function save() {
  if (!isDemo() && !saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persist();
    }, 350);
}
function dialog(name) {
  $("dialogTitle").textContent = name;
  $("panel").replaceChildren();
  if (!$("dialog").open) $("dialog").showModal();
  return $("panel");
}
const close = () => $("dialog").close();
$("closeDialog").onclick = close;
function math(text, display = false) {
  const el = mk(display ? "div" : "span", display ? "math" : "inline-math");
  try {
    katex.render(text, el, {
      displayMode: display,
      trust: false,
      maxExpand: 350,
      maxSize: 15,
      throwOnError: true,
      strict: "ignore",
    });
  } catch {
    el.textContent = text;
  }
  return el;
}
function rich(el, value) {
  for (const [i, text] of String(value)
    .split(/\$([^$\n]{1,800})\$/g)
    .entries())
    el.append(i % 2 ? math(text) : text);
  return el;
}
function deck() {
  return doc.blocks.flatMap((b) => (b.terms || []).map((t) => ({ b, t })));
}
function cardContent(b, t, box) {
  const en = doc.language === "en-en";
  const bar = mk("div", "row"),
    word = mk("b", "", t.word);
  const pin = action(
    t.pinned ? "已钉住" : "钉住",
    () => {
      t.pinned = !t.pinned;
      pin.textContent = t.pinned ? "已钉住" : "钉住";
      pin.setAttribute("aria-pressed", String(t.pinned));
      Workspace.refresh(b);
      save();
    },
    "small",
  );
  pin.setAttribute("aria-pressed", String(!!t.pinned));
  bar.append(word, mk("div", "grow"), pin);
  const content = mk("div", "card-content");
  content.append(bar, rich(mk("p", "definition"), t.definition));
  function detail(label, text) {
    if (text && text !== t.definition)
      content.append(mk("h4", "", label), rich(mk("p"), text));
  }
  detail(en ? "Conditions" : "适用条件", t.condition);
  if (t.formula || b.formula)
    content.append(math(t.formula || b.formula, true));
  const context = b.points?.find((p) => p.includes(t.word)) || b.points?.[0];
  detail(
    t.example ? (en ? "Example" : "课堂应用") : en ? "In context" : "课堂语境",
    t.example || context,
  );
  detail(en ? "Watch for" : "易混点", t.pitfall);
  const source =
    doc.captions[t.source] ||
    doc.captions.find(
      (c) =>
        c.block === b.id && c.text.toLowerCase().includes(t.word.toLowerCase()),
    ) ||
    doc.captions.find((c) => c.block === b.id);
  if (source) content.append(mk("blockquote", "", source.text.slice(0, 260)));
  const locate = action(
    "回到大纲  ·  " + Core.time(source?.start ?? b.start),
    () => {
      if ($("dialog").open) close();
      $("sticker").hidden = true;
      jump(b, source ? doc.captions.indexOf(source) : undefined);
    },
    "small locate",
  );
  locate.append(icon("right"));
  content.append(locate);
  box.replaceChildren(content);
}
function showCards() {
  const all = deck();
  if (!all.length) return;
  const panel = dialog("概念卡");
  let index = 0,
    onlyPinned = false;
  const display = mk("div", "card-review"),
    nav = mk("div", "row");
  const count = mk("span", "hint"),
    pins = action(
      "只看钉住",
      () => {
        onlyPinned = !onlyPinned;
        index = 0;
        update();
      },
      "small",
    );
  const prev = action(
      "上一张",
      () => {
        index--;
        update();
      },
      "outline",
    ),
    next = action(
      "下一张",
      () => {
        index++;
        update();
      },
      "primary",
    );
  function update() {
    const items = all.filter((item) => !onlyPinned || item.t.pinned);
    index = Math.max(0, Math.min(index, items.length - 1));
    prev.disabled = index === 0;
    next.disabled = index >= items.length - 1;
    count.textContent = items.length
      ? index + 1 + " / " + items.length
      : "0 / 0";
    pins.setAttribute("aria-pressed", String(onlyPinned));
    pins.textContent = onlyPinned ? "显示全部" : "只看钉住";
    if (!items.length)
      display.replaceChildren(mk("p", "hint", "还没有钉住的概念卡。"));
    else {
      const { b, t } = items[index];
      cardContent(b, t, display);
      display.querySelector(".small").addEventListener("click", () => {
        if (onlyPinned) update();
      });
    }
    $("dialog").scrollTop = 0;
    display.scrollTop = 0;
  }
  nav.append(pins, count, mk("div", "grow"), prev, next);
  panel.append(display, nav);
  update();
}
function sticker(button, t, b) {
  const box = $("sticker"),
    rect = button.getBoundingClientRect();
  box.hidden = false;
  cardContent(b, t, box);
  box.scrollTop = 0;
  const below = rect.bottom + 9;
  box.style.left =
    Math.min(innerWidth - box.offsetWidth - 12, Math.max(12, rect.left - 18)) +
    "px";
  const top =
    below + box.offsetHeight < innerHeight - 10
      ? below
      : rect.top - box.offsetHeight - 9;
  box.style.top =
    Math.max(
      12,
      Math.min(innerHeight - box.offsetHeight - 12, top > 0 ? top : below),
    ) + "px";
}
document.addEventListener("pointerdown", (e) => {
  if (!$("sticker").contains(e.target)) $("sticker").hidden = true;
});
function axisText(x) {
  return x
    .replace(/\\(mathrm|text|unit|operatorname)\{([^{}]+)\}/g, "$2")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\omega/g, "ω")
    .replace(/\\pi/g, "π")
    .replace(/\\,|\\;/g, " ")
    .replace(/[$\\{}]/g, "")
    .slice(0, 30);
}
function chart(p) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 560 176");
  svg.setAttribute("aria-label", p.title);
  svg.setAttribute("role", "img");
  function add(tag, attrs, text = "") {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.textContent = text;
    svg.append(node);
  }
  const xs = p.points.map((a) => a[0]),
    ys = p.points.concat(p.compare?.points || []).map((a) => a[1]);
  const minX = xs[0],
    maxX = xs.at(-1),
    minY = Math.min(0, ...ys),
    maxY = Math.max(0, ...ys) || (!minY ? 1 : 0);
  const x = (n) => 64 + ((n - minX) / (maxX - minX)) * 463,
    y = (n) => 137 - ((n - minY) / (maxY - minY)) * 109;
  const label = (u, v, t, anchor = "middle") =>
    add(
      "text",
      {
        x: u,
        y: v,
        "text-anchor": anchor,
        fill: "currentColor",
        "font-size": 12,
      },
      t,
    );
  const fmt = (v) => Number(v.toPrecision(4));
  for (let i = 0; i <= 4; i++) {
    const a = minX + ((maxX - minX) * i) / 4,
      b = minY + ((maxY - minY) * i) / 4;
    add("path", { d: "M64 " + y(b) + "H527", stroke: "var(--line)" });
    label(54, y(b) + 4, fmt(b), "end");
    label(x(a), 153, fmt(a));
  }
  label(64, 15, axisText(p.y), "start");
  label(300, 174, axisText(p.x));
  const d = p.points
    .map(([u, v], i) => (i ? "L" : "M") + x(u) + " " + y(v))
    .join("");
  if (p.area)
    add("path", {
      d: d + "L527 " + y(0) + "H64Z",
      fill: "var(--brand)",
      opacity: 0.13,
    });
  add("path", {
    d: "M64 " + y(0) + "H527 M64 28V137",
    stroke: "currentColor",
    opacity: 0.6,
    fill: "none",
  });
  add("path", {
    d,
    stroke: "var(--brand)",
    "stroke-width": 2.7,
    "stroke-linejoin": "round",
    fill: "none",
  });
  for (const [u, v] of [p.points[0], p.points.at(-1)])
    add("circle", { cx: x(u), cy: y(v), r: 4, fill: "var(--brand)" });
  if (p.compare) {
    const other = p.compare.points
      .map(([u, v], i) => (i ? "L" : "M") + x(u) + " " + y(v))
      .join("");
    add("path", {
      d: other,
      stroke: "var(--compare)",
      "stroke-width": 2.4,
      "stroke-dasharray": "6 4",
      fill: "none",
    });
    label(
      530,
      15,
      "━━ " + (p.name || "1") + "    ┄┄ " + (p.compare.name || "2"),
      "end",
    );
  }
  return svg;
}
function raw(b) {
  return doc.captions
    .filter((c) => c.block === b.id)
    .map((c) => c.text)
    .join(" ");
}
function paintNotes(b) {
  const side = $("side-" + b.id);
  if (!side) return;
  side.replaceChildren();
  const existing = doc.notes.filter((n) => n.block === b.id);
  if (b.lines)
    existing.sort(
      (a, c) =>
        b.lines.findIndex((l) => l.id === a.line) -
        b.lines.findIndex((l) => l.id === c.line),
    );
  for (const n of existing) {
    const btn = action(
      n.draft || n.messages[0]?.question || "编辑中…",
      (e) => {
        e.stopPropagation();
        edit(b, n);
      },
      "note",
    );
    if (n.excerpt) btn.prepend(mk("span", "excerpt", "“" + n.quote + "”"));
    if (n.messages.length)
      btn.append(mk("span", "source", n.messages.length + " 次追问　›"));
    if (n.line) btn.dataset.line = n.line;
    side.append(btn);
  }
  const add = action(
    "写旁注",
    (e) => {
      e.stopPropagation();
      edit(b);
    },
    "add",
  );
  add.prepend(icon("plus"));
  side.append(add);
  side.onclick = (e) => {
    if (b.lines) {
      const id = Manuscript.nearby(b, e.clientY);
      const ref = doc.captions[b.lines.find((l) => l.id === id)?.source];
      selection = ref ? { ...ref, block: b.id, line: id } : null;
    }
    edit(b);
  };
  if (b.lines) Manuscript.align(b);
}
function equationDialog(initial, accept) {
  const panel = dialog("编辑公式");
  const field = mk("label", "field", "LaTeX · 清空内容可移除公式"),
    input = mk("textarea");
  input.value = initial;
  input.spellcheck = false;
  input.rows = 3;
  field.append(input);
  const preview = mk("div", "formula-preview");
  input.oninput = () =>
    preview.replaceChildren(
      ...(input.value.trim() ? [math(input.value.trim(), true)] : []),
    );
  input.oninput();
  const bar = mk("div", "row");
  bar.append(
    mk("div", "grow"),
    action("取消", close),
    action(
      "保存公式",
      () => {
        close();
        accept(input.value.trim());
      },
      "primary",
    ),
  );
  panel.append(field, preview, bar);
  input.focus();
}
const planned = new Map();
function visualChanged(b, formula = false) {
  if (formula) {
    b.revision = (b.revision || 0) + 1;
    delete b.plot;
    delete b.graph;
    delete b.plotError;
  }
  if (!formula && b.diagram) return;
  const el = $("extras-" + b.id);
  if (el) renderExtras(el, b);
}
function renderExtras(host, b) {
  const i = doc.blocks.indexOf(b);
  const prior = doc.blocks
    .slice(Math.max(i - 3, 0), i)
    .map((item) => planned.get(item.id));
  const diagram = Diagrams.choose(b, prior);
  const groups = Gallery.groups(b);
  planned.set(b.id, diagram?.kind);
  const nodes = [];
  if (b.formula) {
    const eq = math(b.formula, true);
    eq.tabIndex = 0;
    eq.title = "双击编辑公式";
    eq.ondblclick = () => editFormula(b);
    eq.onkeydown = (e) => {
      if (e.key === "Enter") editFormula(b);
    };
    nodes.push(eq);
  }
  if (!b.lines) for (const g of groups) nodes.push(Gallery.render(g, b));
  if (diagram && !groups.some((g) => g.diagram)) {
    const en = doc.language === "en-en";
    const fig = mk("figure", "figure schematic");
    const head = mk("div", "row");
    const vector = ["forces", "incline"].includes(diagram.kind);
    head.append(
      mk("b", "", Diagrams.title(diagram, en)),
      mk(
        "span",
        "hint",
        vector
          ? en
            ? "Not to scale"
            : "方向示意 · 非等比例"
          : en
            ? "Illustration"
            : "原理示意",
      ),
    );
    fig.append(head, Diagrams.draw(diagram, en));
    nodes.push(fig);
  }
  if (b.graph && !groups.some((g) => g.plot)) {
    const fig = mk("div", "figure");
    if (b.plot) fig.append(rich(mk("b"), b.plot.title), chart(b.plot));
    else if (b.plotError) {
      fig.append(
        action(
          "配图暂不可用 · 重试",
          () => {
            b.plotError = false;
            renderExtras(host, b);
            queuePlot(b);
          },
          "outline",
        ),
      );
    } else fig.append(mk("div", "loader"), mk("span", "", "正在画图…"));
    nodes.push(fig);
  }
  host.replaceChildren(...nodes);
}
function editFormula(b) {
  equationDialog(b.formula || "", (value) => {
    if (value === (b.formula || "")) return;
    b.formula = value;
    b.edited = true;
    if (b.lines) b.formulaEdited = true;
    visualChanged(b, true);
    save();
  });
}
function paint(b) {
  let row = $("row-" + b.id);
  const box = $("scroll"),
    offset = row?.offsetHeight || 0,
    top = row?.getBoundingClientRect().top;
  if (!row) {
    row = mk("article", "grid block");
    row.id = "row-" + b.id;
    $("outline").append(row);
  }
  // Late plot results must not rebuild an active editor or reset its selection.
  const api = Workspace.editing(b);
  if (api && b.points && (api.isCurrent() || api.reconcile())) {
    if (b.lines) api.refresh();
    renderExtras($("extras-" + b.id), b);
  } else {
    const body = mk("div", "block-body"),
      side = mk("div"),
      head = mk("div", "row section-tools");
    side.id = "side-" + b.id;
    const num = mk(
      "span",
      "num",
      String(doc.blocks.indexOf(b) + 1).padStart(2, "0"),
    );
    const time = action(Core.time(b.start), () => jump(b), "time");
    time.title = "定位到原话";
    const host = mk("div", "prose");
    const ready =
      b.points || (!b.open && (account.provider === "local" || b.error));
    if (ready) {
      const formula = action("ƒx", () => editFormula(b), "small formula-tool");
      formula.title = "添加或修改公式";
      formula.setAttribute("aria-label", formula.title);
      head.append(formula);
    }
    if (b.lines) Manuscript.tools(b, body, head);
    else {
      head.append(time);
      body.append(num);
    }
    body.append(head, host);
    if (!ready) {
      host.append(mk("h3", "", "课堂原话"), mk("p", "point", raw(b)));
    }
    if (!b.points && account.provider !== "local") {
      if (b.error)
        body.append(
          action(
            "整理失败 · 重试",
            () => {
              if (b.points) return;
              pausedAI = false;
              queueBlock(b);
            },
            "small danger",
          ),
        );
      else body.append(mk("span", "hint", b.open ? "正在听…" : "正在整理…"));
    }
    const extras = mk("div", "extras");
    extras.id = "extras-" + b.id;
    body.append(extras);
    row.replaceChildren(body, side);
    if (ready) Workspace.mount(host, b);
    renderExtras(extras, b);
    paintNotes(b);
  }
  const count = deck().length;
  $("cardCount").textContent = count;
  $("cards").hidden = !count;
  if (offset && top + offset <= box.getBoundingClientRect().top)
    box.scrollTop += row.offsetHeight - offset;
  else if (mode && follow) latest();
}
function newLine(c, index) {
  const row = mk("div", "caption");
  row.id = "line-" + index;
  const stamp = action(Core.time(c.start), () => play(c.start), "time");
  stamp.disabled = isDemo() || !!doc.textOnly;
  stamp.title = isDemo() || doc.textOnly ? "仅字幕，无录音" : "回听这句话";
  const label = action(
    "",
    () =>
      jump(
        doc.blocks.find((b) => b.id === c.block),
        index,
      ),
    "words",
  );
  label.append(mk("span", "original", c.text));
  LiveCaptions.restore(label, c);
  row.append(stamp, label);
  $("lines").append(row);
}
function latest(explicit = false) {
  if (
    !follow ||
    (!explicit &&
      document.activeElement.closest(".ProseMirror, .chapter-title"))
  )
    return;
  if (mode === "record" && doc.book && Manuscript.followRecent(explicit))
    return;
  $("scroll").scrollTop = $("scroll").scrollHeight;
}
function latestCaption() {
  if (captionFollow) $("lines").scrollTop = $("lines").scrollHeight;
}
function setFollow(outline, captions) {
  follow = outline;
  captionFollow = captions;
  $("follow").hidden = follow || !mode;
  if (follow) Manuscript.clearUnread();
  if (!follow || !mode) $("pending").classList.remove("following-line");
  $("return").hidden = follow && captionFollow;
  $("return").textContent = mode ? "↓ 回到实时" : "↓ 回到末尾";
}
function jump(b, index, line) {
  if (!b) {
    if (Number.isInteger(index)) {
      setFollow(follow, false);
      highlight(index, true);
      toast("这句原话正在整理，可以先写下此刻的想法。");
    }
    return;
  }
  selection = line
    ? { ...doc.captions[index], block: b.id, line }
    : doc.captions[index];
  setFollow(false, false);
  showCaptions(true);
  document.querySelector(".block.active")?.classList.remove("active");
  const row = $("row-" + b.id);
  const target = b.lines && Manuscript.reveal(b, selection?.line);
  row.classList.add("active");
  $("scroll").scrollTop = target
    ? row.offsetTop +
      target.getBoundingClientRect().top -
      row.getBoundingClientRect().top -
      36
    : row.offsetTop - 3;
  const ix = index ?? doc.captions.findIndex((c) => c.block === b.id);
  highlight(ix, true);
}
function highlight(ix, scroll) {
  document.querySelector(".caption.current")?.classList.remove("current");
  const row = $("line-" + ix);
  if (!row) return;
  row.classList.add("current");
  if (scroll) row.scrollIntoView({ block: "nearest" });
}
async function play(time) {
  if (isDemo()) return;
  await mac("play", { id: doc.id, time });
  playing = true;
  playIndex = -1;
  $("pause").hidden = false;
}
function pause() {
  playing = false;
  $("pause").hidden = true;
  return mac("pause");
}
$("pause").onclick = pause;
$("return").onclick = $("follow").onclick = () => {
  selection = null;
  setFollow(true, true);
  latest(true);
  latestCaption();
  document.querySelector(".block.active")?.classList.remove("active");
};
for (const id of ["lines", "scroll"]) {
  const box = $(id);
  box.addEventListener(
    "wheel",
    (e) => {
      if (e.deltaY < 0)
        setFollow(
          id === "scroll" ? false : follow,
          id === "lines" ? false : captionFollow,
        );
    },
    { passive: true },
  );
  box.addEventListener("pointerdown", (e) => {
    if (e.offsetX >= box.clientWidth - 12)
      setFollow(
        id === "scroll" ? false : follow,
        id === "lines" ? false : captionFollow,
      );
  });
}
$("scroll").onscroll = () => ($("sticker").hidden = true);
function showCaptions(open) {
  $("lines").hidden = !open;
  $("fold").setAttribute("aria-expanded", String(open));
  $("fold").replaceChildren(icon(open ? "down" : "up"));
  Panes.layout();
  if (open) latestCaption();
  if (mode && follow) latest();
}
$("fold").onclick = () => showCaptions($("lines").hidden);
function refresh() {
  $("title").value = doc.title;
  $("stamp").textContent = new Date(doc.date).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  $("language").textContent = languages[doc.language];
  $("badge").textContent = isDemo()
    ? "示例笔记"
    : mode
      ? working || "正在准备…"
      : doc.captions.length + " 句字幕" + (doc.textOnly ? " · 无音频" : "");
  $("badge").title = doc.audioLabel ? "上课音源 · " + doc.audioLabel : "";
  $("slides").title =
    "添加图片或 PDF，也可以把截图拖到这里" +
    (doc.slides?.name ? "\n已附加 · " + doc.slides.name : "");
  $("provider").querySelector("span").textContent =
    account.provider === "sub"
      ? "OpenAI 订阅 · " + account.model.replace("gpt-", "")
      : providers[account.provider][0];
  $("import").disabled = !!mode;
  $("record").disabled = !!mode && doc.textOnly;
  $("record").replaceChildren(
    icon(mode ? "stop" : "lesson"),
    mode ? (mode === "record" ? "结束上课" : "停止转写") : "开始上课",
  );
  $("record").setAttribute("aria-label", $("record").textContent);
  $("record").classList.toggle("recording", !!mode);
  $("continueLesson").hidden =
    !!mode ||
    !doc.book ||
    !doc.audioSource ||
    !doc.duration ||
    doc.textOnly ||
    isDemo() ||
    account.provider === "local";
  $("pending").hidden = !mode;
  $("duration").textContent = Core.time(doc.duration);
  $("partial").textContent = partial;
  status();
}
function status() {
  if (doc.book) return Manuscript.progress();
  const pending = doc.blocks.filter((b) => !b.points).length;
  $("progress").textContent =
    account.provider === "local"
      ? "本机转写"
      : pumping
        ? "整理中 · 剩余 " + pending + " 段"
        : pausedAI
          ? "已暂停整理"
          : doc.blocks.length + " 个段落";
  $("suspend").hidden = !pumping || pausedAI || pending < 2;
  $("retry").hidden = !(
    pending &&
    account.provider !== "local" &&
    !pumping &&
    (!mode || pausedAI)
  );
}
function display(note) {
  generation++;
  clearTimeout(batchTimer);
  clearTimeout(saveTimer);
  saveTimer = null;
  Workspace.dispose();
  planned.clear();
  doc = note;
  LiveCaptions.reset();
  Gallery.reset();
  Workspace.current(doc);
  $("cards").hidden = true;
  for (const n of note.notes)
    for (const m of n.messages)
      if (!m.answer) m.answer = "上次回答中断，请重新提问。";
  selection = null;
  remaining = [];
  plots = [];
  pumping = false;
  plotBusy = false;
  partial = "";
  pausedAI = false;
  editor = null;
  $("editor").hidden = true;
  $("sticker").hidden = true;
  $("saved").textContent = isDemo() ? "示例中的修改仅本次有效" : "已保存到本机";
  $("outline").replaceChildren();
  Manuscript.reset();
  $("lines").replaceChildren();
  setFollow(true, true);
  for (const b of doc.blocks) {
    b.open = false;
    if (b.graph && !b.plot) b.plotError = true;
    paint(b);
  }
  if (doc.book) Manuscript.layout();
  doc.captions.forEach(newLine);
  if (!doc.captions.length && !mode)
    $("outline").append(
      mk("div", "empty", doc.failure || "暂无字幕。可开始上课或导入课堂录音。"),
    );
  $("scroll").scrollTop = 0;
  $("lines").scrollTop = 0;
  refresh();
  Pictures.syncTarget();
}
$("title").oninput = () => {
  doc.title = $("title").value;
  save();
};
$("title").onkeydown = (e) => {
  if (e.key === "Enter") e.target.blur();
};
function edit(b, n) {
  if (editor) endEdit();
  const selected = b && selection?.block === b.id ? selection : null;
  const at = selected?.start ?? b?.start ?? doc.captions.at(-1)?.end ?? 0;
  editor = n || {
    id: uid(),
    block: b?.id || null,
    at,
    quote:
      selected?.text ||
      (b
        ? b.lines
          ? doc.captions[b.lines[0].source]?.text
          : raw(b)
        : partial || doc.captions.at(-1)?.text) ||
      "",
    ...(b?.lines ? { line: selected?.line || b.lines[0].id } : {}),
    draft: "",
    messages: [],
  };
  // When a finalized caption is already waiting for a topic, keep that
  // source. The next sentence may start long after the student begins typing.
  if (
    !n &&
    !b &&
    doc.book &&
    !partial &&
    doc.book.cursor < doc.captions.length
  ) {
    const i = doc.captions.length - 1;
    editor.waiting = i;
    editor.at = doc.captions[i].start;
  }
  if (b) Workspace.refresh(b);
  $("editor").hidden = false;
  $("quote").textContent =
    (editor.excerpt ? editor.quote : editor.quote.slice(0, 240)) || "正在讲";
  $("editorTitle").textContent =
    (editor.excerpt ? "选文旁注　" : "旁注　") + Core.time(editor.at);
  $("draft").value = editor.draft;
  drawThread();
  $("draft").focus({ preventScroll: true });
}
function drawThread() {
  $("thread").replaceChildren();
  for (const message of editor.messages) {
    const wrap = mk("div", "message");
    wrap.append(
      mk("div", "mine", message.question),
      rich(mk("p"), message.answer || "正在思考…"),
    );
    if (message.answer) wrap.append(mk("span", "source", message.source));
    $("thread").append(wrap);
  }
  $("thread").scrollTop = $("thread").scrollHeight;
  $("draft").placeholder = editor.messages.length
    ? "继续追问…"
    : "写下想法或问题…";
  $("ask").disabled = !!editor.messages.find((m) => !m.answer);
  $("ask").textContent = editor.messages.length ? "追问" : "问 AI";
  $("draftHint").textContent = editor.messages.length
    ? "⌘ ↵ 追问"
    : "只记录，不会自动提问";
}
function attach(n) {
  if (!doc.notes.includes(n)) doc.notes.push(n);
  if (!n.block && doc.blocks.length && !mode && !doc.book)
    n.block = Core.nearest(doc.blocks, n.at).id;
  save();
}
function endEdit() {
  if (!editor) return;
  const n = editor;
  if (n.draft.trim() || n.messages.length) attach(n);
  else doc.notes = doc.notes.filter((x) => x !== n);
  editor = null;
  $("editor").hidden = true;
  const b = doc.blocks.find((b) => b.id === n.block);
  if (b) {
    paintNotes(b);
    Workspace.refresh(b);
  }
  save();
}
$("draft").oninput = () => {
  editor.draft = $("draft").value;
  attach(editor);
};
$("draft").onkeydown = (e) => {
  if (e.key === "Enter" && e.metaKey && !e.isComposing) $("ask").click();
};
$("closeEdit").onclick = $("keep").onclick = endEdit;
$("early").onclick = () => edit();
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !$("dialog").open &&
    !$("themeMenu").matches(":popover-open")
  ) {
    if (!$("sticker").hidden) $("sticker").hidden = true;
    else endEdit();
  }
});
async function infer(kind, data, lecture = doc) {
  const text = await mac("ask", {
    kind,
    language: lecture.language,
    payload: JSON.stringify(data),
  });
  return Core.readJSON(text);
}
$("ask").onclick = async () => {
  const n = editor,
    question = n.draft.trim(),
    lecture = doc;
  if (!question) return $("draft").focus();
  if (account.provider === "local")
    return toast("仅本机转写模式下不调用 AI，请先选择服务。");
  const b = doc.blocks.find((b) => b.id === n.block) || doc.blocks.at(-1);
  const i = doc.blocks.indexOf(b);
  const context = doc.book
    ? Core.relevant(
        doc.captions.map((c) => c.text),
        question + " " + n.quote,
        1500,
      ) +
      "\n" +
      (b ? raw(b).slice(0, 2200) : "")
    : doc.blocks
        .slice(Math.max(i - 1, 0), i + 2)
        .map(raw)
        .join(" ")
        .slice(0, 3100);
  const payload = {
    question,
    quote: n.quote,
    relatedFormula: b?.formula || "",
    transcript: context,
    history: n.messages.slice(-4),
    slides: Core.relevant(doc.slides?.pages || [], question + " " + n.quote),
  };
  const msg = { question, answer: "", source: "" };
  n.messages.push(msg);
  n.draft = "";
  $("draft").value = "";
  attach(n);
  drawThread();
  try {
    const reply = await infer("answer", payload);
    if (!reply.answer || typeof reply.answer !== "string")
      throw Error("没有收到回答");
    msg.answer = reply.answer;
    msg.source =
      reply.source === "lecture"
        ? "课堂原话 · " + Core.time(n.at)
        : reply.source === "slides" && payload.slides
          ? "课件参考"
          : "AI 补充";
  } catch (e) {
    msg.answer = "未完成回答。" + e.message;
    msg.source = "可重新提问";
  }
  if (doc !== lecture) {
    await mac("save", { id: lecture.id, document: lecture });
    return;
  }
  if (editor === n) drawThread();
  if (b) paintNotes(b);
  save();
};
// A pending annotation belongs to the words heard when the editor was opened.
function bindEarly(c, b, force = false) {
  const notes = new Set([...doc.notes, ...(editor ? [editor] : [])]);
  for (const n of notes)
    if (!n.block && (force || n.at < c.end)) {
      n.block = b.id;
      n.quote = c.text;
      n.at = c.start;
      if (editor === n) {
        $("quote").textContent = n.quote.slice(0, 240);
        $("editorTitle").textContent = "旁注　" + Core.time(n.at);
      }
    }
}
function seal(b) {
  if (!b || !b.open) return;
  clearTimeout(batchTimer);
  b.open = false;
  if (account.provider !== "local" && !pausedAI) queueBlock(b);
  else if (account.provider === "local") paint(b);
}
function append(c) {
  if (doc.book) return Manuscript.received(c);
  let b = doc.blocks.at(-1);
  if (!b?.open) {
    b = { id: uid(), start: c.start, open: true };
    doc.blocks.push(b);
    if (doc.images?.some((p) => !p.block)) {
      PictureData.validate(doc);
      Gallery.unattached();
    }
    if (mode === "record")
      batchTimer = setTimeout(
        () => seal(b),
        doc.blocks.length === 1 ? 3500 : remaining.length ? 19200 : 12000,
      );
  }
  const line = { start: c.start, end: c.end, text: c.text, block: b.id };
  doc.captions.push(line);
  bindEarly(line, b);
  $("provisional")?.remove();
  newLine(line, doc.captions.length - 1);
  latestCaption();
  partial = "";
  $("partial").textContent = "";
  doc.duration = Math.max(doc.duration, c.end);
  const size = raw(b).length;
  if (
    c.end - b.start >=
      (mode === "import"
        ? 108
        : doc.blocks.length === 1
          ? 5
          : remaining.length
            ? 24
            : 15) ||
    size >= (mode === "import" ? 1730 : remaining.length ? 420 : 265)
  )
    seal(b);
  paint(b);
  save();
  status();
  $("duration").textContent =
    (mode === "import" ? Core.time(c.end) + " / " : "") +
    Core.time(doc.duration);
}
function queueBlock(b) {
  b.error = false;
  if (!remaining.includes(b) && !b.points) remaining.push(b);
  pump();
}
async function pump() {
  if (pumping || pausedAI || account.provider === "local") return;
  pumping = true;
  const g = generation;
  while (g === generation && remaining.length && !pausedAI) {
    const b = remaining.shift(),
      i = doc.blocks.indexOf(b);
    const transcript = raw(b);
    status();
    try {
      const answer = await infer("outline", {
        transcript,
        previous: i > 0 ? raw(doc.blocks[i - 1]).slice(-450) : "",
        previousTitle: doc.blocks[i - 1]?.title || "",
        previousFormula: doc.blocks[i - 1]?.formula || "",
        slides: Core.relevant(doc.slides?.pages || [], transcript),
      });
      if (g !== generation) return;
      if (b.edited) continue;
      Object.assign(b, Core.outline(answer));
      b.error = false;
      paint(b);
      save();
      if (b.graph) queuePlot(b);
    } catch (e) {
      if (g !== generation) return;
      pausedAI = true;
      b.error = true;
      paint(b);
      toast(e);
    }
  }
  if (g === generation) {
    pumping = false;
    status();
    save();
  }
}
function queuePlot(b) {
  if (!plots.includes(b)) plots.push(b);
  pumpPlots();
}
async function pumpPlots() {
  if (plotBusy) return;
  plotBusy = true;
  const g = generation;
  while (plots.length && g === generation) {
    const b = plots.shift(),
      graph = b.graph,
      revision = b.revision;
    if (!graph) continue;
    try {
      const value = await infer("graph", {
        graph,
        formula: b.formula,
        points: b.points,
      });
      if (g !== generation) return;
      if (b.graph !== graph || revision !== b.revision) continue;
      b.plot = Core.plot(value);
    } catch {
      if (g !== generation) return;
      if (b.graph !== graph || revision !== b.revision) continue;
      b.plotError = true;
    }
    paint(b);
    save();
  }
  if (g === generation) plotBusy = false;
}
$("suspend").onclick = () => {
  pausedAI = true;
  remaining = [];
  status();
  toast("本段完成后暂停，已整理的内容会保留。");
};
$("retry").onclick = () => {
  if (doc.book) {
    pausedAI = false;
    Manuscript.flush();
    return;
  }
  remaining = doc.blocks.filter((b) => !b.open && !b.points);
  pausedAI = false;
  pump();
};
function fromMac(event, d) {
  if (event === "zoom") {
    Workspace.scale(d);
    return;
  }
  if (event === "action") {
    if (!$("dialog").open && !$(d).hidden) $(d).click();
    return;
  }
  if (!doc || d.id !== doc.id) return;
  if (event === "caption") {
    if (d.final) append(d);
    else {
      partial = d.text;
      $("partial").textContent = partial;
      let span = $("provisional");
      if (!span) {
        span = mk("div", "caption");
        span.id = "provisional";
        $("lines").append(span);
      }
      LiveCaptions.draft(span, d);
      latest();
      latestCaption();
    }
    LiveCaptions.receive(d);
  }
  if (event === "signal" && mode === "record") {
    const silent = d.value === "silent";
    working =
      (d.value === "sound" ? "上课中" : "等待播放") + " · " + doc.audioLabel;
    $("badge").textContent = working;
    $("listening").textContent = silent
      ? "暂未检测到电脑声音，播放后自动继续"
      : d.value === "sound"
        ? "正在听课"
        : "等待播放";
    $("pending").classList.toggle("quiet", d.value !== "sound");
    $("pending").title = silent
      ? "请检查所选应用、播放器音量和 macOS 系统音频录制权限。"
      : "";
    // Finish the last spoken idea during a pause, without ending the class.
    if (silent) doc.book ? Manuscript.flush() : seal(doc.blocks.at(-1));
    latest();
    return;
  }
  if (event === "status") {
    working = d.state === "正在录音" ? "上课中 · " + doc.audioLabel : d.state;
    doc.duration = d.duration;
    refresh();
    if (d.state === "正在录音") started = Date.now() - 1000 * (d.duration || 0);
  }
  if (event === "position") {
    const i = doc.captions.findLastIndex((c) => c.start <= d.time);
    if (i !== playIndex && i >= 0) {
      highlight(i, captionFollow);
      playIndex = i;
    }
    $("duration").textContent =
      Core.time(d.time) + " / " + Core.time(doc.duration);
    if (!d.playing) pause();
  }
  if (event === "done") {
    LiveCaptions.end();
    if (Number.isFinite(d.duration)) doc.duration = d.duration;
    $("provisional")?.remove();
    mode = "";
    started = 0;
    working = "";
    partial = "";
    setFollow(follow, captionFollow);
    const last = doc.blocks.at(-1);
    if (doc.book) {
      Manuscript.bind();
      Manuscript.flush();
    } else if (last) {
      bindEarly(doc.captions.at(-1), last, true);
      seal(last);
      paintNotes(last);
    }
    if (d.error) {
      doc.failure = d.error;
      toast(d.error);
    }
    if (!last && !doc.captions.length)
      $("outline").append(
        mk(
          "div",
          "empty",
          d.error ||
            (doc.audioSource && doc.audioSource !== "microphone"
              ? "未识别到语音。请检查播放应用、网页音量和系统音频录制权限。"
              : "未识别到语音。请检查录音、麦克风和语言。"),
        ),
      );
    refresh();
    persist();
  }
}
window.fromMac = fromMac;
setInterval(() => {
  if (!started || playing) return;
  const at = (Date.now() - started) / 1000;
  $("duration").textContent = Core.time(at);
  if (mode === "record" && !$("pending").classList.contains("quiet")) {
    const quiet = !partial && at - (doc.captions.at(-1)?.end || 0) > 25;
    const label = quiet ? "暂未识别到新语句，仍在监听" : "正在听课";
    if ($("listening").textContent !== label)
      $("listening").textContent = label;
  }
}, 500);
async function readyToLeave() {
  if (mode) {
    toast("请先结束上课或停止转写。");
    return false;
  }
  if (LiveCaptions.busy()) {
    toast("正在保存新字幕的译文，请稍候。");
    return false;
  }
  if (Pictures.busy()) {
    toast("正在保存或识别图片，请稍候。");
    return false;
  }
  if (
    pumping ||
    Manuscript.busy() ||
    plotBusy ||
    doc.notes.some((n) => n.messages.some((m) => !m.answer))
  ) {
    toast("正在整理或回答，请稍候。");
    return false;
  }
  endEdit();
  await persist();
  await pause();
  return true;
}
let upcomingSlides = null;
async function startNew(type, input = {}, resume = false) {
  if (!(await readyToLeave())) return;
  const result = resume
    ? { id: doc.id }
    : await mac("new", { mode: type, ...input });
  if (!result) return;
  if ($("dialog").open) close();
  const cues =
    result.subtitles !== undefined ? Core.subtitles(result.subtitles) : null;
  $("listening").textContent = "正在讲";
  $("backfill").hidden = true;
  $("pending").title = "";
  $("pending").classList.remove("quiet");
  mode = type;
  working = "正在准备…";
  started = 0;
  if (resume) {
    delete doc.failure;
    if (upcomingSlides) doc.slides = upcomingSlides;
    doc.audioSource = input.source;
    doc.audioLabel = input.label;
    refresh();
    setFollow(true, true);
    latest();
    latestCaption();
  } else
    display({
      id: result.id,
      ...(account.provider !== "local"
        ? { book: { ...Paper.create(), imported: type === "import" } }
        : {}),
      ...(type === "record"
        ? { audioSource: input.source, audioLabel: input.label }
        : {}),
      title:
        result.name || "课堂笔记 · " + new Date().toLocaleDateString("zh-CN"),
      date: Date.now(),
      duration: cues?.at(-1).end || 0,
      textOnly: !!cues,
      language: account.language,
      slides: upcomingSlides,
      captions: [],
      blocks: [],
      notes: [],
    });
  upcomingSlides = null;
  try {
    await persist();
    if (cues) {
      working = "正在导入字幕";
      refresh();
      for (let i = 0; i < cues.length; i++) {
        append(cues[i]);
        if (i % 32 === 31) await new Promise((r) => setTimeout(r, 0));
      }
      fromMac("done", { id: doc.id, error: "" });
      return;
    }
    await mac("start", {
      id: doc.id,
      mode,
      resume,
      ...input,
      language: doc.language === "zh-zh" ? "zh-CN" : "en-US",
    });
  } catch (e) {
    fromMac("done", { id: doc.id, error: e.message || String(e) });
  }
}
function inputChoice(panel, options) {
  const chooser = mk("div", "input-picker");
  const modes = mk("div", "lesson-modes");
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "上课模式");
  const computer = mk("div", "audio-scope");
  const select = mk("select");
  select.id = "lessonApp";
  let preferred = options.scope === "all" ? "*" : options.bundle;
  let missing = false;
  function list(apps) {
    const group = mk("optgroup");
    group.label = "课程应用";
    for (const a of apps) group.append(new Option(a.name, a.id));
    select.replaceChildren(
      new Option("选择正在播放课程的应用", ""),
      new Option("整台 Mac", "*"),
      group,
    );
    missing =
      !!preferred && preferred !== "*" && !apps.some((a) => a.id === preferred);
    select.value = missing
      ? ""
      : preferred || apps.find((a) => a.id === "com.google.Chrome")?.id || "";
  }
  list(options.apps);
  const hint = mk("p", "hint");
  hint.id = "lessonHint";
  hint.setAttribute("role", "status");
  select.setAttribute("aria-describedby", hint.id);
  const label = mk("label", "field", "采集范围");
  label.htmlFor = select.id;
  const scope = mk("div", "field row");
  const reload = action(
    "",
    async () => {
      reload.disabled = true;
      try {
        const { apps } = await mac("lessonOptions");
        if (!chooser.isConnected) return;
        preferred = select.value || preferred;
        list(apps);
        $("dialogMsg")?.remove();
        update();
        select.focus();
      } finally {
        reload.disabled = false;
      }
    },
    "icon-button",
  );
  reload.id = "refreshApps";
  reload.title = "刷新应用列表";
  reload.setAttribute("aria-label", reload.title);
  reload.append(icon("reload"));
  scope.append(select, reload);
  computer.append(label, scope, hint);
  let mic = options.source === "microphone";
  const buttons = ["现场听课", "视频学习"].map((name, i) => {
    const btn = action(
      "",
      () => {
        mic = !i;
        update();
      },
      "lesson-mode",
    );
    btn.id = i ? "computer" : "microphone";
    const lines = mk("span");
    lines.append(
      mk("b", "", name),
      mk("span", "hint", i ? "电脑声音" : "麦克风"),
    );
    btn.append(icon(i ? "computer" : "mic"), lines, icon("check"));
    modes.append(btn);
    return btn;
  });
  function update() {
    buttons.forEach((btn, i) =>
      btn.setAttribute("aria-pressed", String(i === Number(!mic))),
    );
    computer.hidden = mic;
    hint.textContent =
      select.value === "*"
        ? "会收录其他应用和通知的声音。不使用麦克风。"
        : select.value
          ? "只录所选应用的声音，包括同一浏览器的其他标签页。不使用麦克风。"
          : missing
            ? "选定的应用未打开。请打开后刷新列表，或重新选择。"
            : "请先打开课程应用，再刷新列表。";
    $("confirmLesson").disabled = !mic && !select.value;
  }
  select.onchange = () => {
    preferred = select.value;
    missing = false;
    $("dialogMsg")?.remove();
    update();
  };
  chooser.append(modes, computer);
  panel.prepend(chooser);
  update();
  return () =>
    mic
      ? { source: "microphone", label: "麦克风" }
      : select.value === "*"
        ? { source: "all", label: "整台 Mac" }
        : {
            source: "application",
            bundle: select.value,
            label: select.selectedOptions[0].text,
          };
}
async function begin(type, resume = false) {
  if (mode) {
    if (type === "record" && !doc.textOnly) {
      working = mode === "record" ? "正在结束上课…" : "正在停止转写…";
      refresh();
      mac("stop");
    }
    return;
  }
  const options = type === "record" ? await mac("lessonOptions") : null;
  if (mode || $("dialog").open) return;
  const panel = dialog(
    type === "record"
      ? resume
        ? "接着上课"
        : "开始上课"
      : "导入录音、视频或字幕",
  );
  if (resume)
    panel.append(
      mk(
        "p",
        "hint",
        "将从 " +
          Core.time(doc.duration) +
          " 继续记录在「" +
          doc.title +
          "」中，沿用原笔记语言。",
      ),
    );
  const lang = resume ? doc.language : account.language;
  panel.append(
    mk(
      "p",
      "",
      "本机识别" +
        (lang === "zh-zh" ? "中文" : "英文") +
        "语音，" +
        (account.provider === "local"
          ? "仅在本机处理。"
          : (lang === "en-en" ? "英文" : "中文") +
            "大纲由 " +
            providers[account.provider][0] +
            " 生成。") +
        (type === "record" ? LiveCaptions.summary(lang) : ""),
    ),
  );
  panel.append(
    mk(
      "p",
      "hint",
      "音频和笔记保存在本机。" +
        (account.provider === "local"
          ? "本机翻译需安装语言包。"
          : "转写、课件摘录、相关正文及修改和你添加的图片会按需发给所选模型。整理、翻译和识图会消耗额度。旁注只在你主动提问时发送。") +
        "请确认你有权录音和处理这些内容。",
    ),
  );
  if (type === "import")
    panel.append(
      mk(
        "p",
        "hint",
        "支持音频、视频和 UTF-8 的 VTT / SRT 字幕文件。仅导入字幕时无法回听。",
      ),
    );
  let getInput;
  const slide = action(
    upcomingSlides?.name || "附加 PDF 课件（可选）",
    async () => {
      if (upcomingSlides) {
        upcomingSlides = null;
        slide.textContent = "附加 PDF 课件（可选）";
        return;
      }
      const pdf = await mac("slides");
      if (pdf) {
        upcomingSlides = pdf;
        slide.textContent = "移除 · " + pdf.name;
      }
    },
    "outline wide",
  );
  panel.append(slide);
  const bar = mk("div", "row");
  bar.append(
    action("设置 · " + languages[account.language], settings),
    mk("div", "grow"),
    action("取消", close),
    action(
      type === "record" ? (resume ? "接着上课" : "开始上课") : "选择文件…",
      async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        const input = getInput?.();
        if (type === "import") close();
        try {
          await startNew(type, input, resume);
        } finally {
          button.disabled = false;
        }
      },
      "primary",
    ),
  );
  panel.append(bar);
  if (options) {
    bar.lastElementChild.id = "confirmLesson";
    getInput = inputChoice(panel, options);
    if (!$("confirmLesson").disabled)
      $("confirmLesson").focus({ preventScroll: true });
  }
}
$("record").onclick = () => begin("record");
$("import").onclick = () => begin("import");
function settings() {
  const panel = dialog("设置");
  panel.innerHTML =
    '<label class="field">授课语言 → 笔记语言<select id="lang"></select></label><label class="field">AI 服务<select id="service"></select></label><label class="field">模型<input id="model" autocomplete="off"></label><label class="field">Base URL<input id="endpoint" autocomplete="off" spellcheck="false"></label><label class="field">API Key<input type="password" id="key" placeholder="留空沿用当前地址的钥匙串密钥" autocomplete="off"></label><label id="removeRow"><input type="checkbox" id="remove"> 移除此地址保存的密钥</label><p id="explain" class="hint"></p><div class="row"><button id="test" class="outline">测试已保存的连接</button><div class="grow"></div><button id="apply" class="primary">保存设置</button></div>';
  const appearance = mk("div", "appearance-field", "外观");
  appearance.append(themeChoices());
  panel.prepend(appearance, Workspace.scaleControls());
  for (const [value, label] of Object.entries(languages))
    $("lang").add(new Option(label, value));
  for (const [value, [label]] of Object.entries(providers))
    $("service").add(new Option(label, value));
  $("lang").value = account.language;
  $("service").value = account.provider;
  function update() {
    const id = $("service").value,
      sub = id === "sub",
      local = id === "local",
      api = !sub && !local;
    const same = id === account.provider;
    $("model").value = same ? account.model : providers[id][1];
    $("endpoint").value = same ? account.endpoint : providers[id][2];
    $("key").value = "";
    $("remove").checked = false;
    $("model").parentElement.hidden = local;
    $("endpoint").parentElement.hidden = !api;
    $("endpoint").readOnly = id !== "custom";
    $("key").parentElement.hidden = !api;
    $("removeRow").hidden = !api;
    $("explain").textContent = sub
      ? canSub
        ? "已找到 Codex CLI。使用 ChatGPT 订阅登录，默认 GPT-6.2-Sol · low。"
        : "请安装 Codex CLI，用 ChatGPT 登录后重新启动应用。"
      : local
        ? "仅使用本机转写和已安装的翻译语言包，不发送文字或图片。"
        : "密钥存入 Mac 钥匙串。自定义地址使用 OpenAI 兼容的 /chat/completions 接口。";
  }
  $("service").onchange = update;
  update();
  LiveCaptions.settings();
  const locked = !!(
    mode ||
    pumping ||
    plotBusy ||
    LiveCaptions.busy() ||
    Manuscript.busy() ||
    Pictures.busy()
  );
  if (locked) {
    for (const id of [
      "lang",
      "service",
      "model",
      "endpoint",
      "key",
      "remove",
      "test",
    ])
      $(id).disabled = true;
    $("explain").textContent =
      "上课或整理期间可更改字幕译文语言。授课语言和模型请在结束后修改。";
  }
  $("apply").onclick = async () => {
    if (locked) {
      await LiveCaptions.apply();
      close();
      toast("已保存，字幕语言从新听到的内容开始生效。");
      return;
    }
    const config = {
      provider: $("service").value,
      model: $("model").value.trim(),
      endpoint: $("endpoint").value.trim().replace(/\/+$/, ""),
      language: $("lang").value,
    };
    if (mode || pumping || plotBusy) {
      toast("请先结束当前录音和整理。");
      return;
    }
    await mac("settings", {
      account: config,
      key: $("key").value.trim(),
      remove: $("remove").checked,
    });
    account = config;
    await LiveCaptions.apply();
    close();
    refresh();
    toast("已保存。语言将用于下一堂课。");
  };
  $("test").onclick = async (e) => {
    const button = e.target;
    button.disabled = true;
    button.textContent = "测试中…";
    try {
      const response = await infer("test", {});
      toast(response.ok ? "连接成功 · " + account.model : "未通过连接测试");
    } finally {
      button.disabled = false;
      button.textContent = "测试已保存的连接";
    }
  };
}
$("settings").onclick = $("provider").onclick = settings;
$("allnotes").onclick = () => {
  const panel = dialog("我的旁注");
  if (!doc.notes.length)
    panel.append(mk("p", "hint", "点任一段右侧空白就能写下想法。"));
  for (const n of doc.notes) {
    panel.append(
      action(
        Core.time(n.at) +
          "　" +
          (n.draft || n.messages[0]?.question || "编辑中"),
        () => {
          close();
          const b = doc.blocks.find((b) => b.id === n.block);
          if (b) {
            const line = b.lines?.find((l) => l.id === n.line);
            const i = doc.captions.findIndex((c) => c.start === n.at);
            jump(b, i >= 0 ? i : line?.source, line?.id);
          }
          edit(b, n);
        },
        "wide",
      ),
    );
  }
};
function exportMarkdown(folder = "") {
  const md = ["# " + doc.title, ""];
  const outline = doc.book && Paper.outline(doc);
  function figures(block, line) {
    for (const pic of doc.images || []) {
      if (pic.block !== block || (line && line !== pic.line)) continue;
      const title = pic.title.replace(/[\[\]<>\\]/g, "");
      if (md.at(-1)) md.push("");
      if (folder) {
        const base = folder + "/" + pic.asset;
        md.push(
          "![" + title + "](" + base + (pic.drawing ? ".png" : ".jpg") + ")",
          "",
        );
        if (pic.drawing) md.push("[查看原图](" + base + ".jpg)", "");
      } else md.push("**插图 · " + title + "**", "");
      if (pic.description) md.push("> " + pic.description, "");
      if (pic.uncertain) md.push("> 待核对 · " + pic.uncertain, "");
    }
  }
  figures(null);
  let chapter;
  for (const b of doc.blocks) {
    const [heading, ...lines] = NotebookEditor.markdown(b);
    if (b.lines) {
      if (chapter !== b.chapter) {
        chapter = b.chapter;
        md.push(
          "## " +
            outline.chapters.get(chapter) +
            " " +
            doc.book.chapters.find((c) => c.id === chapter).title,
          "",
        );
      }
      let list = false;
      for (const [i, line] of [heading, ...lines].entries()) {
        const item = /^(- |\d+\. )/.test(line);
        if (!(item && list) && md.at(-1)) md.push("");
        const number = outline.blocks.get(b.id).get(b.lines[i].id)?.number;
        // One level is reserved for the document title. Markdown stops at H6.
        md.push(
          number
            ? "#".repeat(Math.min(6, number.split(".").length + 1)) +
                " " +
                number +
                " " +
                line.replace(/^#{1,6} /, "")
            : line,
        );
        if (b.lines[i]) figures(b.id, b.lines[i].id);
        list = item;
      }
      md.push("");
    } else
      md.push(
        "## " + Core.time(b.start) + " " + heading,
        "",
        ...(lines.length ? lines : [raw(b)]).map((p) => "- " + p),
        "",
      );
    if (!b.lines) figures(b.id);
    if (b.formula) md.push("$$", b.formula, "$$", "");
    const spec = Diagrams.choose(b);
    if (spec)
      md.push(
        "**示意图 · " + Diagrams.title(spec, doc.language === "en-en") + "**",
        spec.labels.join(" → "),
        "",
      );
    if (b.plot)
      md.push(
        "**" + b.plot.title + "**",
        "",
        b.plot.x + " | " + b.plot.y,
        "---|---",
        ...b.plot.points.map((p) => p.join(" | ")),
        "",
      );
    if (b.plot?.compare)
      md.push(
        "**" + b.plot.compare.name + "**",
        "",
        b.plot.x + " | " + b.plot.y,
        "---|---",
        ...b.plot.compare.points.map((p) => p.join(" | ")),
        "",
      );
    for (const t of b.terms || [])
      if (t.pinned)
        md.push(
          "> " +
            t.word +
            " · " +
            [t.definition, t.condition, t.example, t.pitfall]
              .filter(Boolean)
              .join(" "),
          "",
        );
    for (const n of doc.notes.filter((n) => n.block === b.id)) {
      if (n.excerpt) md.push("> 选文　" + n.quote, "");
      for (const m of n.messages)
        md.push(
          "> 我　" + m.question,
          "",
          "> " + m.source + "　" + m.answer,
          "",
        );
      if (n.draft) md.push("> " + n.draft, "");
    }
  }
  md.push(
    "## 课堂字幕",
    "",
    ...doc.captions.map(
      (c) =>
        Core.time(c.start) +
        "　" +
        c.text +
        (c.translation?.text ? "  \n" + c.translation.text : "") +
        "\n",
    ),
  );
  return md.join("\n");
}
async function exportBundle() {
  const images = [...(doc.images || [])],
    folder = images.length ? "Notetaker-" + uid() : "";
  const payload = {
    id: doc.id,
    title: doc.title,
    text: exportMarkdown(folder),
    folder,
    images: [],
  };
  const en = doc.language === "en-en";
  for (const { asset, title, drawing } of images) {
    const item = { asset };
    if (drawing) {
      item.diagram = await Illustration.png(drawing, title, en);
      if (!item.diagram) throw Error("插图无法导出，请检查「" + title + "」。");
    }
    payload.images.push(item);
  }
  return payload;
}
$("export").onclick = async () => mac("export", await exportBundle());
async function init() {
  const info = await mac("boot");
  renderTheme(info.appearance);
  $("themeMenu").append(mk("div", "hint", "外观"), themeChoices());
  account = info.account;
  canSub = info.codex;
  Workspace.init(info);
  LiveCaptions.init(info.shelf?.captions);
  Pictures.init();
  Manuscript.init();
  let last = info.library[0];
  if (last) {
    try {
      const note = await mac("load", { id: last.id });
      display(note);
      return;
    } catch (e) {
      toast(e);
    }
  }
  display(example());
}
new ResizeObserver(() => {
  document.querySelector(".columnheads").style.paddingRight =
    $("scroll").offsetWidth - $("scroll").clientWidth + "px";
}).observe($("scroll"));
init();
