"use strict";
// The stored values are the student's preferred sizes. Clamping for a smaller
// window, a folded transcript or a zoom change never writes those sizes back.
const Panes = (() => {
  const clamp = (v, min, max) => Math.round(Math.min(Math.max(v, min), max));
  const sizes = {};
  const limits = {};
  const axes = {
    side: ["clientX", 1],
    note: ["clientX", -1],
    caption: ["clientY", -1],
  };
  let active, savePreferences, lastWidth, frame;
  function adjust(key, min, max, defaultValue) {
    const value = clamp(sizes[key] ?? defaultValue, min, max);
    limits[key] = { min, max, value };
    const handle = $(key + "Split");
    handle.setAttribute("aria-valuemin", min);
    handle.setAttribute("aria-valuemax", max);
    handle.setAttribute("aria-valuenow", value);
    handle.setAttribute("aria-valuetext", value + " 像素");
    return value;
  }
  function layout() {
    const narrow = matchMedia("(max-width: 1010px)").matches;
    const w = $("desk").clientWidth;
    const side = adjust(
      "side",
      180,
      Math.min(440, narrow ? w - 90 : w - 720),
      narrow ? 235 : clamp(0.19 * w, 210, 264),
    );
    $("desk").style.setProperty("--side", side + "px");
    const page = $("page"),
      main = $("scroll");
    const full = page.clientWidth;
    // Allow a little more room for text at high zoom on the smallest Mac window.
    const minNotes = full < 730 ? 198 : 240;
    const notes = adjust(
      "note",
      minNotes,
      Math.max(
        minNotes,
        Math.min(
          Math.round(full * 0.55),
          full - Math.min(430, Math.round(full * 0.62)),
        ),
      ),
      full * (narrow ? 0.36 : 0.325),
    );
    const col = full - notes;
    page.style.setProperty("--col", col + "px");
    page.classList.toggle("compact-outline", col < 515);
    page.classList.toggle("tiny-outline", col < 423);
    page.classList.toggle("compact-margin", notes < 285);
    const folded = $("lines").hidden;
    const height = main.clientHeight;
    const max = Math.max(96, height - Math.min(200, Math.ceil(height * 0.46)));
    const captions = adjust(
      "caption",
      Math.min(117, max),
      max,
      clamp(innerHeight * 0.25, 144, 255),
    );
    const used = folded
      ? $("captions").querySelector(".strip").offsetHeight
      : captions;
    $("workpane").style.setProperty("--caption-height", used + "px");
    $("workpane").style.setProperty(
      "--picture-height",
      Math.max(176, height - used - 132) + "px",
    );
    $("captionSplit").hidden = folded;
    // The grid columns have one shared vertical offset. Re-anchor the margin
    // labels on wraps, including while the vertical divider is moving.
    if (lastWidth !== col || active) {
      lastWidth = col;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (doc?.book) for (const b of doc.blocks) Manuscript.align(b);
        if (mode && follow) latest();
        if (mode && captionFollow) latestCaption();
      });
    }
  }
  function update(key, value) {
    const { min, max } = limits[key];
    if (value == null) delete sizes[key];
    else sizes[key] = clamp(value, min, max);
    layout();
  }
  function saveSizes() {
    savePreferences("layout", { ...sizes }).catch(toast);
  }
  function bind(key) {
    const handle = $(key + "Split");
    const [axis, sign] = axes[key];
    handle.title =
      "拖动调整" + handle.getAttribute("aria-label") + "，双击恢复默认";
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || active) return;
      e.preventDefault();
      active = {
        mouse: e[axis],
        start: limits[key].value,
        key,
        id: e.pointerId,
      };
      handle.setPointerCapture(e.pointerId);
      document.body.dataset.resizing = key;
      $("sticker").hidden = true;
    });
    handle.addEventListener("pointermove", (e) => {
      if (active?.key !== key || active.id !== e.pointerId) return;
      update(key, active.start + sign * (e[axis] - active.mouse));
    });
    const end = () => {
      if (active?.key !== key) return;
      active = null;
      delete document.body.dataset.resizing;
      saveSizes();
    };
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
      handle.addEventListener(event, end);
    handle.ondblclick = () => {
      update(key, null);
      saveSizes();
    };
    handle.onkeydown = (e) => {
      const { min, max, value } = limits[key];
      const step = e.shiftKey ? 40 : 10;
      const moves =
        axis === "clientX"
          ? { ArrowLeft: -step, ArrowRight: step }
          : { ArrowUp: -step, ArrowDown: step };
      if (e.key in moves) update(key, value + sign * moves[e.key]);
      else if (e.key === "Home" || e.key === "End")
        update(key, e.key === "Home" ? min : max);
      else if (e.key === "Enter") update(key, null);
      else return;
      e.preventDefault();
      saveSizes();
    };
  }
  function init(prefs, save) {
    savePreferences = save;
    for (const k of Object.keys(axes)) {
      if (Number.isFinite(prefs?.[k])) sizes[k] = prefs[k];
      bind(k);
    }
    layout();
    const resize = new ResizeObserver(layout);
    for (const id of ["desk", "scroll", "page"]) resize.observe($(id));
    window.addEventListener("resize", layout);
  }
  return {
    init,
    layout,
    visibleHeight: () => $("scroll").clientHeight - $("captions").offsetHeight,
  };
})();
