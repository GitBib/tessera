export function cacheLayout({ board, settings }) {
  if (settings) {
    localStorage.setItem("tessera-theme", settings.theme);
    localStorage.setItem("tessera-size", settings.tileSize);
    localStorage.setItem("tessera-clock", settings.clock ? "on" : "off");
  }
  if (board) localStorage.setItem("tessera-empty", board.groups.length ? "no" : "yes");
}
