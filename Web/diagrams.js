"use strict";
// Only named shapes are accepted. Lecture data supplies text and vectors, never SVG markup.
const Diagrams = (() => {
  const titles = {
    inverting: ["反相放大器", "Inverting amplifier"],
    noninverting: ["同相放大器", "Non-inverting amplifier"],
    summing: ["反相求和电路", "Summing amplifier"],
    differential: ["差分放大器", "Differential amplifier"],
    integrator: ["运放积分器", "Op-amp integrator"],
    differentiator: ["运放微分器", "Op-amp differentiator"],
    activeLowpass: ["反相低通滤波器", "Active low-pass filter"],
    divider: ["电阻分压", "Voltage divider"],
    rc: ["RC 低通滤波", "RC low-pass filter"],
    series: ["串联电阻", "Series resistors"],
    parallel: ["并联电阻", "Parallel resistors"],
    piston: ["气缸与活塞", "Piston and cylinder"],
    forces: ["受力图", "Free-body diagram"],
    incline: ["斜面受力", "Forces on an incline"],
    spring: ["弹簧振子", "Mass and spring"],
    process: ["过程", "Process"],
    cycle: ["循环", "Cycle"],
    tree: ["概念关系", "Concept map"],
    feedback: ["反馈回路", "Feedback loop"],
  };
  const matches = [
    ["activeLowpass", /反相低通|有源低通|active low.pass/i],
    ["integrator", /积分器|运放积分|电容反馈实现.*积分|\bintegrator\b/i],
    ["differentiator", /微分放大器|微分器|\bdifferentiator\b/i],
    ["differential", /差分(运放|电路|放大)|differential (op.?amp|amplifier)/i],
    ["summing", /反相求和|求和放大器|summing amplifier/i],
    [
      "noninverting",
      /同相放大|非反相放大|non[\s-]?inverting (op.?amp|amplifier)/i,
    ],
    [
      "inverting",
      /反相放大|运算放大器.{0,5}反相|inverting (amplifier|op.?amp)/i,
    ],
    ["divider", /分压器|电阻分压|voltage divider/i],
    ["rc", /RC.?低通|RC low.pass/i],
    ["series", /电阻串联|串联电阻|resistors? in series|series resistors/i],
    [
      "parallel",
      /电阻并联|并联电阻|parallel resistors|resistors? in parallel/i,
    ],
    ["piston", /活塞|\bpiston\b/i],
    ["incline", /斜面受力|斜面上的|inclined plane/i],
    ["forces", /受力图|受力分析|隔离体图|free.body diagram/i],
    ["spring", /弹簧振子|弹簧振动|mass.spring|spring.mass/i],
  ];
  function choose(b, prior = []) {
    if (b.diagram) return Core.diagram(b.diagram);
    if (!b.points) return null;
    const text = [b.title, ...b.points].join(" ");
    const hit =
      matches.find(([, r]) => r.test(b.title)) ||
      matches.find(([, r]) => r.test(text));
    if (!hit || prior.slice(-3).some((p) => p === hit[0])) return null;
    const compress = /压缩|compress/i.test(text),
      expand = /膨胀|expan/i.test(text);
    return Core.diagram({
      kind: hit[0],
      direction: compress === expand ? "" : compress ? "compress" : "expand",
    });
  }
  function title(d, en) {
    return d.title || titles[d.kind][+en];
  }
  // Keep short identifiers and file names intact in bilingual flow diagrams.
  // Layout also runs in the background before the SVG has a text measurer.
  const widthOf = (s) =>
    Array.from(s).reduce(
      (n, ch) => n + (/^[\x20-\x7e]$/.test(ch) ? 0.6 : 1),
      0,
    );
  function labelLines(label, limit) {
    if (widthOf(label) <= limit) return [label];
    const chars = Array.from(label);
    let best = Infinity,
      lines = [label];
    for (let i = 1; i < chars.length; i++) {
      const a = chars.slice(0, i).join("").trimEnd();
      const b = chars.slice(i).join("").trimStart();
      if (!a || !b) continue;
      const inside =
        /[a-z0-9_+.-]/i.test(chars[i - 1]) && /[a-z0-9_+.-]/i.test(chars[i]);
      const score = Math.max(widthOf(a), widthOf(b)) + (inside ? limit : 0);
      if (score < best) {
        best = score;
        lines = [a, b];
      }
    }
    return lines;
  }
  function draw(d, en = false) {
    const ns = "http://www.w3.org/2000/svg";
    const accent = "var(--brand)",
      second = "var(--compare)",
      line = "currentColor",
      paper = "var(--surface)",
      soft = "var(--soft)",
      tint = "var(--tint)";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 560 228");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", title(d, en));
    function add(tag, attrs, text) {
      const el = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      if (text != null) el.textContent = text;
      svg.append(el);
      return el;
    }
    function path(d, stroke = line, fill = "none", w = 2, extra = {}) {
      return add("path", {
        d,
        stroke,
        fill,
        "stroke-width": w,
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
        ...extra,
      });
    }
    const wire = (x, y, u, v, color) =>
      path("M" + x + " " + y + "L" + u + " " + v, color);
    function text(x, y, name, color = line, size = 15, anchor = "middle") {
      return add(
        "text",
        {
          x,
          y,
          fill: color,
          "font-size": size,
          "text-anchor": anchor,
          "font-weight": 500,
        },
        name,
      );
    }
    const dot = (cx, cy, r = 3.6, fill = line) =>
      add("circle", { cx, cy, r, fill });
    const box = (x, y, width, height, fill = soft, stroke = line, rx = 6) =>
      add("rect", {
        x,
        y,
        width,
        height,
        fill,
        stroke,
        rx,
        "stroke-width": 1.8,
      });
    function arrow(x, y, u, v, color = accent) {
      const a = Math.atan2(v - y, u - x),
        c = Math.cos(a),
        s = Math.sin(a);
      path(
        "M" + x + " " + y + "L" + (u - 5 * c) + " " + (v - 5 * s),
        color,
        "none",
        2.5,
      );
      path(
        "M" +
          u +
          " " +
          v +
          "l" +
          (-10 * c + 4 * s) +
          " " +
          (-10 * s - 4 * c) +
          "l" +
          -8 * s +
          " " +
          8 * c +
          "Z",
        color,
        color,
        1,
      );
    }
    function ground(x, y) {
      wire(x, y, x, y + 9);
      [12, 8, 4].forEach((r, i) =>
        wire(x - r, y + 9 + i * 5, x + r, y + 9 + i * 5),
      );
    }
    function part(x, x2, y, label, cap = false, ink = line) {
      const mid = (x + x2) / 2,
        w = cap ? 6 : 30;
      wire(x, y, mid - w, y, ink);
      wire(mid + w, y, x2, y, ink);
      if (cap) {
        for (const sign of [-1, 1])
          wire(mid + w * sign, y - 15, mid + w * sign, y + 15, ink);
      } else
        path(
          "M" +
            (mid - 30) +
            " " +
            y +
            "l5 -9 10 18 10 -18 10 18 10 -18 10 18 5 -9",
          ink,
        );
      text(mid, y - 18, label, ink);
    }
    const k = d.kind;
    if (
      [
        "inverting",
        "noninverting",
        "differential",
        "summing",
        "integrator",
        "differentiator",
        "activeLowpass",
      ].includes(k)
    ) {
      const diff = k === "differential",
        non = k === "noninverting",
        sum = k === "summing",
        cap = k === "integrator",
        low = k === "activeLowpass";
      path("M291 75L417 143 291 211Z", line, soft);
      text(310, 121, "−", line, 21);
      text(310, 176, "+", line, 20);
      wire(220, 116, 291, 116);
      wire(417, 143, 498, 143);
      dot(451, 143);
      dot(498, 143);
      text(506, 148, "Vout", accent, 15, "start");
      const fy = low ? 76 : 45;
      path("M220 116V" + fy + "M451 143V" + fy, accent);
      part(220, 451, fy, cap ? "C" : diff ? "R₂" : "Rf", cap, accent);
      if (low) {
        path("M220 76V32M451 76V32", accent);
        part(220, 451, 32, "C", true, accent);
        dot(220, 76);
        dot(451, 76);
      }
      if (sum) {
        for (const [index, y] of [93, 144].entries()) {
          const suffix = index ? "₂" : "₁";
          part(78, 220, y, "R" + suffix);
          dot(78, y);
          text(61, y + 5, "V" + suffix, second);
        }
        wire(220, 93, 220, 144);
      } else {
        part(
          78,
          220,
          116,
          k === "differentiator" ? "C" : diff ? "R₁" : non ? "Rg" : "Rin",
          k === "differentiator",
        );
        if (non) ground(78, 116);
        else {
          dot(78, 116);
          text(59, 121, diff ? "V₁" : "Vin", second);
        }
      }
      dot(220, 116);
      if (diff) {
        part(78, 220, 170, "R₃");
        dot(78, 170);
        text(59, 175, "V₂", second);
        wire(220, 170, 291, 170);
        dot(220, 170);
        path("M220 170V180l-6 3 12 6 -12 6 6 3V201");
        text(195, 198, "R₄");
        ground(220, 201);
      } else if (non) {
        wire(78, 170, 291, 170);
        dot(78, 170);
        text(59, 175, "Vin", second);
      } else {
        wire(257, 170, 291, 170);
        ground(257, 170);
      }
    } else if (["rc", "divider", "series", "parallel"].includes(k)) {
      const par = k === "parallel",
        series = k === "series";
      if (par) {
        path("M79 116H146V73M146 116V165M474 116H406V73M406 116V165");
        part(146, 406, 73, "R₁");
        part(146, 406, 165, "R₂", false, accent);
        dot(146, 116);
        dot(406, 116);
      } else if (series) {
        part(79, 275, 116, "R₁");
        part(275, 474, 116, "R₂", false, accent);
        dot(275, 116);
      } else {
        part(79, 315, 72, k === "rc" ? "R" : "R₁");
        wire(315, 72, 474, 72);
        dot(315, 72);
        if (k === "rc") {
          path("M315 72V128 M291 128H339 M291 140H339 M315 140V179", accent);
          text(359, 140, "C", accent);
        } else {
          path(
            "M315 72V100l-10 5 20 10 -20 10 20 10 -20 10 20 10 -10 5V179",
            accent,
          );
          text(350, 137, "R₂", accent);
        }
        ground(315, 179);
      }
      const y = par || series ? 116 : 72;
      dot(79, y);
      dot(474, y);
      text(50, y + 5, par || series ? "A" : "Vin", second);
      text(504, y + 5, par || series ? "B" : "Vout", accent);
    } else if (k === "piston") {
      const compress = d.direction === "compress",
        moving = !!d.direction;
      const drawCylinder = (x, y) => {
        box(x + 3, y + 4, 144, 185 - y, tint, "none", 0);
        path("M" + x + " 40V190h150V40", line, "none", 5);
        box(x + 64, 15, 22, y - 14, soft, line, 2);
        box(x + 3, y - 5, 144, 17, paper, line, 2);
        for (let i = 0; i < 10; i++)
          dot(
            x + 19 + ((i * 31) % 112),
            y + 22 + ((i * 17) % (166 - y)),
            2.8,
            accent,
          );
        text(x + 75, 214, en ? "Gas" : "气体", accent);
      };
      if (moving) {
        drawCylinder(67, compress ? 64 : 123);
        drawCylinder(347, compress ? 123 : 64);
        arrow(240, 111, 322, 111);
        text(
          281,
          94,
          compress ? (en ? "Compression" : "压缩") : en ? "Expansion" : "膨胀",
          accent,
          14,
        );
        arrow(520, compress ? 64 : 123, 520, compress ? 123 : 64, second);
      } else {
        drawCylinder(205, 92);
        text(391, 104, en ? "Piston" : "活塞", accent, 15, "start");
        wire(355, 99, 384, 99, accent);
        text(169, 151, en ? "Cylinder" : "气缸", line, 15, "end");
        wire(177, 146, 204, 146);
      }
    } else if (k === "forces" || k === "incline") {
      const incline = k === "incline";
      const cx = 280,
        cy = 112;
      if (incline) path("M125 221L447 71V221Z", "var(--edge)", soft);
      else {
        wire(97, 148, 463, 148);
        for (let x = 105; x < 455; x += 15)
          wire(x, 149, x - 9, 159, "var(--edge)");
      }
      const block = box(cx - 42, cy - 36, 84, 72, tint, line, 4);
      if (incline) block.setAttribute("transform", "rotate(-25 280 112)");
      const vectors = d.forces?.length
        ? d.forces
        : [
            { name: "mg", angle: -90 },
            { name: "N", angle: incline ? 115 : 90 },
          ];
      for (const [i, f] of vectors.entries()) {
        const a = (f.angle * Math.PI) / 180,
          dx = Math.cos(a),
          dy = -Math.sin(a);
        const color = i % 2 ? second : accent;
        arrow(cx, cy, cx + 81 * dx, cy + 81 * dy, color);
        text(
          cx + 98 * dx,
          cy + 97 * dy + 5,
          f.name,
          color,
          16,
          Math.abs(dx) < 0.25 ? "middle" : dx < 0 ? "end" : "start",
        );
      }
      dot(cx, cy);
    } else if (k === "spring") {
      path("M85 50V179H480");
      for (let y = 58; y < 180; y += 14) wire(85, y - 8, 73, y, "var(--edge)");
      path(
        "M85 135H126l8 -19 16 38 16 -38 16 38 16 -38 16 38 16 -38 16 38 16 -38 16 38 16 -38 8 19H337",
      );
      box(337, 92, 90, 86, tint);
      text(382, 142, "m");
      text(211, 89, "k");
      arrow(382, 70, 300, 70);
      text(341, 54, "F = −kx", accent);
    } else {
      const labels = d.labels;
      function node(i, x, y, w = 116) {
        const label = labels[i];
        const color = i ? line : accent;
        box(
          x - w / 2,
          y - 25,
          w,
          50,
          i ? soft : tint,
          i ? "var(--edge)" : accent,
          9,
        );
        const size = widthOf(label) > 12 ? 12 : 14;
        const limit = Math.floor((w - 14) / size);
        const lines = labelLines(label, limit);
        lines.forEach((v, j) => {
          const el = text(
            x,
            y + 5 + (j - (lines.length - 1) / 2) * 17,
            v,
            color,
            size,
          );
          if (widthOf(v) > limit) {
            el.setAttribute("textLength", w - 13);
            el.setAttribute("lengthAdjust", "spacingAndGlyphs");
          }
        });
      }
      if (k === "tree") {
        node(0, 280, 46, 154);
        const count = labels.length - 1;
        for (let i = 0; i < count; i++) {
          const x = ((i + 0.5) * 560) / count;
          path("M280 71V106H" + x + "V119", accent);
          arrow(x, 119, x, 139);
          node(i + 1, x, 166, 155);
        }
      } else {
        const loop = k !== "process",
          feedback = k === "feedback";
        const count = labels.length - (feedback ? 1 : 0),
          step = 550 / count,
          w = step - 39,
          y = loop ? 73 : 114;
        const first = 5 + step / 2,
          last = first + (count - 1) * step;
        for (let i = 0; i < count; i++) {
          const x = first + i * step;
          node(i, x, y, w);
          if (i) arrow(x - step + w / 2 + 3, y, x - w / 2 - 4, y);
        }
        if (loop) {
          path("M" + last + " 98V175H" + first + "V124", second);
          arrow(first, 124, first, 102, second);
          if (feedback) node(count, 280, 175, 160);
        }
      }
    }
    return svg;
  }
  return { choose, draw, title, labelLines, kinds: Object.keys(titles) };
})();
if (typeof module !== "undefined") module.exports = Diagrams;
