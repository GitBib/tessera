import { glyph, h, iconButton } from "./dom.js";
import { countLinks } from "./text.js";
import { addTile, editTile, viewTile } from "./tiles.js";

const MOSAIC = Object.freeze([1, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1]);

function searchText(link) {
  return `${link.name} ${link.description} ${link.url}`.toLocaleLowerCase();
}

function emptyState(actions) {
  return h(
    "section",
    { class: "empty" },
    h(
      "div",
      { class: "empty-mosaic", "aria-hidden": "true" },
      MOSAIC.map((filled, index) => h("i", { class: filled ? `t${index % 5}` : "gap" }))
    ),
    h("h1", {}, "Your board is empty"),
    h(
      "p",
      {},
      "Add the sites and services you use as tiles and sort them into groups. The board opens in every new tab and from the Tessera toolbar button."
    ),
    h(
      "div",
      { class: "empty-actions" },
      h("button", { type: "button", class: "button primary", onclick: actions.onAddLink }, glyph("plus"), "Add a tile"),
      h("button", { type: "button", class: "button", onclick: actions.onImport }, glyph("upload"), "Import from file")
    ),
    h("p", { class: "hint" }, "You can also right-click a page, a tab or a link and choose “Add to Tessera”.")
  );
}

function groupTools(group, index, total, actions) {
  return h(
    "div",
    { class: "group-tools" },
    iconButton("plus", "Add a tile to this group", () => actions.onAddLink(group.id)),
    iconButton("rename", "Rename group", () => actions.onRenameGroup(group.id)),
    index > 0 ? iconButton("up", "Move group up", () => actions.onMoveGroup(group.id, -1)) : null,
    index < total - 1 ? iconButton("down", "Move group down", () => actions.onMoveGroup(group.id, 1)) : null,
    iconButton("trash", "Delete group", () => actions.onRemoveGroup(group.id), "icon-button danger")
  );
}

function groupSection(group, index, total, { settings, editing, actions }) {
  const gridId = `grid-${group.id}`;
  const tiles = group.links.map((link) => {
    const tile = editing
      ? editTile(link, { onEdit: actions.onEditLink, onDelete: actions.onRemoveLink })
      : viewTile(link, settings.openIn);
    tile.dataset.search = searchText(link);
    return tile;
  });
  if (editing) tiles.push(addTile(() => actions.onAddLink(group.id)));
  return h(
    "section",
    { class: group.collapsed ? "group collapsed" : "group", dataset: { id: group.id } },
    h(
      "header",
      { class: "group-head" },
      h(
        "button",
        {
          type: "button",
          class: "group-toggle",
          "aria-expanded": String(!group.collapsed),
          "aria-controls": gridId,
          onclick: () => actions.onToggleGroup(group.id)
        },
        glyph("chevron", "glyph chevron"),
        h("h2", {}, group.name),
        h("span", { class: "group-count", title: countLinks(group.links.length) }, String(group.links.length))
      ),
      h("span", { class: "group-rule", "aria-hidden": "true" }),
      editing ? groupTools(group, index, total, actions) : null
    ),
    h("div", { class: "grid", id: gridId }, tiles)
  );
}

function topSitesSection(links, settings) {
  const tiles = links.map((link) => {
    const tile = viewTile(link, settings.openIn);
    tile.dataset.search = searchText(link);
    return tile;
  });
  return h(
    "section",
    { class: "group top-sites", "aria-labelledby": "top-sites-title" },
    h(
      "header",
      { class: "group-head" },
      h("h2", { class: "group-title", id: "top-sites-title" }, "Frequently visited"),
      h("span", { class: "group-rule", "aria-hidden": "true" })
    ),
    h("div", { class: "grid" }, tiles)
  );
}

export function renderBoard(root, { board, settings, editing, actions, topSites = [] }) {
  root.removeAttribute("aria-busy");
  const top = !editing && topSites.length ? topSitesSection(topSites, settings) : null;
  if (!board.groups.length) {
    root.replaceChildren(...(top ? [top, emptyState(actions), h("p", { class: "no-results", hidden: true })] : [emptyState(actions)]));
    return;
  }
  const total = board.groups.length;
  const sections = board.groups.map((group, index) => groupSection(group, index, total, { settings, editing, actions }));
  if (top) sections.unshift(top);
  if (editing) {
    sections.push(h("button", { type: "button", class: "button add-group", onclick: actions.onAddGroup }, glyph("plus"), "New group"));
  }
  sections.push(h("p", { class: "no-results", hidden: true }));
  root.replaceChildren(...sections);
}

export function applyFilter(root, query) {
  const needle = query.trim().toLocaleLowerCase();
  root.classList.toggle("searching", needle !== "");
  let first = null;
  let fallback = null;
  let shown = 0;
  for (const group of root.querySelectorAll(".group")) {
    const suggested = group.classList.contains("top-sites");
    let visible = 0;
    for (const tile of group.querySelectorAll(".tile[data-search]")) {
      const match = !needle || tile.dataset.search.includes(needle);
      tile.hidden = !match;
      if (match) {
        visible += 1;
        if (suggested) fallback ??= tile;
        else first ??= tile;
      }
    }
    const adder = group.querySelector(".tile-add");
    if (adder) adder.hidden = needle !== "";
    group.hidden = needle !== "" && visible === 0;
    shown += visible;
  }
  const note = root.querySelector(".no-results");
  if (note) {
    note.hidden = !needle || shown > 0;
    note.textContent = `Nothing matches “${query.trim()}”`;
  }
  return first ?? fallback;
}
