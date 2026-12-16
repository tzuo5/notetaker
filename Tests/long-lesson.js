// Runs in the isolated test window. No live audio capture or calls to an AI provider.
async function checkLongLesson(id) {
  const assert = (condition, msg) => {
    if (!condition) throw new Error(msg);
  };
  assert(account.provider === "local", "Expected local test provider");
  const template = sample();
  const blocks = Array.from({ length: 360 }, (_, i) => ({
    ...(i % 20 === 0
      ? sample().blocks[i % 3]
      : {
          title: "课堂要点 " + i,
          points: ["速度的变化率是加速度。", "先规定正方向。"],
        }),
    id: "t" + i,
    start: i * 15,
  }));
  const captions = Array.from({ length: 1800 }, (_, i) => ({
    block: blocks[Math.floor(i / 5)].id,
    start: i * 3,
    end: i * 3 + 3,
    text: template.captions[i % template.captions.length].text,
  }));
  display({
    ...template,
    id,
    blocks,
    captions,
    duration: 5400,
    notes: [],
    audioSource: "application",
    audioLabel: "Demo Player",
  });
  await persist();
  display(sample());
  const start = performance.now();
  display(await mac("load", { id }));
  assert(
    $("scroll").scrollHeight > innerHeight &&
      $("lines").childElementCount === 1800,
    "Truncated lecture",
  );
  const reopen = performance.now() - start;
  $("line-1260").querySelector(".words").click();
  assert(
    $("row-t252").classList.contains("active") && selection.start === 3780,
    "Timestamp after one hour",
  );
  mode = "record";
  fromMac("status", { id, state: "正在录音", duration: 5400 });
  $("return").click();
  fromMac("signal", { id, value: "silent" });
  const before = $("lines").childElementCount;
  assert(
    before === 1800 && $("badge").textContent.includes("等待播放"),
    "Silence changed transcript",
  );
  const next = { id, start: 5460, end: 5464, text: "We can now continue." };
  const resumed = performance.now();
  fromMac("signal", { id, value: "sound" });
  fromMac("caption", { ...next, final: false });
  $("early").click();
  $("draft").value = "继续听课";
  $("draft").oninput();
  fromMac("caption", { ...next, final: true });
  const row = $("row-" + doc.blocks.at(-1).id);
  assert(
    $("lines").childElementCount === before + 1 && row,
    "Missing resumed caption",
  );
  assert(
    editor?.at === next.start && editor?.block === row.id.substring(4),
    "Incorrect note after pause",
  );
  const scroll = $("scroll");
  assert(
    scroll.scrollHeight - scroll.scrollTop <= scroll.clientHeight + 1,
    "Lost following",
  );
  const update = performance.now() - resumed;
  endEdit();
  fromMac("signal", { id, value: "silent" });
  assert(
    !doc.blocks.at(-1).open && mode === "record",
    "Pausing should finish an outline section and keep listening",
  );
  fromMac("done", { id, duration: 5466, error: "" });
  await persist();
  const saved = await mac("load", { id });
  assert(
    saved.notes.length === 1 && saved.captions.length === 1801,
    "Missing saved caption or note",
  );
  assert(
    saved.blocks.length === 361 &&
      saved.audioSource === "application" &&
      saved.duration === 5466 &&
      $("duration").textContent === "01:31:06",
    "Unexpected timeline",
  );
  return (
    "LONG LESSON OK · reopen " +
    Math.round(reopen) +
    " ms · resume " +
    Math.round(update) +
    " ms"
  );
}
