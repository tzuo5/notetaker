"use strict";
// Both the local placement pass and the model pass point to stable paragraph
// IDs. Only the specified image is read, never a screenshot of the workspace.
const PictureData = (() => {
  const core = typeof module !== "undefined" ? require("./core.js") : Core;
  const str = (x, n = 120) =>
    typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, n) : "";
  const list = (x) => (Array.isArray(x) ? x : []);
  const limit = (x, min, max) => Math.min(max, Math.max(min, x));
  function drawing(v) {
    if (!v || typeof v !== "object") return null;
    if (v.kind === "architecture") {
      const data = {
        kind: v.kind,
        cpu: str(v.cpu, 18),
        inside: list(v.inside)
          .map((t) => str(t, 20))
          .filter(Boolean)
          .slice(0, 5),
        registerLink: ["both", "toALU", "toRegisters", "line"].includes(
          v.registerLink,
        )
          ? v.registerLink
          : "none",
        memory: str(v.memory, 26),
        cache: str(v.cache, 18),
        bus: str(v.bus, 18),
        layers: list(v.layers)
          .map((t) => str(t, 28))
          .filter(Boolean)
          .slice(0, 5),
        devices: list(v.devices)
          .filter((t) => t && typeof t === "object")
          .slice(0, 6)
          .map((t) => ({
            type: ["screen", "network", "keyboard", "disk", "unknown"].includes(
              t.type,
            )
              ? t.type
              : "other",
            label: str(t.label, 22),
          })),
      };
      return data.cpu &&
        (data.memory || data.devices.length || data.inside.length)
        ? data
        : null;
    }
    if (v.kind === "map") {
      const nodes = list(v.nodes)
        .slice(0, 16)
        .map((t) => {
          if (
            !t ||
            !str(t.label) ||
            !Number.isFinite(t.x) ||
            !Number.isFinite(t.y)
          )
            return null;
          return {
            label: str(t.label, 38),
            x: limit(t.x, 0, 100),
            y: limit(t.y, 0, 100),
            shape: ["circle", "diamond"].includes(t.shape) ? t.shape : "rect",
          };
        });
      if (nodes.length < 2 || nodes.includes(null)) return null;
      const edges = list(v.edges)
        .filter(
          (t) =>
            t &&
            Number.isInteger(t.from) &&
            Number.isInteger(t.to) &&
            nodes[t.from] &&
            nodes[t.to] &&
            t.from !== t.to,
        )
        .slice(0, 28)
        .map((t) => ({
          from: t.from,
          to: t.to,
          label: str(t.label, 20),
          style: ["arrow", "both", "uncertain"].includes(t.style)
            ? t.style
            : "line",
        }));
      return { kind: v.kind, nodes, edges };
    }
    return core.diagram(v);
  }
  function read(value) {
    if (!value || !str(value.title) || typeof value.redraw !== "boolean")
      throw Error("图片分析未完成，已保留原图。");
    const sketch = value.redraw ? drawing(value.drawing) : null;
    return {
      title: str(value.title, 80),
      description: str(value.description, 300),
      uncertain: str(value.uncertain, 160),
      drawing: sketch,
      incomplete: value.redraw && !sketch,
    };
  }
  const stop = new Set(
    "and the you that this from for with are its part our into this your what some other any how can one all not but first last when".split(
      " ",
    ),
  );
  function tokens(value) {
    const terms = new Set();
    for (const word of value
      .toLowerCase()
      .match(/[a-z][a-z\d+.-]+|[\u3400-\u9fff]+/g) || []) {
      if (stop.has(word)) continue;
      if (/[\u3400-\u9fff]/.test(word)) {
        for (let i = 0; i < word.length - 1; i++)
          terms.add(word.slice(i, i + 2));
      } else terms.add(word.replace(/[.-]+$/, ""));
    }
    terms.delete("");
    return terms;
  }
  function related(terms, text) {
    let score = 0;
    for (const w of tokens(text))
      if (terms.has(w)) score += w.length >= 4 ? 4 : 2;
    return score;
  }
  // The model may see a picture with no usable OCR matches (e.g. an English
  // graph in a Chinese outline). Re-score its translated caption locally.
  // Match paired axis terms, rather than grouping every plot mentioning time.
  function sharesTopic(query, label) {
    if (!query || !label) return false;
    const terms = tokens(query),
      topic = [...tokens(label)];
    const common = topic.filter((w) => terms.has(w));
    return (
      common.length >= 2 ||
      (topic.length === 1 && common.length === 1 && common[0].length >= 5)
    );
  }
  function lines(b) {
    return b.lines || (b.points || []).map((md) => ({ md, id: "" }));
  }
  function rank(d, query) {
    const terms = tokens(query);
    return d.blocks
      .map((b) => {
        const body = lines(b),
          labels = [b.diagram?.title, ...(b.diagram?.labels || [])].join(" ");
        const diagramScore = related(terms, labels);
        let best = 0,
          line = body.at(-1)?.id;
        for (const l of body) {
          if (/^#/.test(l.md)) continue;
          const score = related(terms, l.md);
          if (score > best) {
            best = score;
            line = l.id;
          }
        }
        const heading = related(
          terms,
          [b.title, ...(b.terms || []).map((t) => t.word)].join(" "),
        );
        const score =
          2 * heading +
          related(terms, body.map((l) => l.md).join(" ")) +
          diagramScore +
          related(terms, b.plot?.title || "");
        return { b, score, line, diagramScore };
      })
      .sort((a, b) => b.score - a.score);
  }
  function candidates(d, query, upload) {
    // OCR is local. Share only matching outline excerpts, never margin notes,
    // raw audio, other images, history or file metadata.
    const ranked = rank(d, query),
      top = ranked[0]?.score || 0;
    const matches = ranked
      .filter((t) => t.score >= Math.max(2, top * 0.25))
      .slice(0, 3);
    return {
      candidates: matches.map(({ b, line }) => {
        const all = lines(b);
        const start = Math.max(
          0,
          Math.min(all.findIndex((l) => l.id === line) - 16, all.length - 36),
        );
        return {
          block: b.id,
          title: str(b.title, 100),
          paragraphs: all
            .slice(start, start + 36)
            .map((l) => [l.id, str(l.md, 190)]),
          diagram: b.diagram
            ? [b.diagram.title, ...(b.diagram.labels || [])].map((x) =>
                str(x, 64),
              )
            : undefined,
          plot: b.plot ? str(b.plot.title, 80) : undefined,
          groups: list(d.images)
            .filter((p) => p !== upload && p.block === b.id && p.line)
            .map((p) => p.line)
            .filter((k, i, a) => a.indexOf(k) === i)
            .slice(0, 32),
        };
      }),
    };
  }
  function place(d, p, query, response = {}) {
    if (p.manual) return;
    const scored = rank(d, query);
    const chosen =
      scored.find((t) => t.b.id === response.block) ||
      (scored[0]?.score
        ? scored[0]
        : scored.find((t) => t.b.id === d.book?.active) || scored.at(-1));
    if (!chosen) {
      p.block = null;
      p.line = null;
      return;
    }
    const { b, line, diagramScore } = chosen;
    const pics = list(d.images).filter((v) => v !== p && v.block === b.id);
    const group =
      pics.find((v) => v.line && v.line === response.group) ||
      pics.find(
        (v) => v.line && !v.analyzing && sharesTopic(response.title, v.title),
      );
    const target = b.lines?.find((l) => l.id === response.line);
    p.block = b.id;
    p.line = group?.line || target?.id || line || null;
    p.joinDiagram =
      !!b.diagram &&
      (response.joinDiagram === true ||
        (typeof response.joinDiagram !== "boolean" && diagramScore > 0) ||
        sharesTopic(query, b.diagram.title));
    p.joinPlot =
      !!(b.graph || b.plot) &&
      (response.joinPlot === true || sharesTopic(query, b.plot?.title));
    if (p.joinDiagram || p.joinPlot) {
      const shared = pics.find(
        (v) => (p.joinDiagram && v.joinDiagram) || (p.joinPlot && v.joinPlot),
      );
      if (shared) p.line = shared.line;
    }
  }
  function validate(d) {
    for (const p of list(d.images)) {
      let b = d.blocks.find((t) => t.id === p.block);
      if (!b && d.blocks.length) {
        p.manual = false;
        place(d, p, [p.title, p.description].join(" "));
        b = d.blocks.find((t) => t.id === p.block);
      }
      if (b?.lines && !b.lines.some((l) => l.id === p.line))
        p.line = b.lines.at(-1)?.id || null;
    }
  }
  function move(d, p, block, line) {
    const b = d.blocks.find((t) => t.id === block);
    if (!b || (b.lines && !b.lines.some((l) => l.id === line))) return false;
    p.joinDiagram = p.block === block && p.joinDiagram;
    p.joinPlot = p.block === block && p.joinPlot;
    p.block = block;
    p.line = line || null;
    p.manual = true;
    return true;
  }
  return {
    drawing,
    read,
    rank,
    candidates,
    place,
    validate,
    move,
    sharesTopic,
  };
})();
if (typeof module !== "undefined") module.exports = PictureData;
