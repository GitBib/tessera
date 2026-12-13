import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addGroup,
  addToInbox,
  mergeBoards,
  moveGroup,
  moveLink,
  removeGroup,
  removeLink,
  restoreBoard,
  restoreGroup,
  restoreLink,
  saveLink,
  setPrivate
} from "../js/ops.js";
import { NEW_GROUP_NAME } from "../js/schema.js";

function link(id, url = `https://${id}.example.org/`) {
  return { id, name: id, url, description: "", icon: "" };
}

function board() {
  return {
    groups: [
      { id: "a", name: "A", collapsed: false, links: [link("a1"), link("a2"), link("a3")] },
      { id: "b", name: "B", collapsed: false, links: [link("b1")] }
    ]
  };
}

const ids = (state) => state.groups.map((group) => [group.id, group.links.map((item) => item.id)]);

test("moveLink reorders within a group", () => {
  assert.deepEqual(ids(moveLink(board(), "a1", "a", 3)), [["a", ["a2", "a3", "a1"]], ["b", ["b1"]]]);
  assert.deepEqual(ids(moveLink(board(), "a3", "a", 0)), [["a", ["a3", "a1", "a2"]], ["b", ["b1"]]]);
  assert.deepEqual(ids(moveLink(board(), "a2", "a", 2)), [["a", ["a1", "a2", "a3"]], ["b", ["b1"]]]);
});

test("moveLink moves between groups and clamps the index", () => {
  assert.deepEqual(ids(moveLink(board(), "a2", "b", 0)), [["a", ["a1", "a3"]], ["b", ["a2", "b1"]]]);
  assert.deepEqual(ids(moveLink(board(), "a2", "b", Infinity)), [["a", ["a1", "a3"]], ["b", ["b1", "a2"]]]);
});

test("operations do not mutate the input", () => {
  const source = board();
  const snapshot = structuredClone(source);
  moveLink(source, "a1", "b", 0);
  removeLink(source, "a1");
  moveGroup(source, "a", 1);
  addGroup(source, "C");
  assert.deepEqual(source, snapshot);
});

test("saveLink edits in place or moves to another group", () => {
  const edited = saveLink(board(), "a", { ...link("a2"), name: "renamed" });
  assert.equal(edited.groups[0].links[1].name, "renamed");
  const moved = saveLink(board(), "b", { ...link("a2"), name: "moved" });
  assert.deepEqual(ids(moved), [["a", ["a1", "a3"]], ["b", ["b1", "a2"]]]);
  const added = saveLink(board(), "b", { name: "new", url: "https://new.example.org/", description: "", icon: "" });
  assert.equal(added.groups[1].links.length, 2);
  assert.ok(added.groups[1].links[1].id);
});

test("addToInbox creates the inbox group once and skips duplicates", () => {
  const first = addToInbox(board(), link("x"));
  assert.equal(first.added, true);
  assert.equal(first.board.groups[0].name, NEW_GROUP_NAME);
  const second = addToInbox(first.board, { ...link("y"), url: "https://x.example.org/" });
  assert.equal(second.added, false);
  assert.equal(second.board.groups.filter((group) => group.name === NEW_GROUP_NAME).length, 1);
});

test("mergeBoards merges same-named groups by url", () => {
  const incoming = {
    groups: [
      { id: "n1", name: "a", collapsed: false, links: [link("a1"), link("a9")] },
      { id: "n2", name: "C", collapsed: false, links: [link("c1")] }
    ]
  };
  const { board: merged, added } = mergeBoards(board(), incoming);
  assert.equal(added, 2);
  assert.deepEqual(ids(merged), [["a", ["a1", "a2", "a3", "a9"]], ["b", ["b1"]], ["n2", ["c1"]]]);
});

test("restoreLink puts a deleted tile back without undoing later edits", () => {
  const start = board();
  const { group, index, link: removed } = structuredClone({ group: start.groups[0], index: 1, link: start.groups[0].links[1] });
  let state = removeLink(start, "a2");
  state = moveLink(state, "b1", "a", 0);
  state = restoreLink(state, group, index, removed);
  assert.deepEqual(ids(state), [["a", ["b1", "a2", "a1", "a3"]], ["b", []]]);
  assert.deepEqual(ids(restoreLink(state, group, index, removed)), ids(state));
});

test("restoreLink recreates a group that was deleted meanwhile", () => {
  const start = board();
  const group = structuredClone(start.groups[1]);
  const state = restoreLink(removeGroup(start, "b"), group, 0, group.links[0]);
  assert.deepEqual(ids(state), [["a", ["a1", "a2", "a3"]], ["b", ["b1"]]]);
});

test("restoreGroup and restoreBoard never duplicate a tile that survived elsewhere", () => {
  const start = board();
  const removed = structuredClone(start.groups[1]);
  const moved = saveLink(addGroup(removeGroup(start, "b"), "Elsewhere").board, start.groups[0].id, link("b1"));
  const restored = restoreGroup(moved, removed, 1);
  assert.equal(restored.groups.flatMap((group) => group.links).filter((item) => item.id === "b1").length, 1);
  const again = restoreBoard(moved, start);
  assert.equal(again.groups.flatMap((group) => group.links).filter((item) => item.id === "b1").length, 1);
  assert.deepEqual(restoreGroup(board(), { id: "z", name: "Z", collapsed: false, links: [] }, -1).groups[0].id, "z");
});

test("restoreGroup and restoreBoard keep groups added after the deletion", () => {
  const start = board();
  const removed = structuredClone(start.groups[0]);
  const withNew = addGroup(removeGroup(start, "a"), "C").board;
  assert.deepEqual(restoreGroup(withNew, removed, 0).groups.map((group) => group.name), ["A", "B", "C"]);
  const cleared = addGroup({ groups: [] }, "D").board;
  assert.deepEqual(restoreBoard(cleared, start).groups.map((group) => group.name), ["A", "B", "D"]);
});

test("setPrivate marks a group for privacy mode without touching others", () => {
  const start = board();
  const marked = setPrivate(start, "b", true);
  assert.equal(marked.groups[1].private, true);
  assert.equal(marked.groups[0].private, undefined);
  assert.equal(start.groups[1].private, undefined);
  assert.equal(setPrivate(marked, "b", false).groups[1].private, false);
  assert.equal(addGroup(start, "C").group.private, false);
});

test("mergeBoards marks a same-named group private when the incoming one is", () => {
  const incoming = { groups: [{ name: "a", private: true, links: [link("x")] }] };
  assert.equal(mergeBoards(board(), incoming).board.groups[0].private, true);
  const empty = { groups: [{ name: "a", private: true, links: [] }] };
  assert.equal(mergeBoards(board(), empty).board.groups[0].private, undefined);
});
