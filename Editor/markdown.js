// Markdown is the portable representation. Rich marks that Markdown cannot
// represent natively stay on the local ProseMirror node.
import { toggleMark, splitBlock } from "prosemirror-commands";
import { TextSelection } from "prosemirror-state";
const key = { default: "" };
export const blockNodes = {
  doc: { content: "block+" },
  paragraph: {
    group: "block",
    content: "inline*",
    attrs: { line: key, style: { default: "legacy" }, number: { default: 1 } },
    parseDOM: [
      { tag: "p", attrs: { style: "text" } },
      { tag: "blockquote", attrs: { style: "quote" } },
    ],
    toDOM: (node) => {
      const { line, style, number } = node.attrs;
      const cls = ["text", "bullet", "ordered", "quote", "equation"].includes(
        style,
      )
        ? style
        : "legacy";
      return [
        cls === "quote" ? "blockquote" : "p",
        {
          class: "point md-" + cls,
          "data-num": String(number) + ".",
          "data-line": line,
        },
        0,
      ];
    },
  },
  heading: {
    group: "block",
    content: "inline*",
    defining: true,
    attrs: { line: key, level: { default: 3 } },
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: "h" + level,
      attrs: { level },
    })),
    toDOM: (node) => [
      "h" + Math.min(6, Math.max(1, Number(node.attrs.level) || 2)),
      { "data-line": node.attrs.line },
      0,
    ],
  },
  code_block: {
    group: "block",
    content: "text*",
    code: true,
    marks: "",
    defining: true,
    attrs: { line: key, language: { default: "" } },
    parseDOM: [{ tag: "pre", preserveWhitespace: "full" }],
    toDOM: (node) => [
      "pre",
      { "data-line": node.attrs.line, "data-language": node.attrs.language },
      ["code", 0],
    ],
  },
};
export const inlineCode = {
  excludes: "_",
  code: true,
  parseDOM: [{ tag: "code" }],
  toDOM: () => ["code", 0],
};
function inlines(schema, input) {
  const out = [];
  const scan = (value, marks, depth) => {
    const add = (s) => {
      if (s) out.push(schema.text(s, marks));
    };
    if (depth > 4) return add(value);
    let last = 0;
    const tokens =
      /(\$[^$\n]+\$|`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|(?<![\w])_[^_\n]+_(?![\w]))/g;
    for (const m of value.matchAll(tokens)) {
      add(value.slice(last, m.index));
      last = m.index + m[0].length;
      const s = m[0];
      if (s[0] === "$")
        out.push(
          schema.nodes.math.create({ tex: s.slice(1, -1) }, null, marks),
        );
      else if (s[0] === "`")
        out.push(schema.text(s.slice(1, -1), [schema.marks.code.create()]));
      else {
        const n = s[1] === s[0] ? 2 : 1,
          mark = schema.marks[n === 2 ? "bold" : "italic"].create();
        scan(s.slice(n, -n), mark.addToSet(marks), depth + 1);
      }
    }
    add(value.slice(last));
  };
  scan(input, [], 0);
  return out;
}
function styleFor(token) {
  if (/^#{1,6}$/.test(token)) return ["heading", { level: token.length }];
  if (/^[-+*]$/.test(token)) return ["paragraph", { style: "bullet" }];
  if (/^\d{1,4}[.)]$/.test(token))
    return ["paragraph", { style: "ordered", number: parseInt(token, 10) }];
  if (token === ">") return ["paragraph", { style: "quote" }];
  if (/^```[\w+#-]*$/.test(token))
    return ["code_block", { language: token.slice(3) }];
}
export function parse(schema, md, line = "") {
  const code = md.match(/^```([^\n]*)\n([\s\S]*?)\n?```\s*$/);
  if (code)
    return schema.nodes.code_block.create(
      { line, language: code[1].trim().slice(0, 30) },
      code[2] ? schema.text(code[2]) : null,
    );
  const display = md.match(/^\$\$([\s\S]+?)\$\$$/);
  if (display)
    return schema.nodes.paragraph.create(
      { line, style: "equation" },
      schema.nodes.math.create({ tex: display[1].trim() }),
    );
  const prefix = md.match(/^(#{1,6}|[-+*>]|\d{1,4}[.)])\s+/);
  const [kind, props] = styleFor(prefix?.[1] || "") || [
    "paragraph",
    { style: "text" },
  ];
  return schema.nodes[kind].create(
    { ...props, line },
    inlines(schema, md.slice(prefix?.[0].length || 0)),
  );
}
export function serialize(node, rich = false) {
  if (node.type.name === "code_block")
    return "```" + node.attrs.language + "\n" + node.textContent + "\n```";
  const style = node.attrs.style;
  let line =
    node.type.name === "heading"
      ? "#".repeat(Math.min(6, Math.max(1, +node.attrs.level || 2))) + " "
      : style === "bullet"
        ? "- "
        : style === "ordered"
          ? node.attrs.number + ". "
          : style === "quote"
            ? "> "
            : "";
  node.forEach((n) => {
    let value = n.textContent;
    for (const mark of n.marks) {
      const name = mark.type.name;
      const sign = { bold: "**", italic: "*", code: "`" }[name];
      if (sign) value = sign + value + sign;
      else if (rich) {
        const tag = { underline: "u", highlight: "mark", ink: "span" }[name];
        const tone = /^(rose|amber|sage|violet|sky)$/.test(mark.attrs.tone)
          ? ' data-color="' + mark.attrs.tone + '"'
          : "";
        if (tag) value = "<" + tag + tone + ">" + value + "</" + tag + ">";
      }
    }
    line += value;
  });
  return style === "equation" ? "$" + line + "$" : line;
}
function unpack(schema, node) {
  try {
    const parsed = schema.nodeFromJSON(node);
    parsed.check();
    if (parsed.isTextblock) return parsed;
  } catch {}
}
// Transfer surviving personal highlights to the matching text in an AI revision.
function carry(schema, old, next) {
  if (!old || next.type.name === "code_block") return next;
  const text = next.textBetween(0, next.content.size, "", "\uFFFC");
  const spans = [];
  old.forEach((n, at) => {
    if (!n.isText || !n.marks.length) return;
    let pos = text.indexOf(n.text);
    if (pos < 0) return;
    for (
      let i = text.indexOf(n.text, pos + 1);
      i >= 0;
      i = text.indexOf(n.text, i + 1)
    )
      if (Math.abs(i - at) < Math.abs(pos - at)) pos = i;
    spans.push({ start: pos, end: pos + n.text.length, marks: n.marks });
  });
  if (!spans.length) return next;
  const content = [];
  next.forEach((n, offset) => {
    if (!n.isText) {
      content.push(n);
      return;
    }
    const ends = new Set([offset, offset + n.nodeSize]);
    for (const { start, end } of spans)
      for (const pos of [start, end])
        if (pos > offset && pos < offset + n.nodeSize) ends.add(pos);
    const sorted = [...ends].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1],
        b = sorted[i];
      let marks = n.marks;
      for (const s of spans)
        if (a >= s.start && b <= s.end)
          for (const m of s.marks) marks = m.addToSet(marks);
      content.push(schema.text(n.text.slice(a - offset, b - offset), marks));
    }
  });
  return next.type.create(next.attrs, content);
}
export function fromLines(schema, block) {
  const parts = block.lines.map((l) => {
    const stored = l.node && unpack(schema, l.node);
    if (stored) return stored;
    const fresh = parse(schema, l.md, l.id);
    if (!l.priorNode) return fresh;
    const node = carry(schema, unpack(schema, l.priorNode), fresh);
    l.node = node.toJSON();
    delete l.priorNode;
    return node;
  });
  return schema.nodes.doc.create(null, parts);
}
export function repairIds(tr) {
  const ids = new Set(),
    fix = [];
  tr.doc.forEach((p, pos) => {
    const id = p.attrs.line;
    if (!id || ids.has(id)) fix.push([pos, p]);
    ids.add(id);
  });
  for (const [pos, p] of fix)
    tr.setNodeMarkup(pos, p.type, {
      ...p.attrs,
      line: "u" + crypto.randomUUID().slice(0, 12),
    });
}
// Remap anchors within their original paragraph when possible, even if other
// paragraphs have moved. Never use stale offsets to highlight unrelated text.
export function reanchor(doc, notes) {
  for (const n of notes) {
    if (!n.excerpt || !n.quote) continue;
    if (
      n.anchor &&
      n.anchor.from > 0 &&
      n.anchor.to < doc.content.size &&
      (!n.line || doc.resolve(n.anchor.from).parent.attrs.line === n.line) &&
      doc.textBetween(n.anchor.from, n.anchor.to, "\n") === n.quote
    )
      continue;
    let nearest = null,
      score = Infinity;
    doc.forEach((p, pos) => {
      if (n.line && p.attrs.line !== n.line) return;
      const t = p.textBetween(0, p.content.size, "", "\uFFFC");
      let at = t.indexOf(n.quote);
      while (at >= 0) {
        const from = pos + at + 1;
        const cost = Math.abs((n.anchor?.from || 0) - from);
        if (cost < score) {
          nearest = { from, to: from + n.quote.length };
          score = cost;
        }
        at = t.indexOf(n.quote, at + 1);
      }
    });
    n.anchor = nearest;
  }
}
export function shortcut(view, from, to, text, schema) {
  const $from = view.state.doc.resolve(from);
  if (view.composing || $from.parent.type.spec.code) return false;
  const prior = $from.parent.textBetween(0, $from.parentOffset, "", " ");
  if (text === " ") {
    const kind = styleFor(prior);
    if (kind) {
      const tr = view.state.tr.delete($from.start(), from);
      tr.setBlockType($from.start(), $from.start(), schema.nodes[kind[0]], {
        ...kind[1],
        line: $from.parent.attrs.line,
      });
      view.dispatch(tr);
      return true;
    }
  }
  if (text !== "*" && text !== "_" && text !== "`") return false;
  const candidate = prior + text;
  const m = candidate.match(/(\*\*|__|(?<!\*)\*|(?<!\w)_|`)([^*`_\n]+)\1$/);
  if (!m) return false;
  const type = m[1] === "`" ? "code" : m[1].length === 2 ? "bold" : "italic";
  const tr = view.state.tr.replaceWith(
    from + 1 - m[0].length,
    to,
    schema.text(m[2], [schema.marks[type].create()]),
  );
  view.dispatch(tr.setStoredMarks([]));
  return true;
}
export function blockKeys(schema) {
  return {
    "Mod-`": toggleMark(schema.marks.code),
    "Mod-Enter": (state, dispatch) => {
      const p = state.selection.$from;
      const at = p.after(),
        tr = state.tr.insert(
          at,
          schema.nodes.paragraph.create({ style: "text" }),
        );
      dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)));
      return true;
    },
    Enter: (state, dispatch) => {
      const { $from, empty } = state.selection,
        p = $from.parent;
      if (!empty || p.type.spec.code) return false;
      const isList = ["bullet", "ordered", "quote"].includes(p.attrs.style);
      if (isList && !p.content.size) {
        dispatch(
          state.tr.setBlockType($from.pos, $from.pos, schema.nodes.paragraph, {
            line: p.attrs.line,
            style: "text",
          }),
        );
        return true;
      }
      if ($from.parentOffset !== p.content.size && !isList) return false;
      return splitBlock(state, (tr) => {
        const at = tr.selection.from;
        tr.setBlockType(
          at,
          at,
          schema.nodes.paragraph,
          isList
            ? { style: p.attrs.style, number: p.attrs.number + 1 }
            : { style: "text" },
        );
        dispatch(tr);
      });
    },
  };
}
export function pasteMarkdown(schema, view, event) {
  const text = event.clipboardData?.getData("text/plain");
  if (
    !text ||
    text.length > 80000 ||
    view.state.selection.$from.parent.type.spec.code
  )
    return false;
  if (
    !/^(?:#{1,6} |```|[-*>] |\d+\. )/m.test(text) &&
    !/\*\*.+?\*\*|`[^`]+`/.test(text)
  )
    return false;
  const blocks = (
    text.replace(/\r\n?/g, "\n").match(/```[^\n]*\n[\s\S]*?\n```|[^\n]+/g) || []
  )
    .filter((x) => x.trim())
    .map((x) => parse(schema, x));
  if (!blocks.length) return false;
  const tr = view.state.tr;
  const { empty, $from } = view.state.selection;
  if (empty && !$from.parent.content.size)
    tr.replaceWith($from.before(), $from.after(), blocks);
  else if (blocks.length === 1 && blocks[0].attrs.style === "text")
    tr.replaceWith(tr.selection.from, tr.selection.to, blocks[0].content);
  else tr.replaceWith(tr.selection.from, tr.selection.to, blocks);
  view.dispatch(tr.scrollIntoView());
  return true;
}
