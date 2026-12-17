"use strict";
// Folders and lectures keep their IDs. Each branch stores its parent ID.
// Older shelves have no parent fields and open at root.
const Folders = (() => {
  function ancestors(shelf, id) {
    const result = [];
    while (id) {
      const item = shelf.folders.find((f) => f.id === id);
      if (!item || result.includes(item)) return null;
      result.push(item);
      id = item.parent;
    }
    return result;
  }
  function restore(shelf) {
    // Keep orphaned branches reachable even after an interrupted migration.
    for (const folder of shelf.folders)
      if (folder.parent && !ancestors(shelf, folder.id)) delete folder.parent;
  }
  function conflict(shelf, folder, parent, ignoring) {
    return shelf.folders.some(
      (f) =>
        f.id !== folder.id &&
        f.id !== ignoring &&
        (f.parent || "") === parent &&
        f.name.normalize().toLowerCase() ===
          folder.name.normalize().toLowerCase(),
    );
  }
  function canMove(shelf, folder, parent) {
    const path = ancestors(shelf, parent);
    return !!path && !path.some((f) => f.id === folder.id);
  }
  function setParent(folder, parent) {
    if (parent) folder.parent = parent;
    else delete folder.parent;
  }
  function put(shelf, folder, parent = "") {
    if (!canMove(shelf, folder, parent))
      throw Error("无法将文件夹移到自身或它的子文件夹中。");
    if (conflict(shelf, folder, parent))
      throw Error("该位置已有同名文件夹。请换个名称或位置。");
    let item = shelf.folders.find((f) => f.id === folder.id);
    if (!item) {
      item = { id: folder.id };
      shelf.folders.push(item);
    }
    item.name = folder.name;
    setParent(item, parent);
    for (const f of ancestors(shelf, parent)) if (f.closed) f.closed = false;
  }
  function moveNote(shelf, id, destination) {
    if (!destination) {
      delete shelf.locations[id];
      shelf.closed = false;
      return;
    }
    const path = ancestors(shelf, destination);
    if (!path) throw Error("找不到目标文件夹。");
    shelf.locations[id] = destination;
    for (const f of path) f.closed = false;
  }
  function remove(shelf, folder) {
    const parent = folder.parent || "";
    const children = shelf.folders.filter((f) => f.parent === folder.id);
    for (const child of children) {
      if (conflict(shelf, child, parent, folder.id))
        throw Error(
          "上一级已有「" + child.name + "」。请先给子文件夹改名或将它移走。",
        );
    }
    for (const child of children) setParent(child, parent);
    for (const [id, dest] of Object.entries(shelf.locations))
      if (dest === folder.id) moveNote(shelf, id, parent);
    shelf.folders = shelf.folders.filter((f) => f.id !== folder.id);
  }
  function tree(shelf, entries = [], query = "") {
    const term = query.trim().toLowerCase();
    const byId = new Map();
    const roots = [];
    function branch(folder) {
      return {
        folder,
        name: folder?.name || "未归档",
        children: [],
        items: [],
      };
    }
    for (const f of shelf.folders) byId.set(f.id, branch(f));
    for (const node of byId.values()) {
      const parent = byId.get(node.folder.parent);
      (parent ? parent.children : roots).push(node);
    }
    const loose = branch();
    roots.push(loose);
    for (const entry of entries)
      (byId.get(shelf.locations[entry.id]) || loose).items.push(entry);
    function visit(node, prefix, showAll) {
      node.path = prefix + node.name;
      const match = showAll || node.name.toLowerCase().includes(term);
      if (!match)
        node.items = node.items.filter((e) =>
          (e.title || "").toLowerCase().includes(term),
        );
      node.children = node.children.filter((child) =>
        visit(child, node.path + " / ", match),
      );
      node.count = node.children.reduce(
        (sum, c) => sum + c.count,
        node.items.length,
      );
      return match || node.children.length || node.items.length;
    }
    return roots.filter((node) => visit(node, "", !term));
  }
  return { restore, canMove, put, moveNote, remove, tree };
})();
if (typeof module !== "undefined") module.exports = Folders;
