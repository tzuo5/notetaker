// Exercise the same WebKit drag events and native shelf as the sidebar.
async function checkFolders() {
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const head = (path) =>
    [...$("tree").querySelectorAll(".folder-head")].find(
      (row) => row.querySelector(".tree-item").title === path,
    );
  const note = () => $("tree").querySelector(".file-row");
  async function submit() {
    $("panel").querySelector(".primary").click();
    for (let i = 0; i < 50 && $("dialog").open; i++)
      await new Promise((r) => setTimeout(r, 20));
    check(!$("dialog").open, "Folder dialog did not save");
  }
  const drag = (row, to, accept = true) => {
    const dataTransfer = new DataTransfer();
    const send = (el, type) =>
      el.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }),
      );
    send(row, "dragstart");
    check(
      !send(to, "dragover") === accept,
      "Unexpected folder drop permission",
    );
    check(
      document.querySelectorAll(".dropping").length === Number(accept),
      "Drop highlight",
    );
    send(to, "drop");
    send(row, "dragend");
    check(!document.querySelector(".dropping,.moving-folder"), "Stale drag UI");
  };
  const fileID = note().querySelector(".tree-item").dataset.id;
  for (const label of ["Physics", "Spring"]) {
    $("newFolder").click();
    $("folderName").value = label;
    await submit();
  }
  drag(note(), head("Physics"));
  head("Spring").querySelector("button").click();
  drag(head("Physics"), head("Spring").querySelector(".tree-name"));
  const course = "Spring / Physics";
  check(
    head(course)?.parentElement.contains(note()),
    "Moving folder lost its lecture",
  );
  check(
    head("Spring").querySelector(".count").textContent === "1",
    "Nested count",
  );
  head(course).querySelector(".more").click();
  $("panel").querySelector(".outline").click();
  check(
    $("folderParent").selectedOptions[0].text === course,
    "Wrong default parent",
  );
  $("folderName").value = "Lab";
  await submit();
  const lab = course + " / Lab";
  drag(head("Spring"), head(lab), false);
  drag(head(course), head(course), false);
  head("Spring").querySelector(".more").click();
  check($("folderParent").options.length === 1, "Descendant offered as parent");
  close();
  drag(note(), head(lab));
  check(head(lab).parentElement.contains(note()), "Drop bubbled to ancestor");
  drag(head(course), $("folderRoot"));
  check(
    head("Physics / Lab").parentElement.contains(note()),
    "Moving branch back to root",
  );
  head("Physics").querySelector(".more").click();
  $("folderParent").selectedIndex = 1;
  await submit();
  head(course).querySelector("button").click();
  check(!note(), "Fold did not hide subtree");
  $("findNote").value = "lab";
  $("findNote").oninput();
  check(head(lab)?.parentElement.contains(note()), "Search lost parent path");
  $("findNote").value = "";
  $("findNote").oninput();
  check(!note(), "Search changed fold state");
  head(course).querySelector("button").click();
  note().querySelector(".more").click();
  check(
    $("destination").selectedOptions[0].text === lab,
    "Incomplete note path",
  );
  close();
  const saved = (await mac("boot")).shelf;
  const id = (name) => saved.folders.find((f) => f.name === name).id;
  check(
    saved.locations[fileID] === id("Lab"),
    "Lecture did not persist in Lab",
  );
  check(
    saved.folders.find((f) => f.name === "Physics").parent === id("Spring"),
    "Parent not saved",
  );
  return "ok";
}
