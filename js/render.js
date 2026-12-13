import { glyph, h, iconButton } from "./dom.js";
import { countLinks } from "./text.js";
import { addTile, editTile, skeletonTile, viewTile } from "./tiles.js";
import { privateHosts, siteHost } from "./top-sites.js";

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
    privateButton(group, actions),
    index > 0 ? iconButton("up", "Move group up", () => actions.onMoveGroup(group.id, -1)) : null,
    index < total - 1 ? iconButton("down", "Move group down", () => actions.onMoveGroup(group.id, 1)) : null,
    iconButton("trash", "Delete group", () => actions.onRemoveGroup(group.id), "icon-button danger")
  );
}

function privateButton(group, actions) {
  const label = group.private ? "Show this group in privacy mode" : "Hide this group in privacy mode";
  const button = iconButton(group.private ? "eyeOff" : "eye", label, () => actions.onTogglePrivate(group.id));
  button.setAttribute("aria-pressed", String(group.private));
  button.classList.toggle("active", group.private);
  return button;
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
        h("span", { class: "group-count", title: countLinks(group.links.length) }, String(group.links.length)),
        group.private ? h("span", { class: "group-private", title: "Hidden in privacy mode" }, glyph("eyeOff")) : null
      ),
      h("span", { class: "group-rule", "aria-hidden": "true" }),
      editing ? groupTools(group, index, total, actions) : null
    ),
    h("div", { class: "grid", id: gridId }, tiles)
  );
}

function topSitesSection(links, settings, actions) {
  const tiles = links.map((link) => {
    const tile = viewTile(link, settings.topSitesOpenIn);
    tile.dataset.search = searchText(link);
    return h(
      "div",
      { class: "tile-cell" },
      tile,
      iconButton("close", `Hide ${link.name} from frequently visited`, () => actions.onHideTopSite(link), "icon-button tile-dismiss")
    );
  });
  return topSitesFrame("group top-sites", tiles);
}

function topSitesFrame(className, tiles) {
  return h(
    "section",
    { class: className, "aria-labelledby": "top-sites-title" },
    h(
      "header",
      { class: "group-head" },
      h("h2", { class: "group-title", id: "top-sites-title" }, "Frequently visited"),
      h("span", { class: "group-rule", "aria-hidden": "true" })
    ),
    h("div", { class: "grid" }, tiles)
  );
}

function topSitesPlaceholder(count) {
  const tiles = Array.from({ length: count }, () => h("div", { class: "tile-cell" }, skeletonTile()));
  const section = topSitesFrame("group top-sites-loading", tiles);
  section.setAttribute("aria-busy", "true");
  return section;
}

export function visibleGroups(board, settings) {
  return settings.privacy ? board.groups.filter((group) => !group.private) : board.groups;
}

function visibleTopSites(topSites, board, settings) {
  if (!settings.privacy) return topSites;
  const hosts = new Set(privateHosts(board));
  return topSites.filter((link) => !hosts.has(siteHost(link.url)));
}

function topRow(topSites, placeholder, board, settings, editing, actions) {
  if (editing) return null;
  const shown = visibleTopSites(topSites, board, settings);
  if (shown.length) return topSitesSection(shown, settings, actions);
  return placeholder ? topSitesPlaceholder(placeholder) : null;
}

export function renderBoard(root, { board, settings, editing, actions, topSites = [], placeholder = 0 }) {
  root.removeAttribute("aria-busy");
  const top = topRow(topSites, placeholder, board, settings, editing, actions);
  if (!board.groups.length) {
    root.replaceChildren(...(top ? [top, emptyState(actions), h("p", { class: "no-results", hidden: true })] : [emptyState(actions)]));
    return;
  }
  const groups = visibleGroups(board, settings);
  const total = groups.length;
  const sections = groups.map((group, index) => groupSection(group, index, total, { settings, editing, actions }));
  if (top) sections.unshift(top);
  if (!groups.length && !editing && !top) sections.push(h("p", { class: "privacy-note" }, "Privacy mode hides everything on this board."));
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
  const loading = root.querySelector(".top-sites-loading") !== null;
  for (const group of root.querySelectorAll(".group:not(.top-sites-loading)")) {
    const suggested = group.classList.contains("top-sites");
    let visible = 0;
    for (const tile of group.querySelectorAll(".tile[data-search]")) {
      const match = !needle || tile.dataset.search.includes(needle);
      (tile.closest(".tile-cell") ?? tile).hidden = !match;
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
    note.hidden = !needle || shown > 0 || loading;
    note.textContent = `Nothing matches “${query.trim()}”`;
  }
  return first ?? fallback;
}
