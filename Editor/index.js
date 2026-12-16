// The editor stores a schema-checked document and a plain projection for export and AI.
import { Schema } from "prosemirror-model";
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
    doc: { content: "heading paragraph+" },
    heading: {
      content: "inline*",
      parseDOM: [{ tag: "h3" }],
      toDOM: () => ["h3", 0],
    },
    paragraph: {
      content: "inline*",
      parseDOM: [{ tag: "p" }],
      toDOM: () => ["p", { class: "point" }, 0],
    },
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
function termDecorations(doc, terms, notes) {
  const decorations = [];
  const order = terms
    .map((t, i) => [t, i])
    .filter(([t]) => t.word)
    .sort(([a], [b]) => b.word.length - a.word.length);
  doc.forEach((p, start) => {
    const line = p.textBetween(0, p.content.size, "", "\uFFFC");
    for (let i = 0; i < line.length && order.length; ) {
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
          class: "term" + (t.pinned ? " pinned" : ""),
          "data-term": String(id),
          title: "查看概念卡 · " + t.word,
        }),
      );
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
  const signature = () => JSON.stringify([block.title, block.points]);
  let rendered = signature();
  const { bold, italic, underline } = schema.marks;
  const state = EditorState.create({
    doc: initial(block, options.transcript),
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
      keymap(baseKeymap),
    ],
  });
  function run(command) {
    return command(view.state, view.dispatch, view);
  }
  let press;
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
      termDecorations(s.doc, block.terms || [], options.notes()),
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
      if (text !== "$" || view.composing) return false;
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
      const next = view.state.apply(tr);
      if (tr.docChanged) {
        for (const n of options.notes()) {
          if (!n.anchor) continue;
          const from = tr.mapping.map(n.anchor.from, 1),
            to = tr.mapping.map(n.anchor.to, -1);
          // The saved quotation remains readable even after the source was removed.
          n.anchor = from < to ? { from, to } : null;
        }
        const prior = rendered;
        project(block, next.doc);
        rendered = signature();
        options.change(prior !== rendered);
      }
      view.updateState(next);
      if (view.hasFocus()) options.select(api);
    },
    handleScrollToSelection: () => false,
  });
  const api = {
    view,
    block,
    isCurrent: () => rendered === signature(),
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
      return quote.trim() ? { quote, anchor: { from, to } } : null;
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
export function markdown(block) {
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
