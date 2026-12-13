import { createId, LIMITS, NEW_GROUP_NAME, UNTITLED_GROUP } from "./schema.js";

function copy(board) {
  return structuredClone(board);
}

function sameName(a, b) {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

export function findLink(board, linkId) {
  for (const group of board.groups) {
    const index = group.links.findIndex((link) => link.id === linkId);
    if (index !== -1) return { group, link: group.links[index], index };
  }
  return null;
}

export function linkCount(board) {
  return board.groups.reduce((sum, group) => sum + group.links.length, 0);
}

export function addGroup(board, name) {
  const next = copy(board);
  const group = { id: createId(), name: name.trim().slice(0, LIMITS.group) || UNTITLED_GROUP, collapsed: false, private: false, links: [] };
  next.groups.push(group);
  return { board: next, group };
}

export function renameGroup(board, groupId, name) {
  const next = copy(board);
  const group = next.groups.find((item) => item.id === groupId);
  const clean = name.trim().slice(0, LIMITS.group);
  if (group && clean) group.name = clean;
  return next;
}

export function moveGroup(board, groupId, delta) {
  const next = copy(board);
  const from = next.groups.findIndex((item) => item.id === groupId);
  const to = from + delta;
  if (from === -1 || to < 0 || to >= next.groups.length) return next;
  const [group] = next.groups.splice(from, 1);
  next.groups.splice(to, 0, group);
  return next;
}

export function removeGroup(board, groupId) {
  const next = copy(board);
  next.groups = next.groups.filter((item) => item.id !== groupId);
  return next;
}

export function setPrivate(board, groupId, hidden) {
  const next = copy(board);
  const group = next.groups.find((item) => item.id === groupId);
  if (group) group.private = hidden;
  return next;
}

export function setCollapsed(board, groupId, collapsed) {
  const next = copy(board);
  const group = next.groups.find((item) => item.id === groupId);
  if (group) group.collapsed = collapsed;
  return next;
}

export function saveLink(board, groupId, link) {
  const next = copy(board);
  const target = next.groups.find((item) => item.id === groupId);
  if (!target) return next;
  const found = findLink(next, link.id);
  if (found && found.group.id === target.id) {
    target.links[found.index] = { ...link };
    return next;
  }
  if (found) found.group.links.splice(found.index, 1);
  target.links.push({ ...link, id: link.id || createId() });
  return next;
}

export function removeLink(board, linkId) {
  const next = copy(board);
  const found = findLink(next, linkId);
  if (found) found.group.links.splice(found.index, 1);
  return next;
}

export function moveLink(board, linkId, groupId, index) {
  const next = copy(board);
  const found = findLink(next, linkId);
  const target = next.groups.find((item) => item.id === groupId);
  if (!found || !target) return next;
  let position = Math.max(0, Math.min(index, target.links.length));
  if (found.group.id === target.id && found.index < position) position -= 1;
  const [link] = found.group.links.splice(found.index, 1);
  target.links.splice(position, 0, link);
  return next;
}

export function restoreLink(board, group, index, link) {
  const next = copy(board);
  if (findLink(next, link.id)) return next;
  const target = next.groups.find((item) => item.id === group.id);
  if (target) {
    target.links.splice(Math.min(index, target.links.length), 0, structuredClone(link));
    return next;
  }
  next.groups.push({ ...structuredClone(group), links: [structuredClone(link)] });
  return next;
}

function withoutKnownLinks(group, board) {
  const known = new Set(board.groups.flatMap((item) => item.links.map((link) => link.id)));
  return { ...structuredClone(group), links: group.links.filter((link) => !known.has(link.id)).map((link) => structuredClone(link)) };
}

export function restoreGroup(board, group, index) {
  const next = copy(board);
  if (next.groups.some((item) => item.id === group.id)) return next;
  next.groups.splice(Math.max(0, Math.min(index, next.groups.length)), 0, withoutKnownLinks(group, next));
  return next;
}

export function restoreBoard(board, previous) {
  const next = copy(board);
  const known = new Set(next.groups.map((group) => group.id));
  const restored = previous.groups.filter((group) => !known.has(group.id)).map((group) => withoutKnownLinks(group, next));
  return { groups: [...restored, ...next.groups] };
}

export function addToInbox(board, link) {
  const next = copy(board);
  let group = next.groups.find((item) => sameName(item.name, NEW_GROUP_NAME));
  if (!group) {
    group = { id: createId(), name: NEW_GROUP_NAME, collapsed: false, private: false, links: [] };
    next.groups.unshift(group);
  }
  if (group.links.some((item) => item.url === link.url)) return { board: next, added: false };
  group.links.push({ ...link, id: link.id || createId() });
  return { board: next, added: true };
}

export function mergeBoards(current, incoming) {
  const next = copy(current);
  let added = 0;
  for (const source of incoming.groups) {
    const existing = next.groups.find((item) => sameName(item.name, source.name));
    if (!existing) {
      next.groups.push(structuredClone(source));
      added += source.links.length;
      continue;
    }
    if (source.private === true && source.links.length) existing.private = true;
    const known = new Set(existing.links.map((link) => link.url));
    for (const link of source.links) {
      if (known.has(link.url)) continue;
      existing.links.push(structuredClone(link));
      known.add(link.url);
      added += 1;
    }
  }
  return { board: next, added };
}
