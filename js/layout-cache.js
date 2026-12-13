export function cacheLayout({ board, settings }) {
  if (settings) {
    localStorage.setItem("tessera-theme", settings.theme);
    localStorage.setItem("tessera-size", settings.tileSize);
    localStorage.setItem("tessera-clock", settings.clock ? "on" : "off");
  }
  if (board) localStorage.setItem("tessera-empty", board.groups.length ? "no" : "yes");
}

export function cacheTopSitesShown(count) {
  localStorage.setItem("tessera-top-shown", String(count));
}

export function cachedTopSitesShown(fallback) {
  const count = Number.parseInt(localStorage.getItem("tessera-top-shown") ?? "", 10);
  return Number.isInteger(count) && count >= 0 ? count : fallback;
}
