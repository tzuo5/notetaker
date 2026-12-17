"use strict";
// Diagrams are drawn from bounded values. Image descriptions are never parsed
// as HTML, SVG paths, CSS, file URLs or executable code.
const Illustration = (() => {
  const ns = "http://www.w3.org/2000/svg";
  function draw(raw, title, en = false) {
    const spec = PictureData.drawing(raw);
    if (!spec) return null;
    if (!["architecture", "map"].includes(spec.kind))
      return Diagrams.draw({ ...spec, title }, en);
    const svg = document.createElementNS(ns, "svg");
    const ink = "var(--text)",
      muted = "var(--sub)",
      accent = "var(--brand)",
      second = "var(--compare)",
      base = "var(--surface)",
      soft = "var(--soft)",
      warm = "var(--tint)",
      edge = "var(--edge)";
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", title);
    const add = (tag, attrs, value) => {
      const el = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      if (value != null) el.textContent = value;
      svg.append(el);
      return el;
    };
    function path(d, stroke = ink, fill = "none", w = 2, dash = "none") {
      return add("path", {
        d,
        stroke,
        fill,
        "stroke-width": w,
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
        "stroke-dasharray": dash,
      });
    }
    function rect(x, y, width, height, fill = soft, stroke = edge, rx = 9) {
      return add("rect", {
        x,
        y,
        width,
        height,
        fill,
        stroke,
        rx,
        "stroke-width": 1.6,
      });
    }
    const dot = (cx, cy, r = 3, fill = accent) =>
      add("circle", { cx, cy, r, fill });
    function label(
      x,
      y,
      value,
      fill = ink,
      size = 16,
      width = 120,
      weight = 500,
    ) {
      const units = (s) =>
        [...s].reduce((n, c) => n + (/[^\x00-\x7f]/.test(c) ? 1 : 0.6), 0);
      const lines = /^[A-Za-z0-9+_-]{1,12}$/.test(value)
        ? [value]
        : Diagrams.labelLines(value, width / size);
      const font = Math.min(
        size,
        ...lines.map((t) => width / Math.max(1, units(t))),
      );
      for (const [i, line] of lines.entries()) {
        add(
          "text",
          {
            x,
            y: y + (i - (lines.length - 1) / 2) * font * 1.1,
            fill,
            "font-size": font,
            "font-weight": weight,
            "text-anchor": "middle",
            "dominant-baseline": "central",
          },
          line,
        );
      }
    }
    function tip(x, y, theta, tone) {
      const c = Math.cos(theta),
        s = Math.sin(theta);
      path(
        "M" +
          x +
          " " +
          y +
          "l" +
          (-9 * c + 4 * s) +
          " " +
          (-9 * s - 4 * c) +
          "l" +
          -8 * s +
          " " +
          8 * c +
          "Z",
        tone,
        tone,
        1,
      );
    }
    if (spec.kind === "architecture") {
      const { cpu, inside, cache, memory, bus, devices, layers } = spec;
      const width = layers.length ? 730 : 505;
      const height = Math.max(
        10 + layers.length * 54,
        devices.length ? 324 : bus ? 222 : 207,
      );
      svg.setAttribute("viewBox", "0 0 " + width + " " + height);
      if (layers.length) {
        const first = 10;
        for (const [i, text] of layers.entries()) {
          const y = first + 54 * i,
            last = i === layers.length - 1;
          rect(536, y, 185, 50, last ? warm : soft, last ? accent : edge, 6);
          label(
            628.5,
            y + 25,
            text,
            last ? accent : ink,
            17,
            168,
            last ? 630 : 500,
          );
          if (last) {
            // Open fan shows a magnification of the hardware layer, not data flow.
            path(
              "M536 " + (y + 4) + "L492 105L536 " + (y + 46),
              accent,
              "none",
              1.7,
            );
          }
        }
      }
      rect(10, 10, 206, 167, base, accent, 12);
      label(113, 32, cpu, accent, 19, 182, 670);
      const registers = inside.find((t) => /reg|寄存器/i.test(t)),
        alu = inside.find((t) => /alu|算术逻辑/i.test(t)),
        counter = inside.find((t) =>
          /PC\b|program counter|程序计数器/i.test(t),
        );
      if (registers && alu && inside.length === (counter ? 3 : 2)) {
        label(66, 59, registers, ink, 15, 90, 600);
        rect(24, 75, 84, 85, soft, edge, 5);
        for (let i = 1; i < 5; i++)
          path("M24 " + (75 + i * 17) + "h84", edge, "none", 1.3);
        rect(146, 54, 56, 60, soft, edge, 5);
        label(174, 84, alu, ink, 15, 46, 620);
        if (counter) {
          rect(146, 128, 56, 33, soft, edge, 5);
          label(174, 144, counter, ink, 15, 46, 620);
        }
        if (spec.registerLink !== "none") {
          const toALU = ["both", "toALU"].includes(spec.registerLink),
            toReg = ["both", "toRegisters"].includes(spec.registerLink);
          const y1 = toALU && toReg ? 83 : 91,
            y2 = toALU && toReg ? 99 : 91;
          path("M113 " + y1 + "H141", ink);
          if (toALU) tip(141, y1, 0, ink);
          if (toReg) {
            path("M113 " + y2 + "H141", ink);
            tip(113, y2, Math.PI, ink);
          }
        }
      } else if (inside.length) {
        const rows = inside.length > 3 ? 3 : 2;
        const cells = inside.length === 1 ? 1 : 2;
        const h = (114 - (rows - 1) * 7) / rows;
        for (let i = 0; i < inside.length; i++) {
          const n = inside.length;
          const wide = n % 2 === 1 && i === n - 1;
          const x = 22 + 95 * (i % 2),
            y = 51 + Math.floor(i / 2) * (h + 7),
            w = wide || cells === 1 ? 182 : 87;
          rect(x, y, w, h, soft, edge, 6);
          label(x + w / 2, y + h / 2, inside[i], ink, 15, w - 8, 550);
        }
      }
      const y = 104;
      if (memory || cache || devices.length || bus)
        path("M216 104H" + (cache ? 267 : memory ? 365 : 245), accent);
      if (cache) {
        path("M266 104 L346 65 V143Z", second, "var(--soft)", 2);
        for (let i = 0; i < 3; i++)
          path(
            "M" + (316 + i * 10) + " " + (81 - i * 5) + "v" + (46 + 10 * i),
            second,
            "none",
            1.25,
          );
        label(307, 45, cache, second, 16, 110, 620);
        if (memory) path("M346 104H365", accent);
      }
      if (memory) {
        rect(365, 58, 113, 92, warm, accent);
        label(421.5, y, memory, accent, 17, 98, 620);
      }
      if (devices.length || bus) {
        dot(243, y);
        path("M243 104V210", accent);
        label(303, 185, bus, accent, 16, 104, 600);
        const step = 490 / Math.max(devices.length, 1);
        const first = 6 + step / 2,
          last = first + (devices.length - 1) * step;
        if (devices.length)
          path(
            "M" + Math.min(first, 243) + " 210H" + Math.max(243, last),
            accent,
          );
        for (const [i, device] of devices.entries()) {
          const x = first + i * step,
            unknown = device.type === "unknown" || !device.label;
          dot(x, 210, 2.8);
          path(
            "M" + x + " 210V236",
            unknown ? muted : accent,
            "none",
            2,
            unknown ? "4 4" : "none",
          );
          const tone = unknown ? muted : ink;
          if (device.type === "screen") {
            rect(x - 23, 236, 46, 30, soft, tone, 4);
            path("M" + x + " 266v7m-12 0h24", tone);
          } else if (device.type === "network") {
            dot(x, 254, 18, soft).setAttribute("stroke", tone);
            add("ellipse", {
              cx: x,
              cy: 254,
              rx: 8,
              ry: 18,
              fill: "none",
              stroke: tone,
              "stroke-width": 1.55,
            });
            path("M" + (x - 16) + " 247h32m-32 14h32", tone, "none", 1.5);
          } else if (device.type === "disk") {
            path("M" + (x - 21) + " 244v20a21 8 0 0 0 42 0v-20", tone, soft);
            add("ellipse", {
              cx: x,
              cy: 244,
              rx: 21,
              ry: 8,
              stroke: tone,
              fill: base,
              "stroke-width": 2,
            });
            path("M" + (x - 21) + " 254a21 8 0 0 0 42 0", tone, "none", 1.6);
          } else if (unknown) {
            label(x, 255, "?", muted, 21, 32, 620);
          } else {
            rect(x - 24, 237, 48, 32, soft, tone, 5);
            if (device.type === "keyboard") {
              for (let j = 0; j < 5; j++)
                for (let k = 0; k < 2; k++)
                  dot(x - 16 + j * 8, 245 + 7 * k, 1.6, tone);
              path("M" + (x - 12) + " 261h24", tone);
            }
          }
          label(
            x,
            295,
            device.label || (en ? "Check" : "待核对"),
            tone,
            16,
            step - 6,
          );
        }
      }
    } else {
      // Resolve overlaps on a small grid without changing the connection list.
      const W = 760,
        H = spec.nodes.length > 9 ? 560 : 400;
      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      const nodes = [];
      for (const n of spec.nodes) {
        const w = n.shape === "circle" ? 88 : n.shape === "diamond" ? 142 : 136;
        const h = n.shape === "rect" ? 62 : 88;
        const tx = 80 + (n.x * (W - 160)) / 100,
          ty = 54 + (n.y * (H - 108)) / 100;
        let best;
        for (let x = 80; x <= W - 80; x += 10)
          for (let y = 54; y <= H - 54; y += 8) {
            const cost =
              (x - tx) ** 2 +
              (y - ty) ** 2 +
              nodes.filter(
                (m) =>
                  Math.abs(m.x - x) < (m.w + w) / 2 + 12 &&
                  Math.abs(m.y - y) < (m.h + h) / 2 + 15,
              ).length *
                1e6;
            if (!best || cost < best.cost) best = { x, y, cost };
          }
        nodes.push({ ...n, ...best, w, h });
      }
      function rim(a, b) {
        const dx = b.x - a.x,
          dy = b.y - a.y;
        const u = Math.abs((2 * dx) / a.w),
          v = Math.abs((2 * dy) / a.h);
        const divisor =
          a.shape === "rect"
            ? Math.max(u, v)
            : a.shape === "diamond"
              ? u + v
              : Math.hypot(u, v);
        return [a.x + dx / (divisor || 1), a.y + dy / (divisor || 1)];
      }
      for (const e of spec.edges) {
        const a = nodes[e.from],
          b = nodes[e.to],
          p = rim(a, b),
          q = rim(b, a),
          angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
        path(
          "M" + p.join(" ") + "L" + q.join(" "),
          muted,
          "none",
          2,
          e.style === "uncertain" ? "4 5" : "none",
        );
        if (e.style === "arrow" || e.style === "both") tip(...q, angle, muted);
        if (e.style === "both") tip(...p, angle + Math.PI, muted);
        if (e.label) {
          const x = (p[0] + q[0]) / 2,
            y = (p[1] + q[1]) / 2;
          const w = Math.min(120, e.label.length * 14 + 14);
          rect(x - w / 2, y - 14, w, 28, base, base);
          label(x, y, e.label, muted, 13, w - 6);
        }
      }
      for (const [i, n] of nodes.entries()) {
        const { x, y, w, h } = n,
          tone = i ? second : accent,
          fill = i ? soft : warm;
        if (n.shape === "circle")
          add("circle", {
            cx: x,
            cy: y,
            r: w / 2,
            fill,
            stroke: tone,
            "stroke-width": 1.7,
          });
        else if (n.shape === "diamond")
          path(
            "M" +
              x +
              " " +
              (y - h / 2) +
              "l" +
              w / 2 +
              " " +
              h / 2 +
              "l" +
              -w / 2 +
              " " +
              h / 2 +
              "l" +
              -w / 2 +
              " " +
              -h / 2 +
              "Z",
            tone,
            fill,
          );
        else rect(x - w / 2, y - h / 2, w, h, fill, tone);
        label(
          x,
          y,
          n.label,
          ink,
          16,
          n.shape === "diamond" ? w * 0.62 : w - 16,
        );
      }
    }
    return svg;
  }
  // Recreate from the bounded spec. Never serialize editable markup, nor
  // export a fragment whose colors depend on the app or the current theme.
  async function png(raw, title, en) {
    const svg = draw(raw, title, en);
    if (!svg) return null;
    const { width, height } = svg.viewBox.baseVal;
    const canvas = document.createElement("canvas");
    canvas.width = width * 3;
    canvas.height = height * 3;
    svg.setAttribute("width", canvas.width);
    svg.setAttribute("height", canvas.height);
    svg.setAttribute("font-family", "-apple-system, PingFang SC, sans-serif");
    const palette = {
      text: "#3c3a35",
      sub: "#6c6960",
      brand: "#aa492b",
      compare: "#4966a1",
      surface: "#fffefa",
      soft: "#f1efe8",
      tint: "#f7eade",
      edge: "#cbc9bf",
    };
    for (const n of svg.querySelectorAll("[fill],[stroke]")) {
      for (const attr of ["fill", "stroke"]) {
        const value = n.getAttribute(attr);
        const key =
          value === "currentColor"
            ? "text"
            : value?.match(/^var\(--(\w+)\)$/)?.[1];
        if (key && palette[key]) n.setAttribute(attr, palette[key]);
      }
    }
    const img = new Image();
    img.src =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = palette.surface;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const result = canvas.toDataURL("image/png").split(",")[1];
    canvas.width = canvas.height = 0;
    return result;
  }
  return { draw, png };
})();
