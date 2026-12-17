// The editor stores a schema-checked document and a plain projection for export and AI.
import {
  blockNodes,
  inlineCode,
  fromLines,
  serialize,
  repairIds,
  reanchor,
  shortcut,
  blockKeys,
  pasteMarkdown,
} from "./markdown.js";
import { Schema, DOMSerializer } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView, Decoration, DecorationSet } from "prosemirror-view";
import { keymap } from "prosemirror-keymap";
import { baseKeymap, toggleMark } from "prosemirror-commands";
import { history, undo, redo } from "prosemirror-history";

const colors = ["amber", "rose", "sage", "sky", "violet"];
const simple = (tag) => ({ toDOM: () => [tag, 0], parseDOM: [{ tag }] });
const colored = (kind) => ({
  attrs: { tone: { default: "amber" } },
  toDOM: (mark) => [
    "span",
    {
      class:
        kind +
        "-" +
        (colors.includes(mark.attrs.tone) ? mark.attrs.tone : "amber"),
    },
    0,
  ],
  parseDOM: colors.map((tone) => ({
    tag: "span." + kind + "-" + tone,
    attrs: { tone },
  })),
});
let mathRenderer;
const schema = new Schema({
  nodes: {
    ...blockNodes,
    text: { group: "inline" },
    math: {
      inline: true,
      group: "inline",
      atom: true,
      attrs: { tex: {} },
      leafText: (n) => "$" + n.attrs.tex + "$",
      parseDOM: [
        {
          tag: "span[data-latex]",
          getAttrs: (el) => ({ tex: el.dataset.latex.slice(0, 1200) }),
        },
      ],
      toDOM: (n) => {
        const span = mathRenderer(n.attrs.tex);
        span.dataset.latex = n.attrs.tex;
        span.title = "双击编辑公式";
        return span;
      },
    },
  },
  marks: {
    code: inlineCode,
    bold: simple("strong"),
    italic: simple("em"),
    underline: simple("u"),
    highlight: colored("highlight"),
    ink: colored("ink"),
  },
});
function parseLine(name, source) {
  const parts = [];
  for (const [i, text] of source.split(/\$([^$\n]{1,800})\$/g).entries())
    if (text)
      parts.push(
        i % 2 ? schema.nodes.math.create({ tex: text }) : schema.text(text),
      );
  return schema.nodes[name].create(null, parts);
}
function initial(block, transcript) {
  if (block.lines) return fromLines(schema, block);
  if (block.content) {
    try {
      const parsed = schema.nodeFromJSON(block.content);
      parsed.check();
      if (parsed.type === schema.nodes.doc) return parsed;
    } catch {}
  }
  return schema.nodes.doc.create(null, [
    parseLine("heading", block.title || "课堂原话"),
    ...(block.points || [transcript]).map((p) => parseLine("paragraph", p)),
  ]);
}
function termDecorations(doc, terms, notes, block, options, outline, source) {
  const decorations = [];
  const widgets = new Map((options.widgets?.() || []).map((w) => [w.line, w]));
  const seen = new Set();
  const order = terms
    .map((t, i) => [t, i])
    .filter(([t]) => t.word)
    .sort(([a], [b]) => b.word.length - a.word.length);
  doc.forEach((p, start) => {
    if (block.lines) {
      // WebKit reports direct DOM edits to ProseMirror. A subsequent redraw
      // would undo a manually hidden paragraph while leaving the arrow closed.
      const row = outline?.get(p.attrs.line);
      const classes = [];
      if (row?.hidden) classes.push("rolled-line");
      if (row?.closed) classes.push("closed-heading");
      if (source === p.attrs.line) classes.push("source-line");
      if (classes.length || row?.number) {
        const attrs = {};
        if (classes.length) attrs.class = classes.join(" ");
        if (row?.number) attrs["data-section-number"] = row.number;
        decorations.push(Decoration.node(start, start + p.nodeSize, attrs));
      }
      if (p.type.name === "heading") seen.clear();
      const l = block.lines.find((l) => l.id === p.attrs.line);
      const widget = widgets.get(p.attrs.line);
      if (widget)
        decorations.push(
          Decoration.widget(start + p.nodeSize, widget.make, {
            side: -1,
            key: "image-" + widget.line + "-" + widget.key,
            stopEvent: () => true,
            ignoreSelection: true,
            destroy: (host) => host.stopImage?.(),
          }),
        );
      if (l?.suggestion && p.content.size) {
        decorations.push(
          Decoration.inline(start + 1, start + 1 + p.content.size, {
            class: "needs-review",
            "data-review": l.id,
            title: "对照老师的原话，确认是否替换",
          }),
        );
      }
      if (p.type.name === "heading" && start > 0) {
        decorations.push(
          Decoration.widget(
            start + 1,
            () => {
              const btn = document.createElement("button");
              btn.className = "fold-inline";
              btn.contentEditable = "false";
              btn.type = "button";
              btn.append(options.foldIcon());
              btn.title = "折叠或展开标题";
              btn.setAttribute("aria-label", btn.title);
              btn.onmousedown = (e) => e.preventDefault();
              btn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                options.fold?.(p.attrs.line);
              };
              return btn;
            },
            {
              side: -1,
              key: "fold-" + p.attrs.line,
              stopEvent: () => true,
              ignoreSelection: true,
            },
          ),
        );
      }
    }
    const line = p.textBetween(0, p.content.size, "", "\uFFFC");
    for (let i = 0; i < line.length && order.length;) {
      let match = null,
        at = line.length;
      for (const pair of order) {
        const index = line.indexOf(pair[0].word, i);
        if (index >= 0 && index < at) {
          match = pair;
          at = index;
        }
      }
      if (!match) break;
      const [t, id] = match;
      i = at + t.word.length;
      decorations.push(
        Decoration.inline(start + 1 + at, start + 1 + i, {
          class:
            "term" + (t.pinned ? " pinned" : seen.has(id) ? " repeated" : ""),
          "data-term": String(id),
          title: "查看概念卡 · " + t.word,
        }),
      );
      if (block.lines) seen.add(id);
    }
  });
  for (const n of notes) {
    const a = n.anchor;
    if (a?.from >= 1 && a.to > a.from && a.to < doc.content.size) {
      decorations.push(
        Decoration.inline(a.from, a.to, {
          class: "annotated",
          "data-annotation": n.id,
          title: n.draft || "查看旁注",
        }),
      );
    }
  }
  return DecorationSet.create(doc, decorations);
}
function project(block, doc) {
  const lines = [];
  doc.forEach((p) => lines.push(p.textContent));
  block.title = lines.shift();
  block.points = lines;
  block.content = doc.toJSON();
  block.edited = true;
}
export function mount(host, block, options) {
  mathRenderer = options.math;
  const signature = () =>
    block.lines
      ? JSON.stringify(block.lines.map((l) => [l.id, l.md, l.suggestion?.md]))
      : JSON.stringify([block.title, block.points]);
  const initialDoc = initial(block, options.transcript);
  if (block.lines) reanchor(initialDoc, options.notes());
  let rendered = signature();
  const { bold, italic, underline } = schema.marks;
  const state = EditorState.create({
    doc: initialDoc,
    plugins: [
      history(),
      keymap({
        "Mod-b": toggleMark(bold),
        "Mod-i": toggleMark(italic),
        "Mod-u": toggleMark(underline),
        "Mod-z": undo,
        "Shift-Mod-z": redo,
        "Mod-y": redo,
        "Mod-Shift-m": () => {
          if (api.quote()) options.annotate(api.quote());
          return true;
        },
      }),
      ...(block.lines ? [keymap(blockKeys(schema))] : []),
      keymap(baseKeymap),
    ],
  });
  function run(command) {
    return command(view.state, view.dispatch, view);
  }
  let press, outline, source;
  const textPosition = (view, event) =>
    view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
  const view = new EditorView(host, {
    state,
    attributes: {
      "aria-label": "编辑大纲段落",
      role: "textbox",
      "aria-multiline": "true",
      spellcheck: "false",
    },
    decorations: (s) =>
      termDecorations(
        s.doc,
        block.terms || [],
        options.notes(),
        block,
        options,
        outline,
        source,
      ),
    handlePaste: (v, e) => !!block.lines && pasteMarkdown(schema, v, e),
    handleDOMEvents: {
      mousedown(view, event) {
        press = null;
        if (
          event.button === 0 &&
          event.detail === 1 &&
          !event.shiftKey &&
          !event.ctrlKey &&
          !event.altKey &&
          !event.metaKey
        ) {
          press = {
            x: event.clientX,
            y: event.clientY,
            pos: textPosition(view, event),
            doc: view.state.doc,
          };
        }
        return false;
      },
      dragstart() {
        press = null;
        return false;
      },
      mouseup(view, event) {
        // Some WebKit input devices deliver a drag as moves with no held button.
        // Keep the native selection whenever WebKit has already made one.
        const start = press;
        press = null;
        if (
          start?.pos == null ||
          start.doc !== view.state.doc ||
          !window.getSelection().isCollapsed ||
          event.button !== 0 ||
          Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5
        )
          return false;
        const end = textPosition(view, event);
        if (end == null || end === start.pos) return false;
        const range = TextSelection.between(
          start.doc.resolve(start.pos),
          start.doc.resolve(end),
        );
        // Wait for WebKit's default mouseup action to finish moving the caret.
        requestAnimationFrame(() => {
          if (
            !view.isDestroyed &&
            !press &&
            view.hasFocus() &&
            view.state.doc === start.doc &&
            window.getSelection().isCollapsed &&
            !range.empty
          )
            view.dispatch(view.state.tr.setSelection(range));
        });
        return false;
      },
      focus: () => {
        options.focus();
        return false;
      },
      beforeinput: (_, e) => {
        if (e.inputType !== "historyUndo" && e.inputType !== "historyRedo")
          return false;
        e.preventDefault();
        run(e.inputType === "historyUndo" ? undo : redo);
        return true;
      },
    },
    handleDoubleClickOn: (_, pos, node, nodePos) => {
      if (node.type !== schema.nodes.math) return false;
      options.editMath(node.attrs.tex, (tex) => {
        if (view.isDestroyed) return;
        const tr = view.state.tr;
        view.dispatch(
          tex
            ? tr.setNodeMarkup(nodePos, undefined, { tex })
            : tr.delete(nodePos, nodePos + 1),
        );
        view.focus();
      });
      return true;
    },
    handleTextInput: (view, from, to, text) => {
      if (block.lines && shortcut(view, from, to, text, schema)) return true;
      if (
        text !== "$" ||
        view.composing ||
        view.state.doc.resolve(from).parent.type.spec.code
      )
        return false;
      const $from = view.state.doc.resolve(from);
      const prior = $from.parent.textBetween(0, $from.parentOffset, "", " ");
      const match = prior.match(/\$([^$\n]{1,800})$/);
      if (!match) return false;
      view.dispatch(
        view.state.tr.replaceWith(
          from - match[0].length,
          to,
          schema.nodes.math.create({ tex: match[1] }),
        ),
      );
      return true;
    },
    dispatchTransaction(tr) {
      if (block.lines && tr.docChanged) repairIds(tr);
      const next = view.state.apply(tr);
      if (tr.docChanged) {
        for (const n of options.notes()) {
          if (!n.anchor) continue;
          const from = tr.mapping.map(n.anchor.from, 1),
            to = tr.mapping.map(n.anchor.to, -1);
          // The saved quotation remains readable even after the source was removed.
          n.anchor = from < to ? { from, to } : null;
          if (block.lines && n.anchor) {
            const line = next.doc.resolve(from).parent.attrs.line;
            if (line) n.line = line;
          }
        }
        const prior = rendered;
        if (block.lines) {
          const rows = [],
            previous = new Map(),
            changed = new Set();
          view.state.doc.forEach((n) => previous.set(n.attrs.line, n));
          next.doc.forEach((n) => {
            const id = n.attrs.line;
            if (!previous.get(id)?.eq(n)) changed.add(id);
            rows.push({ id, md: serialize(n), node: n.toJSON() });
          });
          options.project(rows, changed);
        } else project(block, next.doc);
        rendered = signature();
        options.change(prior !== rendered);
      }
      view.updateState(next);
      if (view.hasFocus()) options.select(api);
    },
    handleScrollToSelection(view) {
      // The full-height margin shares this scroll container. Stop a typing
      // cursor from slipping under the shorter outline's transcript.
      const bottom = options.visibleBottom?.();
      if (!bottom || !view.hasFocus()) return false;
      const rect = view.coordsAtPos(view.state.selection.head);
      if (rect.bottom > bottom - 12) {
        options.scrollBy?.(rect.bottom - bottom + 22);
        return true;
      }
      return false;
    },
  });
  const api = {
    view,
    block,
    // Apply a model patch without replacing the editor or moving focus. Keep
    // the selection relative to the same paragraph if preceding text moves.
    reconcile() {
      if (!block.lines || view.isDestroyed) return false;
      const state = view.state,
        fresh = fromLines(schema, block);
      const oldDoc = state.doc;
      const position = (p) => {
        const wanted = p.parent.attrs.line;
        let value;
        fresh.forEach((node, pos) => {
          if (node.attrs.line === wanted)
            value = pos + 1 + Math.min(p.parentOffset, node.content.size);
        });
        return fresh.resolve(value ?? Math.min(fresh.content.size, p.pos));
      };
      const tr = state.tr.replaceWith(0, oldDoc.content.size, fresh.content);
      const a = position(state.selection.$anchor),
        h = position(state.selection.$head);
      tr.setSelection(
        TextSelection.between(tr.doc.resolve(a.pos), tr.doc.resolve(h.pos)),
      );
      tr.setMeta("addToHistory", false);
      reanchor(fresh, options.notes());
      rendered = signature();
      view.updateState(state.apply(tr));
      return true;
    },
    isCurrent: () => rendered === signature(),
    setOutline(rows) {
      const previous = outline;
      outline = rows;
      // An inline fold button can leave keyboard focus in a hidden paragraph.
      if (
        view.hasFocus() &&
        rows.get(view.state.selection.$head.parent.attrs.line)?.hidden
      )
        view.dom.blur();
      if (
        previous?.size === rows.size &&
        [...rows].every(([id, r]) => {
          const old = previous.get(id);
          return (
            old &&
            old.number === r.number &&
            old.hidden === r.hidden &&
            old.closed === r.closed
          );
        })
      )
        return;
      api.refresh();
    },
    markSource(id) {
      if (source === id) return;
      source = id;
      api.refresh();
    },
    refresh() {
      if (!view.isDestroyed) view.updateState(view.state);
    },
    destroy() {
      view.destroy();
    },
    quote() {
      const {
        selection: { from, to },
        doc,
      } = view.state;
      if (from === to) return null;
      const quote = doc.textBetween(from, to, "\n");
      const line = doc.resolve(from).parent.attrs.line;
      return quote.trim()
        ? { quote, anchor: { from, to }, ...(line ? { line } : {}) }
        : null;
    },
    active(name) {
      const {
        selection: { from, to },
        doc,
      } = view.state;
      return doc.rangeHasMark(from, to, schema.marks[name]);
    },
    format(name, tone) {
      const {
        selection: { from, to },
        tr,
      } = view.state;
      if (from === to) return;
      if (name === "clear") view.dispatch(tr.removeMark(from, to));
      else if (["highlight", "ink"].includes(name)) {
        const type = schema.marks[name];
        tr.removeMark(from, to, type);
        if (colors.includes(tone)) tr.addMark(from, to, type.create({ tone }));
        view.dispatch(tr);
      } else run(toggleMark(schema.marks[name]));
      view.focus();
    },
  };
  return api;
}
export function preview(md, renderMath) {
  mathRenderer = renderMath;
  const node = fromLines(schema, { lines: [{ id: "", md }] }).firstChild;
  return DOMSerializer.fromSchema(schema).serializeFragment(node.content);
}
export function markdown(block) {
  if (block.lines) {
    const rows = [];
    fromLines(schema, block).forEach((n) => rows.push(serialize(n, true)));
    return rows;
  }
  if (!block.content)
    return [block.title || "课堂原话", ...(block.points || [])];
  const lines = [];
  initial(block, "").forEach((p) => {
    let line = "";
    p.forEach((node) => {
      let value = node.textContent;
      for (const mark of node.marks) {
        const name = mark.type.name;
        const tag = {
          bold: "strong",
          italic: "em",
          underline: "u",
          highlight: "mark",
          ink: "span",
        }[name];
        if (!tag) continue;
        const attr = colors.includes(mark.attrs.tone)
          ? ' data-color="' + mark.attrs.tone + '"'
          : "";
        value = "<" + tag + attr + ">" + value + "</" + tag + ">";
      }
      line += value;
    });
    lines.push(line);
  });
  return lines;
}
