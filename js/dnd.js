const TILE_TYPE = "application/x-tessera-tile";

function clearMarkers(root) {
  for (const element of root.querySelectorAll(".drop-before, .drop-end, .drop-target")) {
    element.classList.remove("drop-before", "drop-end", "drop-target");
  }
}

function dropIndex(grid, x, y) {
  const tiles = [...grid.querySelectorAll(".tile[data-id]")];
  for (const [index, tile] of tiles.entries()) {
    const rect = tile.getBoundingClientRect();
    if (y < rect.top) return { index, tiles };
    if (y <= rect.bottom && x < rect.left + rect.width / 2) return { index, tiles };
  }
  return { index: tiles.length, tiles };
}

function externalUrl(transfer) {
  const mozUrl = transfer.getData("text/x-moz-url");
  if (mozUrl) {
    const [url, title = ""] = mozUrl.split(/\r?\n/);
    return { url, title };
  }
  const list = transfer.getData("text/uri-list");
  const url = list.split(/\r?\n/).find((line) => line && !line.startsWith("#"));
  return url ? { url, title: "" } : null;
}

function hasExternalUrl(transfer) {
  return transfer.types.includes("text/uri-list") || transfer.types.includes("text/x-moz-url");
}

export function wireDragAndDrop(root, { isEditing, onMove, onDropUrl }) {
  let dragged = null;
  let ownDrag = false;

  const target = (event) => {
    const group = event.target.closest(".group");
    if (!group) return null;
    const grid = group.querySelector(".grid");
    const collapsed = group.classList.contains("collapsed");
    const { index, tiles } = collapsed ? { index: Infinity, tiles: [] } : dropIndex(grid, event.clientX, event.clientY);
    return { group, grid, index, tiles, collapsed };
  };

  root.addEventListener("dragstart", (event) => {
    const tile = event.target.closest?.(".tile");
    ownDrag = Boolean(tile);
    if (!tile || !tile.classList.contains("editing") || !isEditing()) return;
    dragged = tile.dataset.id;
    event.dataTransfer.setData(TILE_TYPE, dragged);
    event.dataTransfer.effectAllowed = "move";
    tile.classList.add("dragging");
    root.classList.add("drag-active");
  });

  const reset = () => {
    dragged = null;
    ownDrag = false;
    root.classList.remove("drag-active");
    for (const tile of root.querySelectorAll(".dragging")) tile.classList.remove("dragging");
    clearMarkers(root);
  };

  root.addEventListener("dragend", reset);

  root.addEventListener("dragover", (event) => {
    const internal = dragged !== null && event.dataTransfer.types.includes(TILE_TYPE);
    const external = !ownDrag && hasExternalUrl(event.dataTransfer);
    if (!internal && !external) return;
    const spot = target(event);
    event.preventDefault();
    event.dataTransfer.dropEffect = internal ? "move" : "copy";
    clearMarkers(root);
    if (!spot) return;
    if (spot.collapsed || external) {
      spot.group.classList.add("drop-target");
      return;
    }
    const marker = spot.tiles[spot.index];
    if (marker) marker.classList.add("drop-before");
    else spot.grid.classList.add("drop-end");
  });

  root.addEventListener("dragleave", (event) => {
    if (!root.contains(event.relatedTarget)) clearMarkers(root);
  });

  root.addEventListener("drop", (event) => {
    const spot = target(event);
    const moving = dragged;
    const own = ownDrag;
    reset();
    if (moving !== null && event.dataTransfer.types.includes(TILE_TYPE)) {
      event.preventDefault();
      if (spot) onMove(moving, spot.group.dataset.id, spot.index);
      return;
    }
    if (own || !hasExternalUrl(event.dataTransfer)) return;
    event.preventDefault();
    const found = externalUrl(event.dataTransfer);
    if (found) onDropUrl(spot?.group.dataset.id || null, found.url, found.title);
  });
}
