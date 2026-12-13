function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

export function countGroups(count) {
  return plural(count, "group", "groups");
}

export function countLinks(count) {
  return plural(count, "tile", "tiles");
}
