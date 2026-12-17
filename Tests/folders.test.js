"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Folders = require("../Web/folders.js");

function flat() {
  return {
    folders: [
      { id: "course", name: "Mechanics" },
      { id: "term", name: "Fall", closed: true },
    ],
    locations: { lecture: "course" },
    layout: { side: 250 },
  };
}
const entries = [
  { id: "lecture", title: "Torque" },
  { id: "other", title: "Light" },
];

test("nest a legacy folder without moving notes or losing preferences", () => {
  const shelf = flat();
  Folders.put(shelf, shelf.folders[0], "term");
  const reopened = JSON.parse(JSON.stringify(shelf));
  const [term, loose] = Folders.tree(reopened, entries);
  assert.equal(term.folder.closed, false);
  assert.equal(term.count, 1);
  assert.equal(term.children[0].path, "Fall / Mechanics");
  assert.deepEqual(term.children[0].items, [entries[0]]);
  assert.deepEqual(loose.items, [entries[1]]);
  assert.deepEqual(reopened.locations, { lecture: "course" });
  assert.deepEqual(reopened.layout, { side: 250 });
});

test("moving a whole branch works at any level and rejects cycles or missing parents", () => {
  const s = flat();
  const [course, term] = s.folders;
  Folders.put(s, course, term.id);
  Folders.put(s, { id: "child", name: "Lab" }, course.id);
  Folders.put(s, { id: "week", name: "Week 1" }, "child");
  for (const invalid of [term.id, "child", "week", "unknown"]) {
    const prior = JSON.stringify(s);
    assert.throws(() => Folders.put(s, term, invalid));
    assert.equal(JSON.stringify(s), prior);
  }
  Folders.put(s, course, "");
  assert.equal(course.parent, undefined);
  assert.equal(
    Folders.tree(s, entries)[0].children[0].children[0].path,
    "Mechanics / Lab / Week 1",
  );
});

test("search includes the path, a matching folder's subtree and empty folders", () => {
  const s = flat();
  Folders.put(s, s.folders[0], "term");
  Folders.put(s, { id: "lab", name: "Lab" }, "term");
  s.folders[1].closed = true;
  assert.equal(
    Folders.tree(s, entries, "torQUE")[0].children[0].path,
    "Fall / Mechanics",
  );
  assert.equal(Folders.tree(s, entries, "fall")[0].children.length, 2);
  assert.equal(Folders.tree(s, entries, "lab")[0].children[0].count, 0);
  assert.equal(Folders.tree(s, entries, "missing").length, 0);
  assert.equal(s.folders[1].closed, true);
});
test("a missing parent or a cycle never strands the original lecture", () => {
  for (const id of ["term", "missing"]) {
    const s = flat();
    s.folders[0].parent = id;
    s.folders[1].parent = "course";
    Folders.restore(s);
    const tree = Folders.tree(s, entries);
    assert.equal(tree[0].items[0].id, "lecture");
    assert.equal(tree[0].children[0].folder.id, "term");
    assert.deepEqual(s.locations, { lecture: "course" });
  }
});

test("removing a folder promotes its direct contents, with no name collisions", () => {
  const s = flat();
  const [course, term] = s.folders;
  Folders.put(s, course, "term");
  Folders.put(s, { id: "old", name: "Lab" }, "term");
  Folders.put(s, { id: "new", name: "Lab" }, "course");
  Folders.moveNote(s, "other", "new");
  const prior = JSON.stringify(s);
  assert.throws(() => Folders.put(s, s.folders[3], "term"));
  assert.throws(() => Folders.remove(s, course));
  assert.equal(JSON.stringify(s), prior);
  Folders.put(s, { id: "new", name: "Tutorial" }, "course");
  Folders.remove(s, course);
  assert.deepEqual(s.locations, { lecture: "term", other: "new" });
  assert.equal(Folders.tree(s, entries)[0].count, 2);
  Folders.remove(s, term);
  assert.deepEqual(s.locations, { other: "new" });
  assert(s.folders.every((f) => !f.parent));
});
