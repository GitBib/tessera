const BOARD = "tessera-board";
const SETTINGS = "tessera-settings";
const COPY_LIMIT = 2_000_000;

function keepCopy(key, value) {
  try {
    const text = JSON.stringify(value);
    if (text.length > COPY_LIMIT) localStorage.removeItem(key);
    else if (localStorage.getItem(key) !== text) localStorage.setItem(key, text);
  } catch {
    localStorage.removeItem(key);
  }
}

function readCopy(key) {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export function cacheLayout({ board, settings }) {
  if (settings) {
    localStorage.setItem("tessera-theme", settings.theme);
    localStorage.setItem("tessera-size", settings.tileSize);
    localStorage.setItem("tessera-clock", settings.clock ? "on" : "off");
    keepCopy(SETTINGS, settings);
  }
  if (board) {
    localStorage.setItem("tessera-empty", board.groups.length ? "no" : "yes");
    keepCopy(BOARD, board);
  }
}

export function cachedBoardAndSettings() {
  const board = readCopy(BOARD);
  const settings = readCopy(SETTINGS);
  return board && settings ? { board, settings } : null;
}

export function cacheTopSitesShown(count) {
  localStorage.setItem("tessera-top-shown", String(count));
}

export function cachedTopSitesShown(fallback) {
  const count = Number.parseInt(localStorage.getItem("tessera-top-shown") ?? "", 10);
  return Number.isInteger(count) && count >= 0 ? count : fallback;
}
