"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const Paper = require("../Web/paper.js");
const course = () => ({
  book: Paper.create(),
  captions: Array.from({ length: 16 }, (_, i) => ({
    text: "Line " + i,
    start: i * 4,
    end: i * 4 + 3,
  })),
  blocks: [],
  notes: [],
});
const add = (d, chapter, topic, md, extra = {}) =>
  Paper.apply(
    d,
    { updates: [{ chapter, topic, write: [{ md }], ...extra }] },
    d.book.cursor + 1,
  );
test("heading numbers follow generated structure, including moves and skipped levels", () => {
  const d = course();
  add(d, "Guide", "Schedule", "1. Submit by Friday");
  add(d, "Content", "32 位寻址", "### Registers");
  for (const md of ["### Memory", "### Bus", "##### Pins", "### Examples"])
    add(d, "Content", "32 位寻址", md);
  add(d, "Content", "3.3 V", "A paragraph");
  const [guide, cpu, voltage] = d.blocks;
  const numbers = (b) =>
    [...Paper.outline(d).blocks.get(b.id).values()].map((r) => r.number);
  const before = JSON.stringify(d);
  assert.deepEqual(numbers(guide), ["1.1", undefined]);
  assert.deepEqual(numbers(cpu), [
    "2.1",
    "2.1.1",
    "2.1.2",
    "2.1.3",
    "2.1.3.1",
    "2.1.4",
  ]);
  assert.deepEqual(numbers(voltage), ["2.2", undefined]);
  assert.equal(JSON.stringify(d), before);
  cpu.folded = [cpu.lines[3].id];
  Paper.apply(
    d,
    { updates: [], organize: [{ id: cpu.id, after: voltage.id }] },
    9,
  );
  assert.equal(numbers(cpu)[3], "2.2.3");
  assert.equal(numbers(voltage)[0], "2.1");
  const rows = Paper.outline(d).blocks.get(cpu.id);
  assert.equal(rows.get(cpu.lines[4].id).hidden, true);
  assert.equal(rows.get(cpu.lines[5].id).hidden, false);
  assert.equal(cpu.lines[0].md, "## 32 位寻址");
  assert.equal(voltage.title, "3.3 V");
});
test("repeated group names retain independent fold identities after review", () => {
  const d = course();
  for (const line of ["One", "Two", "Three", "Four"])
    add(d, "Class", "Topic", line);
  const b = d.blocks[0];
  const ids = b.lines.slice(1).map((l) => l.id);
  function group(title) {
    const groups = [
      { heading: "Example", lines: ids.slice(0, 2) },
      { heading: title, lines: ids.slice(2) },
    ];
    Paper.review(d, { topics: [{ id: b.id, groups }] }, Paper.reviewRequest(d));
  }
  group("Example");
  const second = b.lines[4].id;
  b.folded = [second];
  group("Example");
  assert.notEqual(b.lines[1].id, b.lines[4].id);
  group("Renamed");
  assert.equal(b.lines[4].id, second);
  assert.equal(Paper.outline(d).blocks.get(b.id).get(ids[3]).hidden, true);
});
test("caption windows grow one idea, do not define visible sections", () => {
  const d = course();
  add(d, "Course guide", "Assessment", "- Two tasks");
  const b = d.blocks[0],
    l = b.lines[1];
  Paper.apply(
    d,
    {
      forecast: ["Future heading"],
      updates: [
        { topic: b.id, write: [{ id: l.id, md: "- Two tasks due Monday" }] },
      ],
    },
    3,
  );
  assert.equal(d.blocks.length, 1);
  assert.equal(d.book.chapters.length, 1);
  assert.equal(d.book.cursor, 3);
  assert.equal(b.points.length, 1);
  assert.match(b.points[0], /Monday/);
  assert(!JSON.stringify(d.blocks).includes("Future"));
  assert(d.captions.slice(0, 3).every((c) => c.block === b.id));
  add(d, "Energy", "Work", "A force acts.");
  add(d, "Course guide", "Assessment", "Extra credit.");
  assert.equal(d.blocks.length, 2);
  assert.equal(d.captions[4].block, b.id);
  assert.equal(d.book.active, b.id);
  assert.equal(d.book.chapters.length, 2);
  const latest = Paper.recent(d);
  assert.equal(latest.block, b);
  assert.equal(latest.source, 4);
  assert.equal(latest.line.md, "Extra credit.");
  Paper.apply(d, { updates: [] }, 6);
  assert.equal(d.blocks.length, 2);
  assert.equal(d.captions[5].block, b.id);
  assert.deepEqual(Paper.recent(d), latest);
  const changes = Paper.apply(
    d,
    { updates: [{ topic: b.id, write: [{ md: "Extra credit." }] }] },
    7,
  );
  assert.equal(changes.size, 0);
  assert.deepEqual(Paper.recent(d), latest);
});
test("maps the entire lecture, honors source ranges and has no three-chapter cap", () => {
  const d = course();
  for (let i = 0; i < 5; i++) add(d, "Chapter " + i, "Topic " + i, "Line " + i);
  const b = d.blocks[0],
    m = d.blocks[2],
    x = d.blocks[1];
  assert.equal(d.book.chapters.length, 5);
  d.notes = [
    {
      id: "private",
      block: m.id,
      draft: "never-share-this",
      messages: [{ answer: "also-never-share" }],
      at: 8,
    },
  ];
  const request = JSON.stringify(Paper.context(d, 8));
  assert(request.includes("Topic 0") && request.includes("Topic 4"));
  assert(!request.includes("never-share"));
  Paper.apply(
    d,
    {
      organize: [
        { id: m.id, merge: b.id },
        {
          id: x.id,
          chapter: d.book.chapters.at(-1).id,
          title: "New placement",
        },
      ],
      updates: [],
    },
    6,
  );
  assert.equal(d.notes[0].block, b.id);
  assert.equal(d.captions[2].block, b.id);
  assert.equal(x.title, "New placement");
  assert.equal(d.book.chapters.length, 3);
  assert.equal(x.chapter, d.book.chapters.at(-1).id);
  assert(!d.blocks.includes(m));
});
test("user edits guide this lecture, conflicts have a source, a preview and a reversible choice", () => {
  const d = course();
  add(d, "Assessment", "Project", "- Submit in pairs");
  const b = d.blocks[0],
    l = b.lines[1],
    before = l.md;
  l.md = "- Submit alone?";
  Paper.touched(d, b, l, before);
  assert.match(JSON.stringify(Paper.context(d, 2)), /alone/);
  assert(!JSON.stringify(Paper.context(course(), 2)).includes("alone"));
  const revise = (md, verdict) =>
    Paper.apply(
      d,
      { updates: [{ topic: b.id, write: [{ id: l.id, md, verdict }] }] },
      d.book.cursor + 1,
    );
  revise("- Submit in pairs", "conflict");
  assert.equal(l.md, "- Submit alone?");
  assert.equal(l.suggestion.md, "- Submit in pairs");
  assert.equal(l.suggestion.source, 1);
  Paper.decide(d, b, l, false);
  assert(!l.suggestion);
  assert.match(l.md, /alone/);
  revise("- Submit as a pair", "conflict");
  Paper.decide(d, b, l, true);
  assert.match(l.md, /pair/);
  const saved = d.book.history.at(-1);
  Paper.restore(d, b, l, saved);
  assert.equal(l.md, "- Submit alone?");
  revise("- Submit alone? See the rubric.", "compatible");
  assert.match(l.md, /rubric/);
  assert(d.book.history.length > 1);
});
test("queued corrections and privacy survive a reload; edits win stale model responses", () => {
  const d = course();
  add(d, "Costs", "Fees", "Fee 15");
  const b = d.blocks[0],
    l = b.lines[1],
    request = Paper.context(d, 2);
  l.md = "Fee 17";
  Paper.touched(d, b, l, "Fee 15");
  Paper.apply(
    d,
    {
      updates: [
        {
          topic: b.id,
          write: [{ id: l.id, md: "Fee 18", verdict: "compatible" }],
        },
      ],
    },
    2,
    request,
  );
  assert.equal(l.md, "Fee 17");
  assert(JSON.parse(JSON.stringify(d)).blocks[0].lines[1].suggestion);
  assert.throws(() => Paper.apply(d, { updates: "wrong" }, 3));
  assert.equal(d.book.cursor, 2);
});
test("routing and consolidation retain provenance, cards and resumption after interruption", () => {
  const d = course();
  Paper.apply(
    d,
    {
      updates: [
        { at: 0, chapter: "S", topic: "Rules", write: [{ md: "Rules" }] },
        {
          at: 2,
          chapter: "T",
          topic: "Signals",
          write: [{ md: "A **voltage** change" }, { md: "- Another" }],
          terms: [{ word: "voltage", definition: "V" }],
        },
      ],
    },
    5,
  );
  const b = d.blocks[1];
  assert.equal(d.captions[1].block, d.blocks[0].id);
  assert.equal(d.captions[2].block, b.id);
  assert.equal(b.start, 8);
  assert.equal(b.terms.length, 1);
  b.terms[0].pinned = true;
  const doc = JSON.parse(JSON.stringify(d));
  add(doc, "T", "Signals", "More details");
  assert.equal(doc.blocks[1].terms[0].pinned, true);
  assert.equal(doc.book.cursor, 6);
  assert.equal(doc.book.chapters.length, 2);
});
test("a global review orders related ideas without dropping lines, predicts privately and routes earlier captions", () => {
  const d = course();
  add(d, "Work", "Timing", "First phase");
  add(d, "Work", "Timing", "Submission");
  add(d, "Work", "Timing", "Second phase");
  add(d, "Work", "Timing", "Validation");
  Paper.apply(d, { updates: [] }, 5);
  add(d, "Content", "Energy", "A vector quantity");
  const b = d.blocks[0],
    l = b.lines.map((x) => x.id);
  const edit = (groups) =>
    Paper.review(
      d,
      {
        forecast: ["Future"],
        topics: [{ id: b.id, groups }],
        routes: [{ from: 3, to: 5, topic: d.blocks[1].id }],
      },
      Paper.reviewRequest(d),
    );
  edit([{ lines: [l[2], l[3]] }]);
  assert.deepEqual(
    b.lines.map((x) => x.id),
    l,
  );
  assert.equal(d.captions[3].block, b.id);
  assert.equal(d.captions[3].line, l[4]);
  assert.equal(d.captions[4].block, d.blocks[1].id);
  edit([
    { heading: "Schedule", lines: [l[1], l[3]] },
    { heading: "Hand in", lines: [l[2], l[4]] },
  ]);
  assert.deepEqual(b.points, [
    "### Schedule",
    "First phase",
    "Second phase",
    "### Hand in",
    "Submission",
    "Validation",
  ]);
  assert.equal(d.book.cursor, 6);
  const before = Paper.reviewRequest(d);
  b.lines[2].md = "student revision";
  b.lines[2].user = true;
  Paper.review(d, { topics: [{ id: b.id, title: "Overwritten" }] }, before);
  assert.equal(b.title, "Timing");
  assert.equal(b.lines[2].md, "student revision");
});

