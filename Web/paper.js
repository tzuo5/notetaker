"use strict";
// A lecture has two indexes. Captions are append-only in recording order. The
// editable chapter/topic/line tree has permanent IDs and may change order.
const Paper = (() => {
  const core = typeof module !== "undefined" ? require("./core.js") : Core;
  const str = (s, n = 1500) =>
    typeof s === "string" ? s.trim().slice(0, n) : "";
  const list = (a) =>
    Array.isArray(a)
      ? a.filter((x) => x && typeof x === "object" && !Array.isArray(x))
      : [];
  const equal = (a, b) =>
    !!a &&
    !!b &&
    a
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s#*]/g, "") ===
      b
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[\s#*]/g, "");
  const title = (s) => str(s, 128).replace(/^#{1,6}\s*/, "");
  const next = (d, prefix) => prefix + ++d.book.serial;
  const create = () => ({
    version: 1,
    serial: 0,
    cursor: 0,
    chapters: [],
    forecast: [],
    edits: [],
    history: [],
  });
  function headingLevel(line) {
    if (line.node && line.node.type !== "heading") return 0;
    return line.md.match(/^(#{1,6})\s+/)?.[1].length || 0;
  }
  // Derive both numbering and fold boundaries from the same hierarchy. Never
  // serialize numbers into editable text, caption anchors or the model prompt.
  function outline(d) {
    const chapters = new Map(),
      blocks = new Map();
    for (const [index, c] of d.book.chapters.entries()) {
      const root = { number: String(index + 1), count: 0 };
      chapters.set(c.id, root.number);
      for (const b of d.blocks) {
        if (b.chapter !== c.id) continue;
        const rows = new Map(),
          stack = [],
          folded = new Set(b.folded);
        blocks.set(b.id, rows);
        for (const line of b.lines) {
          const level = headingLevel(line);
          // A skipped Markdown level attaches to the nearest actual parent.
          if (level)
            while (stack.length && stack.at(-1).level >= level) stack.pop();
          const info = {
            parents: stack.map((p) => p.id),
            hidden: stack.some((p) => folded.has(p.id)),
            closed: !!level && folded.has(line.id),
          };
          if (level) {
            const parent = stack.at(-1) || root;
            info.number = parent.number + "." + ++parent.count;
            stack.push({ id: line.id, level, number: info.number, count: 0 });
          }
          rows.set(line.id, info);
        }
      }
    }
    return { chapters, blocks };
  }
  function sync(b) {
    const heading = b.lines[0]?.md.match(/^#{1,6}\s+(.*)/);
    b.title = heading ? heading[1] : "";
    b.points = b.lines.slice(heading ? 1 : 0).map((l) => l.md);
    if (b.folded?.length)
      b.folded = b.folded.filter((id) =>
        b.lines.some((l) => l.id === id && headingLevel(l)),
      );
  }
  function heading(d, value, createIfMissing = true) {
    const chapters = d.book.chapters,
      name = title(value);
    let ch = chapters.find((c) => c.id === name || equal(c.title, name));
    if (!ch && createIfMissing && name && !/^c\d+$/.test(name)) {
      ch = { id: next(d, "c"), title: name };
      chapters.push(ch);
    }
    return ch;
  }
  function remember(d, b, line, reason) {
    const log = d.book.history;
    log.push({
      topic: b?.id,
      line: line.id,
      md: line.md,
      node: line.node,
      source: line.source,
      sources: line.sources,
      reason,
      time: Date.now(),
    });
    if (log.length > 180) log.splice(0, log.length - 180);
  }
  // No right-margin drafts, replies or selected text are part of model context.
  function touched(d, b, line, before) {
    line.user = true;
    delete line.suggestion;
    const edits = d.book.edits;
    const prior = edits.find((e) => e.id === line.id);
    d.book.edits = edits.filter((e) => e !== prior).slice(-7);
    const old =
      prior && Date.now() - prior.time < 60000 ? prior.before : before;
    d.book.edits.push({
      id: line.id,
      topic: b?.id,
      before: str(old, 420),
      after: str(line.md, 420),
      time: Date.now(),
    });
  }
  function replace(d, b, line, md, source, reason) {
    if (!md || md === line.md) return;
    remember(d, b, line, reason);
    if (line.node) line.priorNode = line.node;
    delete line.node;
    line.md = md;
    if (Number.isInteger(source) && source !== line.source) {
      line.sources = [
        ...new Set([...(line.sources || []), line.source, source]),
      ].filter(Number.isInteger);
      line.source = source;
    }
    delete line.suggestion;
    sync(b);
  }
  function decide(d, b, line, accept) {
    const suggestion = line.suggestion;
    if (!suggestion) return;
    const before = line.md;
    if (accept)
      replace(d, b, line, suggestion.md, suggestion.source, "采纳替换");
    else line.kept = suggestion.md;
    touched(d, b, line, accept ? before : suggestion.md);
  }
  function restore(d, b, line, entry) {
    if (!entry || entry.line !== line.id) return;
    const before = line.md;
    remember(d, b, line, "恢复前");
    line.md = entry.md;
    line.source = entry.source;
    line.sources = entry.sources;
    line.node = entry.node;
    delete line.priorNode;
    touched(d, b, line, before);
    sync(b);
  }
  function present(d, b, line, md, source, write, request) {
    if (!md || md === line.md || line.kept === md) return;
    const old = request?.outline
      ?.flatMap((c) => c.topics)
      .flatMap((t) => t.lines)
      .find((l) => l.id === line.id);
    const stale = old && old.md !== line.md;
    const conflict =
      write.verdict === "conflict" ||
      (line.user && write.verdict !== "compatible");
    if (stale || conflict || line.suggestion) {
      if (line.kept !== md && !line.suggestion)
        line.suggestion = { md, source, reason: str(write.reason, 280) };
      return;
    }
    replace(d, b, line, md, source, "课堂补充");
  }
  function forecast(items) {
    return (Array.isArray(items) ? items : [])
      .map((x) => str(x, 160))
      .filter(Boolean)
      .slice(0, 24);
  }
  function planRequest(d) {
    const n = d.captions.length;
    // Keep the entire timeline represented, even for unusually long imports.
    const stride = Math.max(1, Math.ceil(n / 780));
    return {
      timeline: d.captions.flatMap((c, i) =>
        i % stride
          ? []
          : [
              [
                i,
                str(c.text, Math.max(34, Math.floor(27500 / Math.min(n, 780)))),
              ],
            ],
      ),
    };
  }
  function context(d, end) {
    const { book, captions } = d;
    const batch = captions.slice(book.cursor, end);
    const transcript = batch.map((c, i) => [book.cursor + i, c.text]);
    const recent = captions
      .slice(Math.max(0, book.cursor - 3), book.cursor)
      .map((c) => c.text)
      .join(" ")
      .slice(-650);
    const query = batch.map((c) => c.text).join(" ");
    const outline = book.chapters.map((ch) => ({
      id: ch.id,
      title: ch.title,
      user: ch.user || undefined,
      topics: d.blocks
        .filter((b) => b.chapter === ch.id)
        .map((b) => ({
          id: b.id,
          title: b.title,
          formula: b.formula || undefined,
          terms: b.terms?.length ? b.terms.map((t) => t.word) : undefined,
          diagram: b.diagram?.kind || undefined,
          lines: b.lines.map((l) => ({
            id: l.id,
            md: l.md,
            user: l.user || undefined,
            review: l.suggestion ? true : undefined,
            autoHeading: l.autoHeading || undefined,
          })),
        })),
    }));
    const r = {
      outline,
      active: book.active,
      forecast: book.forecast,
      edits: book.edits.map(({ id, topic, before, after }) => ({
        id,
        topic,
        before,
        after,
      })),
      recent,
      transcript,
      slides: core.relevant(d.slides?.pages || [], query),
      duration: Math.floor(batch.at(-1)?.end || 0),
    };
    // Always retain all topic titles. Prefer recently updated and related lines
    // when an unusually long document no longer fits in one inference request.
    const size = () => new TextEncoder().encode(JSON.stringify(r)).length;
    if (size() > 72000) {
      const tokens = new Set(
        query.toLowerCase().match(/[a-z0-9]{3,}|[\u4e00-\u9fff]{1,2}/g) || [],
      );
      const topics = outline.flatMap((c) => c.topics);
      const score = (t) =>
        t.id === book.active
          ? Infinity
          : (t.lines.some((l) => l.user) ? 50 : 0) +
            (
              JSON.stringify(t)
                .toLowerCase()
                .match(/[a-z0-9]{3,}|[\u4e00-\u9fff]{1,2}/g) || []
            ).filter((w) => tokens.has(w)).length;
      const sorted = topics
        .map((t) => [score(t), t])
        .sort((a, b) => a[0] - b[0]);
      for (const [, t] of sorted) {
        if (size() < 62000) break;
        t.lines = t.lines.filter((l) => l.user).slice(-4);
        delete t.terms;
      }
    }
    return r;
  }
  function fold(d, b, other) {
    if (!b || !other || b === other) return;
    // A topic can currently display one diagram, one plot and one display
    // equation. A merge must never discard a distinct figure or a manual edit.
    if (
      ["diagram", "graph", "plot", "formula"].some(
        (k) =>
          b[k] && other[k] && JSON.stringify(b[k]) !== JSON.stringify(other[k]),
      )
    )
      return;
    // Keep line IDs and source links. A manually named heading becomes a subheading.
    const first = b.lines[0];
    const retain =
      first.user ||
      first.suggestion ||
      d.notes.some(
        (n) => n.block === b.id && (n.anchor || n.line === first.id),
      );
    if (retain && b.title && !first.suggestion) {
      first.md = "### " + b.title;
      if (first.node?.type === "heading") {
        first.node = {
          ...first.node,
          attrs: { ...first.node.attrs, level: 3 },
        };
      }
    }
    other.lines.push(...b.lines.slice(retain ? 0 : 1));
    if (b.folded?.length) other.folded = [...(other.folded || []), ...b.folded];
    for (const c of d.captions)
      if (c.block === b.id) {
        c.block = other.id;
        if (c.line === first.id && !retain) c.line = other.id;
      }
    for (const n of d.notes) if (n.block === b.id) n.block = other.id;
    for (const image of d.images || []) {
      if (image.block !== b.id) continue;
      image.block = other.id;
      if (image.line === first.id && !retain) image.line = other.id;
    }
    for (const h of d.book.history) if (h.topic === b.id) h.topic = other.id;
    for (const e of d.book.edits) if (e.topic === b.id) e.topic = other.id;
    if (d.book.active === b.id) d.book.active = other.id;
    for (const k of ["diagram", "graph", "plot", "formula", "formulaEdited"])
      if (!other[k] && b[k]) other[k] = b[k];
    for (const t of b.terms || [])
      if (!other.terms.some((o) => equal(o.word, t.word))) other.terms.push(t);
    d.blocks.splice(d.blocks.indexOf(b), 1);
    sync(other);
  }
  function organize(d, rules) {
    for (const r of list(rules)) {
      const b = d.blocks.find((b) => b.id === r.id);
      if (!b) {
        const ch = d.book.chapters.find((c) => c.id === r.id);
        if (!ch) continue;
        const into = d.book.chapters.find((c) => c.id === r.merge);
        if (into && !ch.user && into !== ch) {
          for (const t of d.blocks)
            if (t.chapter === ch.id) t.chapter = into.id;
        } else if (title(r.title) && !ch.user) ch.title = title(r.title);
        const i = d.book.chapters.findIndex((c) => c.id === r.after);
        if (i >= 0 && r.id !== r.after) {
          d.book.chapters = d.book.chapters.filter((c) => c !== ch);
          d.book.chapters.splice(
            d.book.chapters.findIndex((c) => c.id === r.after) + 1,
            0,
            ch,
          );
        }
        continue;
      }
      if (r.merge) {
        fold(
          d,
          b,
          d.blocks.find((x) => x.id === r.merge),
        );
        continue;
      }
      if (title(r.title) && !b.lines[0].user && !b.lines[0].suggestion)
        replace(
          d,
          b,
          b.lines[0],
          "## " + title(r.title),
          undefined,
          "调整小标题",
        );
      const ch = heading(d, r.chapter);
      if (ch) b.chapter = ch.id;
      if (r.after !== r.id && d.blocks.some((x) => x.id === r.after)) {
        d.blocks = d.blocks.filter((x) => x !== b);
        d.blocks.splice(d.blocks.findIndex((x) => x.id === r.after) + 1, 0, b);
      }
    }
  }
  // A lecturer often names the next topics one at a time. Once the sequence
  // is clear, collapse related fragments without losing the original audio
  // links or ever rewriting a personal or annotated paragraph in this pass.
  function combine(d, b, proposals) {
    const used = new Set();
    for (const proposal of list(proposals)) {
      const ids = proposal.ids,
        md = str(proposal.md, 450);
      if (
        !Array.isArray(ids) ||
        ids.length < 2 ||
        ids.length > 6 ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => used.has(id)) ||
        !md ||
        md.length >= 450 ||
        /[\r\n]|^#|^\x60\x60\x60/.test(md)
      )
        continue;
      const lines = b.lines.filter((l) => ids.includes(l.id));
      if (
        lines.length !== ids.length ||
        lines.some(
          (l) =>
            l.user ||
            l.node ||
            l.suggestion ||
            /^#|^\x60\x60\x60|\$/.test(l.md),
        ) ||
        d.notes.some(
          (n) => n.block === b.id && (!n.line || ids.includes(n.line)),
        )
      )
        continue;
      // Never move a fact across a section boundary or strand a subheading.
      const span = b.lines.slice(
        b.lines.indexOf(lines[0]),
        b.lines.indexOf(lines.at(-1)) + 1,
      );
      if (span.some((l) => /^#/.test(l.md))) continue;
      const before = lines.map((l) => l.md).join(" ");
      // Leave units, numeric constraints, inline code and concept links
      // intact even when the proposed compression is otherwise well formed.
      const details = (s) =>
        s.match(
          /\x60[^\x60]+\x60|\d+(?:[.,:/]\d+)*(?:%|[a-zA-Z]+|\s?(?:m\/s²|m\/s|km|kg|ms|Hz|mm|cm|秒|分钟|小时|周|分|天|日|月|年))?/g,
        ) || [];
      const required = new Set(details(before)),
        included = new Set(details(md));
      if (
        required.size !== included.size ||
        [...required].some((t) => !included.has(t)) ||
        b.terms.some((t) => before.includes(t.word) && !md.includes(t.word)) ||
        md.length >= before.length
      )
        continue;
      const [first, ...rest] = lines;
      const sources = lines.flatMap((l) => [l.source, ...(l.sources || [])]);
      replace(d, b, first, md, undefined, "合并前");
      first.sources = [...new Set(sources)]
        .filter(Number.isInteger)
        .sort((a, b) => a - b);
      for (const l of rest) remember(d, b, l, "合并前");
      for (const c of d.captions)
        if (c.block === b.id && ids.includes(c.line)) c.line = first.id;
      for (const image of d.images || [])
        if (image.block === b.id && ids.includes(image.line))
          image.line = first.id;
      if (ids.includes(d.book.latest?.line)) d.book.latest.line = first.id;
      b.lines = b.lines.filter((l) => !rest.includes(l));
      ids.forEach((id) => used.add(id));
      sync(b);
    }
  }
  // A background review must match the current document before it can
  // reorder a topic. Reject partial or stale results.
  function reviewRequest(d) {
    const { outline, edits, forecast } = context(d, d.book.cursor);
    const start = Math.max(0, d.book.reviewed || 0, d.book.cursor - 850);
    const timeline = d.captions
      .slice(start, d.book.cursor)
      .map((c, i) => [i + start, str(c.text, 50)]);
    const payload = { outline, edits, forecast, timeline };
    while (
      new TextEncoder().encode(JSON.stringify(payload)).length > 104000 &&
      timeline.length > 4
    ) {
      timeline.splice(0, Math.ceil(timeline.length / 5));
    }
    return payload;
  }
  // A timeline range provides a home for neighboring speech. A sentence
  // cited by one specific body line should always lead back to that line.
  function indexEvidence(d, first, end) {
    const links = new Map();
    for (const b of d.blocks) {
      for (const l of b.lines) {
        if (!l.md.trim() || /^#/.test(l.md)) continue;
        for (const i of new Set([l.source, ...(l.sources || [])])) {
          if (!Number.isInteger(i) || i < first || i >= end) continue;
          const c = d.captions[i];
          if (!c) continue;
          // When a sentence supports several lines, prefer its primary
          // reference, breaking ties with the existing timeline route.
          const rank = (i === l.source ? 2 : 0) + (c.line === l.id ? 1 : 0);
          const old = links.get(i);
          if (!old || rank > old.rank)
            links.set(i, { rank, block: b.id, line: l.id });
        }
      }
    }
    for (const [i, { block, line }] of links) {
      d.captions[i].block = block;
      d.captions[i].line = line;
    }
  }
  function review(d, answer, payload) {
    const nextForecast = forecast(answer?.forecast);
    if (nextForecast.length) d.book.forecast = nextForecast;
    const old = payload.outline.flatMap((c) => c.topics);
    for (const rule of list(answer?.topics)) {
      const b = d.blocks.find((b) => b.id === rule.id);
      const snapshot = old.find((t) => t.id === rule.id);
      if (
        !b ||
        !snapshot ||
        b.lines.length !== snapshot.lines.length ||
        b.lines.some(
          (l, i) =>
            l.id !== snapshot.lines[i]?.id ||
            l.md !== snapshot.lines[i]?.md ||
            l.suggestion,
        )
      )
        continue;
      if (
        title(rule.title) &&
        !b.lines[0].user &&
        title(rule.title) !== b.title
      )
        replace(
          d,
          b,
          b.lines[0],
          "## " + title(rule.title),
          undefined,
          "调整小标题",
        );
      const groups = list(rule.groups);
      if (!groups.length || b.lines.some((l) => l.user)) {
        combine(d, b, rule.combine);
        continue;
      }
      if (groups.some((g) => !Array.isArray(g.lines))) continue;
      const body = b.lines.slice(1).filter((l) => !l.autoHeading);
      const ids = groups.flatMap((g) =>
        Array.isArray(g.lines) ? g.lines : [],
      );
      if (
        ids.length !== body.length ||
        new Set(ids).size !== body.length ||
        body.some((l) => !ids.includes(l.id))
      )
        continue;
      const updated = [b.lines[0]];
      // A title is not an identity. A review can rename or reorder two groups
      // called "Example". Prefer the same first child, and reuse each ID once.
      const available = new Map();
      const byFirst = new Map();
      for (const [i, l] of b.lines.entries()) {
        if (!l.autoHeading) continue;
        available.set(l.id, l);
        byFirst.set(b.lines[i + 1]?.id, l.id);
      }
      for (const g of groups) {
        if (!g.lines?.length) continue;
        const lines = g.lines.map((id) => body.find((l) => l.id === id));
        if (
          title(g.heading) &&
          groups.length > 1 &&
          groups.some((other) => other.lines.length >= 2) &&
          !lines[0].md.startsWith("#")
        ) {
          const md = "### " + title(g.heading);
          const match =
            available.get(byFirst.get(lines[0].id)) ||
            [...available.values()].find((l) => l.md === md);
          if (match) available.delete(match.id);
          updated.push({
            ...match,
            id: match?.id || next(d, "l"),
            md,
            autoHeading: true,
            source: lines[0].source,
          });
        }
        updated.push(...lines);
      }
      // Never drop a heading carrying a margin annotation or picture.
      if (
        [...d.notes, ...(d.images || [])].some(
          (n) =>
            n.block === b.id && n.line && !updated.some((l) => l.id === n.line),
        )
      )
        continue;
      if (available.size) {
        for (const c of d.captions) {
          if (c.block === b.id && available.has(c.line)) c.line = updated[0].id;
        }
      }
      b.lines = updated;
      combine(d, b, rule.combine);
      sync(b);
    }
    const first = payload.timeline[0]?.[0] ?? d.book.cursor;
    const last = payload.timeline.at(-1)?.[0] ?? d.book.cursor - 1;
    for (const r of list(answer?.routes)) {
      const b = d.blocks.find((b) => b.id === r.topic);
      if (
        !b ||
        !Number.isInteger(r.from) ||
        !Number.isInteger(r.to) ||
        r.from < first ||
        r.to > last ||
        r.to < r.from
      )
        continue;
      for (let i = r.from; i <= r.to; i++) {
        const c = d.captions[i];
        if (!c || c.block === b.id) continue;
        const line = b.lines.reduce((p, l) =>
          Math.abs(l.source - i) < Math.abs(p.source - i) ? l : p,
        );
        c.block = b.id;
        c.line = line.id;
      }
    }
    indexEvidence(d, 0, d.book.cursor);
    d.book.reviewed = last + 1;
    d.book.reviewTime = d.captions[last]?.end || 0;
  }
  function visuals(b, op, source) {
    if (Array.isArray(op.terms)) {
      const { terms } = core.outline({ points: ["."], terms: op.terms });
      for (const term of terms) {
        const old = b.terms.find((t) => equal(t.word, term.word));
        if (old) {
          if (!old.pinned) Object.assign(old, term);
        } else b.terms.push({ ...term, source });
      }
    }
    if (str(op.formula, 800) && !b.formulaEdited)
      b.formula = str(op.formula, 800);
    if (core.diagram(op.diagram)) b.diagram = core.diagram(op.diagram);
    if (str(op.graph, 350) && op.graph !== b.graph && !b.formulaEdited) {
      b.graph = str(op.graph, 350);
      delete b.plot;
      delete b.plotError;
    }
  }
  function apply(d, response, end, request) {
    const book = d.book,
      start = book.cursor,
      caps = d.captions;
    if (!Array.isArray(response?.updates) || end <= start || end > caps.length)
      throw Error("未收到可用的文档更新，字幕仍保留。");
    const ops = list(response.updates);
    if (
      ops.length !== response.updates.length ||
      ops.some(
        (op) =>
          !Array.isArray(op.write) || op.write.some((w) => !str(w?.md, 2600)),
      )
    )
      throw Error("笔记更新的格式有误，可继续整理。");
    const locate = (at) =>
      Number.isInteger(at) && at >= start && at < end ? at : start;
    const mappings = [],
      changed = new Set();
    let change;
    const last = d.blocks.find((b) => b.id === book.active) || d.blocks.at(-1);
    for (const op of ops) {
      const at = locate(op.at);
      const topic = title(op.topic);
      let b = d.blocks.find((t) => t.id === topic);
      const prior = heading(d, op.chapter, false);
      if (!b && topic)
        b = d.blocks.find(
          (t) => equal(t.title, topic) && (!prior || prior.id === t.chapter),
        );
      if (!b && (!topic || /^s\d+$/.test(topic))) b = last;
      if (!b) {
        if (!op.write.length) continue;
        const ch =
          heading(d, op.chapter) ||
          book.chapters.at(-1) ||
          heading(d, d.language === "en-en" ? "Lecture" : "课程内容");
        const id = next(d, "s");
        const label = topic && !/^s\d+$/.test(topic) ? topic : ch.title;
        b = {
          id,
          chapter: ch.id,
          start: caps[at].start,
          lines: [{ id, md: "## " + label, source: at }],
          terms: [],
        };
        d.blocks.push(b);
      }
      let picked;
      for (const w of op.write) {
        const source = locate(w.at ?? at);
        let line = b.lines.find((l) => l.id === w.id);
        let before = line?.md;
        let md = str(w.md, 2600);
        if (line?.id === b.id) md = "## " + title(md);
        else md = md.replace(/^#{1,2}\s+/, "### ");
        if (line) present(d, b, line, md, source, w, request);
        else {
          if (
            w.id &&
            request?.outline?.some((c) =>
              c.topics.some((t) => t.lines.some((l) => l.id === w.id)),
            )
          )
            continue;
          line = b.lines.find((l) => equal(l.md, md));
          before = line?.md;
          if (!line) {
            line = { id: next(d, "l"), md, source };
            const index = b.lines.findIndex((l) => l.id === w.after);
            b.lines.splice(index < 0 ? b.lines.length : index + 1, 0, line);
          }
        }
        if (line.md !== before && !line.suggestion) {
          changed.add(line.id);
          if (source >= (change?.source ?? start))
            change = { line: line.id, source };
        }
        picked ||= line.id;
        if (Number.isInteger(w.at))
          mappings.push({ at: source, block: b.id, line: line.id });
      }
      mappings.push({ at, block: b.id, line: picked || b.id });
      visuals(b, op, at);
      sync(b);
      book.active = b.id;
    }
    if (!mappings.length && last)
      mappings.push({ at: start, block: last.id, line: last.id });
    mappings.sort((a, b) => a.at - b.at);
    if (mappings.length) {
      let k = 0;
      for (let i = start; i < end; i++) {
        while (k + 1 < mappings.length && mappings[k + 1].at <= i) k++;
        caps[i].block = mappings[k].block;
        caps[i].line = mappings[k].line;
      }
      if (!start || !last)
        for (let i = start - 1; i >= 0 && !caps[i].block; i--) {
          caps[i].block = mappings[0].block;
          caps[i].line = mappings[0].line;
        }
    }
    organize(d, response.organize);
    book.chapters = book.chapters.filter((c) =>
      d.blocks.some((b) => b.chapter === c.id),
    );
    d.blocks = book.chapters.flatMap((c) =>
      d.blocks.filter((b) => b.chapter === c.id),
    );
    const prediction = forecast(response.forecast);
    if (prediction.length) book.forecast = prediction;
    if (change) book.latest = change;
    book.cursor = end;
    indexEvidence(d, start, end);
    return changed;
  }
  function recent(d) {
    let best;
    for (const block of d.blocks) {
      for (const line of block.lines) {
        if (line.id === d.book.latest?.line)
          return { block, line, source: d.book.latest.source };
        if (
          Number.isInteger(line.source) &&
          !line.md.startsWith("#") &&
          (!best || line.source > best.source)
        )
          best = { block, line, source: line.source };
      }
    }
    return best;
  }
  function batchEnd(d, historical = false, limit = d.captions.length) {
    const start = d.book.cursor,
      c = d.captions;
    let n = start,
      chars = 0;
    const backlog = c.length - start > 12;
    while (n < limit) {
      chars += c[n].text.length;
      const span = c[n].end - c[start].start;
      n++;
      if (
        chars >= (historical ? 2700 : backlog ? 950 : 490) ||
        span >= (historical ? 180 : backlog ? 60 : 30)
      )
        break;
    }
    return n;
  }
  return {
    create,
    headingLevel,
    outline,
    context,
    planRequest,
    forecast,
    batchEnd,
    apply,
    reviewRequest,
    review,
    recent,
    remember,
    touched,
    decide,
    restore,
    sync,
  };
})();
if (typeof module !== "undefined") module.exports = Paper;
