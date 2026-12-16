"use strict";
const Core = (() => {
  function readJSON(text) {
    try {
      const start = text.indexOf("{"),
        end = text.lastIndexOf("}");
      if (start >= 0 && end > start)
        return JSON.parse(text.slice(start, end + 1));
    } catch {}
    throw Error("模型返回的格式有误。可重新整理，原话仍保留。");
  }
  const short = (v, n = 1500) =>
    typeof v === "string" ? v.trim().slice(0, n) : "";
  function outline(value) {
    const points = Array.isArray(value.points)
      ? value.points
          .map((p) => short(p))
          .filter(Boolean)
          .slice(0, 3)
      : [];
    if (!points.length) throw Error("没有收到有效要点");
    const terms = (Array.isArray(value.terms) ? value.terms : [])
      .filter((t) => t && short(t.word) && short(t.definition))
      .slice(0, 4)
      .map((t) => ({
        word: short(t.word, 64),
        definition: short(t.definition, 700),
        condition: short(t.condition, 420),
        example: short(t.example, 600),
        pitfall: short(t.pitfall, 400),
        formula: short(t.formula, 500),
      }));
    return {
      title: short(value.title, 90) || "课堂要点",
      points,
      terms,
      formula: short(value.formula, 800),
      graph: short(value.graph, 350),
      diagram: diagram(value.diagram),
    };
  }
  function diagram(value) {
    if (
      !value ||
      ![
        "inverting",
        "noninverting",
        "summing",
        "differential",
        "integrator",
        "differentiator",
        "activeLowpass",
        "divider",
        "rc",
        "series",
        "parallel",
        "piston",
        "forces",
        "incline",
        "spring",
        "process",
        "cycle",
        "feedback",
        "tree",
      ].includes(value.kind)
    )
      return null;
    const labels = (Array.isArray(value.labels) ? value.labels : [])
      .map((v) => short(v, 34))
      .slice(0, 4);
    if (
      ["process", "cycle", "feedback", "tree"].includes(value.kind) &&
      (labels.length < 3 || labels.some((x) => !x))
    )
      return null;
    const forces = (Array.isArray(value.forces) ? value.forces : [])
      .filter((f) => f && short(f.name) && Number.isFinite(f.angle))
      .slice(0, 6)
      .map((f) => ({ name: short(f.name, 15), angle: f.angle % 360 }));
    return {
      kind: value.kind,
      title: short(value.title, 65),
      labels,
      forces,
      direction: ["compress", "expand"].includes(value.direction)
        ? value.direction
        : "",
    };
  }
  function plot(value) {
    const points = value.points;
    if (
      !Array.isArray(points) ||
      points.length < 2 ||
      points.length > 120 ||
      !points.every(
        (p, i) =>
          Array.isArray(p) &&
          p.length === 2 &&
          p.every((x) => Number.isFinite(x) && Math.abs(x) < 1e15) &&
          (!i || p[0] > points[i - 1][0]),
      )
    )
      throw Error("曲线数据不足");
    return {
      title: short(value.title, 85),
      x: short(value.x, 32),
      y: short(value.y, 32),
      points,
      area: value.area === true,
      name: short(value.name, 12),
      compare: value.compare?.points ? comparison(value.compare, points) : null,
    };
  }
  function comparison(series, main) {
    const other = plot({ points: series.points, name: series.name });
    if (
      other.points.length !== main.length ||
      other.points.some((p, i) => p[0] !== main[i][0])
    )
      throw Error("两条曲线的横轴不一致");
    return { points: other.points, name: other.name };
  }
  function relevant(pages, query, maxChars = 1700) {
    const tokens = new Set(
      query.toLowerCase().match(/[a-z0-9]{3,}|[\u4e00-\u9fff]{1,2}/g) || [],
    );
    const ranked = pages
      .map((page) => {
        const lower = page.toLowerCase();
        return {
          page,
          score: [...tokens].reduce(
            (s, t) => s + (lower.includes(t) ? 1 : 0),
            0,
          ),
        };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    return ranked
      .map((x) => x.page.slice(0, Math.ceil(maxChars / ranked.length)))
      .join("\n");
  }
  function time(seconds) {
    const n = Math.floor(Math.max(0, seconds || 0)),
      pad = (v) => String(v).padStart(2, "0");
    return (
      (n >= 3600 ? pad(Math.floor(n / 3600)) + ":" : "") +
      pad(Math.floor(n / 60) % 60) +
      ":" +
      pad(n % 60)
    );
  }
  function nearest(blocks, at) {
    return blocks.findLast((b) => b.start <= at + 0.001) || blocks[0];
  }
  function subtitles(text) {
    const clock = (t) =>
      t
        .replace(",", ".")
        .split(":")
        .reduce((sum, s) => sum * 60 + Number(s), 0);
    const cues = [];
    for (const block of text.replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/)) {
      const lines = block.trim().split("\n");
      const i = lines.findIndex((l) => l.includes("-->"));
      if (i < 0) continue;
      const match = lines[i].match(
        /^\s*((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/,
      );
      if (!match) continue;
      const start = clock(match[1]),
        end = clock(match[2]);
      const words = lines
        .slice(i + 1)
        .join(" ")
        .replace(/<[^>]+>/g, "")
        .replaceAll("&amp;", "&")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .trim();
      if (words && Number.isFinite(start) && end > start && end < 1e7)
        cues.push({ start, end, text: words });
    }
    if (!cues.length || cues.length > 18000)
      throw Error("请使用带时间戳的 UTF-8 VTT 或 SRT 字幕，最多 18000 条。");
    return cues.sort((a, b) => a.start - b.start);
  }
  return {
    readJSON,
    outline,
    diagram,
    plot,
    relevant,
    time,
    nearest,
    subtitles,
  };
})();
if (typeof module !== "undefined") module.exports = Core;