test("a merge keeps annotation anchors, formatting and edit history, and refuses losing a figure", () => {
  const d = course();
  add(d, "Analysis", "Model", "Ideal components", { formula: "z=1" });
  add(d, "Analysis", "Limits", "Finite gain", { formula: "z=2" });
  const [a, b] = d.blocks;
  const merge = () =>
    Paper.apply(
      d,
      {
        updates: [],
        organize: [{ id: b.id, merge: a.id }],
      },
      d.book.cursor + 1,
    );
  merge();
  assert.equal(d.blocks.length, 2);
  a.formula = "";
  b.formulaEdited = true;
  const line = b.lines[0];
  line.node = { type: "heading", attrs: { line: b.id, level: 2 } };
  Paper.touched(d, b, line, "Before");
  d.notes.push({ block: b.id, line: b.id, draft: "private" });
  merge();
  assert.equal(d.blocks.length, 1);
  assert.equal(d.notes[0].block, a.id);
  assert(a.lines.includes(line));
  assert.equal(line.node.attrs.level, 3);
  assert.equal(d.book.edits[0].topic, a.id);
  assert.equal(a.formula, "z=2");
  assert(a.formulaEdited);
  assert(
    d.captions
      .slice(0, d.book.cursor)
      .every((c) => c.block === a.id && a.lines.some((l) => l.id === c.line)),
  );
});

