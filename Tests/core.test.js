"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const core = require("../Web/core.js");

test("Timed import preserves labels and handles SRT, VTT, Unicode, CRLF", () => {
  const srt =
    "1\r\n00:00:00,125 --> 00:00:01,550\r\nFirst line\r\nSecond line\r\n\r\n2\r\n00:00:03,000 --> 00:00:06,000\r\n测试\r\n";
  const vtt =
    "WEBVTT\n\n00:02.100 --> 00:03.200 align:left\n<v Ann>Time &amp; space</v>\n";
  assert.deepEqual(core.subtitles(srt), [
    { start: 0.125, end: 1.55, text: "First line Second line" },
    { start: 3, end: 6, text: "测试" },
  ]);
  assert.deepEqual(core.subtitles(vtt), [
    { start: 2.1, end: 3.2, text: "Time & space" },
  ]);
  assert.throws(() => core.subtitles("plain text"));
});
test("Annotation timeline chooses preceding anchor including zero and gaps", () => {
  const b = [{ start: 0 }, { start: 4 }, { start: 88 }];
  for (const [at, idx] of [
    [0, 0],
    [3.5, 0],
    [4, 1],
    [60, 1],
    [90, 2],
  ])
    assert.equal(core.nearest(b, at), b[idx]);
  assert.equal(core.time(3845.99), "01:04:05");
});
test("Model output validated; formulas retained as data", () => {
  const data = core.readJSON(
    'Result: {"title":"Gain","formula":"a^2","points":["gain r"],"terms":[null,{"word":"gain","definition":"ratio"}]}',
  );
  const b = core.outline(data);
  assert.equal(b.terms.length, 1);
  assert.equal(b.formula, "a^2");
  assert.throws(() => core.readJSON('<script>alert("oops")</script>'));
  assert.throws(() => core.outline({ points: [false] }));
});
test("Only finite ordered plot coordinates, never model-provided code", () => {
  const spec = core.plot({
    points: [
      [0, 2],
      [4, 14],
    ],
    area: true,
    program: "process.exit()",
  });
  assert.equal(spec.program, undefined);
  assert.equal(spec.area, true);
  for (const points of [
    [],
    [
      [1, 2],
      [1, 3],
    ],
    [
      [2, 1],
      [1, 2],
    ],
    [
      [2, "3"],
      [4, 5],
    ],
    [
      [1, 0],
      [2, Infinity],
    ],
  ])
    assert.throws(() => core.plot({ points }));
});
test("Slide selection favors the relevant passage and caps context", () => {
  const notes = core.relevant(
    ["[1] Start", "[2] voltage divider example", "[3] End"],
    "voltage divider",
  );
  assert.equal(notes, "[2] voltage divider example");
  assert.equal(core.relevant(["long ".repeat(5000)], "long", 300).length, 300);
});
test("Comparison charts use the same horizontal samples", () => {
  const p = {
    points: [
      [0, 0],
      [1, 1],
    ],
    name: "A",
    compare: {
      points: [
        [0, 0],
        [1, 2],
      ],
      name: "B",
    },
  };
  assert.equal(core.plot(p).compare.points[1][1], 2);
  p.compare.points[1][0] = 2;
  assert.throws(() => core.plot(p));
});
