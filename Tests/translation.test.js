const { test } = require("node:test");
const assert = require("node:assert/strict");
const TranslationQueue = require("../Web/translation");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const delays = { fragment: 1, review: 10, commit: 4, fallback: 1, gap: 1 };
function make(options = {}) {
  const seen = [],
    calls = [],
    issues = [];
  const q = TranslationQueue.create({
    local: async ({ text }) => "本机" + text,
    remote: async (data) => {
      calls.push(data);
      return {
        lines: data.lines
          .map(({ id, text }) => ({ id, text: "定稿" + text }))
          .reverse(),
      };
    },
    show: (job, text, settled) =>
      seen.push({ index: job.index, text, settled }),
    report: (s) => issues.push(s),
    delay: delays,
    ...options,
  });
  const push = (
    text,
    final = false,
    index = 7,
    cloud = true,
    target = "zh-Hans",
  ) => q.push({ text, final, index, cloud, target, source: "en" });
  return { q, seen, calls, issues, push };
}
test("Repeated speech fragments coalesce and corrections use final caption IDs", async () => {
  const { q, seen, calls, push } = make();
  for (const text of ["T", "The", "The CPU"]) push(text);
  await wait(8);
  assert.deepEqual(
    seen.map((d) => d.text),
    ["本机The CPU"],
  );
  push("The CPU reads", true);
  push("Data", true, 8);
  q.end();
  await wait(24);
  assert.equal(calls.length, 1);
  assert.equal(q.busy(), false);
  assert.deepEqual(
    seen.slice(-2).map((x) => [x.index, x.text]),
    [
      [7, "定稿The CPU reads"],
      [8, "定稿Data"],
    ],
  );
});
test("A stale partial cannot replace a newer sentence, even while the model is running", async () => {
  const { q, seen, push } = make({
    local: async () => "",
    remote: async ({ lines }) => {
      await wait(18);
      return {
        lines: lines.map(({ id, text }) => ({ id, text: "remote " + text })),
      };
    },
  });
  push("speech first");
  await wait(7);
  push("speech final", true);
  push("next speech", false, 8);
  await wait(64);
  assert.ok(!seen.find((e) => e.text === "remote speech first"));
  assert.deepEqual(
    seen.map((e) => e.index),
    [7, 8],
  );
  assert.ok(!q.busy());
});
test("No installed dictionary falls through only when the selected provider allows it", async () => {
  const { q, seen, calls, issues, push } = make({ local: async () => "" });
  push("private words", true, 7, false);
  await wait(12);
  assert.equal(calls.length, 0);
  assert.equal(issues.length, 1);
  assert.equal(seen[0].text, "");
  q.dispose();
  const fallback = make({
    local: async () => {
      throw Error("unavailable");
    },
  });
  fallback.push("partial");
  await wait(16);
  assert.equal(fallback.seen[0].text, "定稿partial");
  fallback.push("whole sentence", true);
  await wait(20);
  assert.equal(fallback.seen.at(-1).text, "定稿whole sentence");
});
test("Language changes keep final translations separate and dispose aborts late updates", async () => {
  const { q, calls, seen, push } = make({ local: async () => "" });
  push("line 1", true);
  push("line 2", true, 8, true, "ja");
  await wait(30);
  assert.deepEqual(
    calls.map((t) => t.target),
    ["zh-Hans", "ja"],
  );
  push("line 3", true, 9);
  q.dispose();
  await wait(16);
  assert.equal(seen.length, 2);
});
test("Provider failures keep local finals and terminate the retry budget", async () => {
  let n = 0;
  const { q, seen, push } = make({
    remote: async () => {
      n++;
      throw Error("offline");
    },
    local: async ({ text }) => (text === "missing" ? "" : "local result"),
  });
  push("present", true);
  push("missing", true, 8);
  await wait(38);
  assert.ok(!q.busy());
  assert.equal(n, 2);
  assert.ok(seen.some((t) => t.text === "local result" && t.settled));
  assert.equal(seen.at(-1).text, "");
});