test("a short final phase has its own heading and is never absorbed into the previous phase", () => {
  const d = course();
  for (const md of [
    "First learn C.",
    "Practise with a project.",
    "Later learn Python.",
  ])
    add(d, "Schedule", "Languages", md);
  const b = d.blocks[0],
    [, c, project, python] = b.lines;
  Paper.review(
    d,
    {
      topics: [
        {
          id: b.id,
          groups: [
            { heading: "First phase", lines: [c.id, project.id] },
            { heading: "Second phase", lines: [python.id] },
          ],
          combine: [
            { ids: [project.id, python.id], md: "Project and Python." },
          ],
        },
      ],
    },
    Paper.reviewRequest(d),
  );
  assert.deepEqual(b.points, [
    "### First phase",
    c.md,
    project.md,
    "### Second phase",
    python.md,
  ]);
});

test("roadmap compression keeps each original timestamp, rejects lost data and never consumes edited lines", () => {
  const d = course();
  for (const text of [
    "- First 3 weeks cover C.",
    "- Then learn memory.",
    "- Last 2 weeks cover Python.",
  ]) {
    add(d, "Syllabus", "Plan", text);
  }
  const topic = d.blocks[0];
  const [header, a, b, c] = topic.lines;
  const apply = (ids, md) =>
    Paper.review(
      d,
      { topics: [{ id: topic.id, combine: [{ ids, md }] }] },
      Paper.reviewRequest(d),
    );
  apply([a.id, b.id], "- C and memory for 30 weeks.");
  apply([a.id, b.id], "- C and memory.");
  assert.equal(topic.lines.length, 4);
  d.notes.push({ block: topic.id, line: b.id, draft: "private" });
  apply([a.id, b.id], "- C for 3 weeks, then memory.");
  assert.equal(topic.lines.length, 4);
  d.notes = [];
  c.user = true;
  apply([a.id, c.id], "- C for 3 weeks, Python for 2 weeks.");
  assert.equal(topic.lines.length, 4);
  apply([a.id, b.id], "- C for 3 weeks, then memory.");
  assert.deepEqual(topic.lines, [header, a, c]);
  assert.deepEqual(a.sources, [0, 1]);
  assert.equal(d.captions[0].line, a.id);
  assert.equal(d.captions[1].line, a.id);
  assert.equal(d.book.history.length, 2);
  assert(d.book.history.some((e) => e.md === b.md));
  assert.equal(d.blocks[0].points.length, 2);
});
