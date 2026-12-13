import { loadStoredBoard, normalizeSettings } from "./schema.js";

export async function loadBoard() {
  const { board } = await browser.storage.local.get("board");
  return loadStoredBoard(board);
}

export async function loadSettings() {
  const { settings } = await browser.storage.local.get("settings");
  return normalizeSettings(settings);
}

export async function saveBoard(board, rev = crypto.randomUUID()) {
  await browser.storage.local.set({ board: { ...board, rev } });
  return rev;
}

export async function saveSettings(settings) {
  await browser.storage.local.set({ settings: normalizeSettings(settings) });
}

export function watchStorage({ onBoard, onSettings }) {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.board) onBoard(loadStoredBoard(changes.board.newValue), changes.board.newValue?.rev);
    if (changes.settings) onSettings(normalizeSettings(changes.settings.newValue));
  });
}
