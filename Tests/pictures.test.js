const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = require("../Web/picture-data.js");
const Paper = require("../Web/paper.js");

function note() {
  return {
    book: {
      ...Paper.create(),
      active: "s1",
      chapters: [
        { id: "c1", title: "Syllabus" },
        { id: "c2", title: "Lecture" },
      ],
    },
    slides: { name: "secret-source.pdf", pages: ["secret page"] },
    captions: [
      { start: 0, text: "secret transcript", line: "l2", block: "s2" },
    ],
    notes: [
      {
        block: "s2",
        line: "l2",
        quote: "secret note",
        draft: "private",
        messages: [],
      },
    ],
    images: [],
    blocks: [
      {
        id: "s1",
        chapter: "c1",
        title: "Policies",
        lines: [
          { id: "s1", md: "## Policies" },
          { id: "l1", md: "secret unrelated deadline" },
        ],
        terms: [],
      },
      {
        id: "s2",
        chapter: "c2",
        title: "Memory",
        terms: [],
        diagram: { kind: "process", labels: ["CPU", "cache", "RAM"] },
        lines: [
          { id: "s2", md: "## Memory" },
          { id: "l2", md: "The CPU keeps registers.", source: 0 },
          { id: "l3", md: "The bus connects RAM.", source: 0 },
        ],
      },
    ],
  };
}
test("Local image placement uses matching paragraphs, with an immediate fallback and no private payload", () => {
  const d = note(),
    p = { name: "secret photo.jpg", asset: "id" };
  d.images.push(p);
  data.place(d, p, "bus RAM");
  assert.deepEqual([p.block, p.line, p.joinDiagram], ["s2", "l3", true]);
  const message = data.candidates(d, "bus RAM");
  assert.deepEqual(
    message.candidates.map((x) => x.block),
    ["s2"],
  );
  assert.deepEqual(data.candidates(d, "bus RAM", p).candidates[0].groups, []);
  assert.deepEqual(message.candidates[0].groups, ["l3"]);
  assert.doesNotMatch(JSON.stringify(message), /secret|private/);
  assert.deepEqual(data.candidates(d, ""), { candidates: [] });
  data.place(d, p, "unrecognized");
  assert.equal(p.block, "s1");
  data.place(d, p, "bus", { block: "wrong-id", line: "l1" });
  assert.equal(p.line, "l3");
});
test("An image arriving before any text remains visible and a manual move survives late classification", () => {
  const d = note(),
    blocks = d.blocks,
    p = { asset: "id", title: "CPU registers" };
  d.blocks = [];
  d.images.push(p);
  data.place(d, p, "CPU");
  assert.equal(p.block, null);
  d.blocks = blocks;
  data.validate(d);
  assert.equal(p.line, "l2");
  assert.ok(!data.move(d, p, "s1", "foreign"));
  assert.ok(data.move(d, p, "s1", "l1"));
  data.place(d, p, "RAM", { block: "s2", line: "l3" });
  assert.equal(p.block, "s1");
  assert.equal(p.line, "l1");
  assert.ok(p.manual);
});
test("Picture and generated subfigure share a paragraph, even when the later analysis selects another one", () => {
  const d = note(),
    first = {},
    second = {};
  d.images = [first, second];
  data.place(d, first, "CPU RAM", {
    block: "s2",
    line: "l3",
    joinDiagram: true,
  });
  data.place(d, second, "cache", {
    block: "s2",
    line: "l2",
    joinDiagram: true,
  });
  assert.equal(second.line, "l3");
  data.move(d, second, "s2", "l2");
  data.validate(d);
  assert.equal(second.line, "l2");
});
test("A translated title joins a related plot even if an English slide had no Chinese OCR candidates", () => {
  const d = note(),
    first = {},
    second = {};
  const b = d.blocks[0];
  b.title = "位移与曲线下的面积";
  b.lines[1].md = "位移等于速度曲线与时间轴之间的有向面积。";
  b.plot = { title: "速度与时间的关系" };
  const title = "速度–时间图与位移";
  assert.deepEqual(
    data.candidates(d, "Velocity and displacement").candidates,
    [],
  );
  data.place(d, first, title, { title, joinPlot: false });
  assert.equal(first.block, b.id);
  assert.equal(first.joinPlot, true);
  d.images = [first];
  data.place(d, second, "时间和速度", {
    title: "速度与时间",
    line: "s1",
    block: "s1",
  });
  assert.equal(second.line, first.line);
  assert.ok(!data.sharesTopic("时间与质量", "速度与时间的关系"));
});
test("Redraws accept bounded drawing data only and never synthesize missing wire labels", () => {
  assert.equal(data.drawing({ kind: "svg", path: "malicious()" }), null);
  const arch = data.drawing({
    kind: "architecture",
    cpu: "CPU",
    inside: ["RAM", "ALU"],
    devices: [{ type: "unknown", label: "" }],
    script: "bad",
  });
  assert.deepEqual(arch.devices, [{ type: "unknown", label: "" }]);
  assert.ok(!("script" in arch));
  assert.equal(arch.registerLink, "none");
  const map = data.drawing({
    kind: "map",
    nodes: [
      { x: 0, y: 211, label: "a" },
      { x: 100, y: 87, label: "b" },
    ],
    edges: [
      { from: 0, to: 1, style: "both", onload: "bad" },
      { from: -1, to: 1 },
      { from: 1, to: 1 },
    ],
  });
  assert.equal(map.nodes[0].y, 100);
  assert.deepEqual(map.edges, [{ from: 0, to: 1, label: "", style: "both" }]);
  assert.equal(
    data.drawing({ kind: "map", nodes: [{ x: Infinity, y: 1, label: "bad" }] }),
    null,
  );
  assert.ok(
    data.read({ redraw: true, title: "unknown", drawing: { kind: "script" } })
      .incomplete,
  );
  const photo = data.read({
    redraw: false,
    title: "A typed slide",
    drawing: { kind: "piston" },
  });
  assert.equal(photo.drawing, null);
  assert.equal(photo.incomplete, false);
});
