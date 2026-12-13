import { confirmAction, wireDialog } from "./dialogs.js";
import { glyph } from "./dom.js";
import { exportData, ImportError, parseImport } from "./schema.js";
import { countGroups, countLinks } from "./text.js";

const MAX_IMPORT = 20 * 1024 * 1024;

function download(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function today() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function wireSettings({ getState, onSettings, onImport, onClear }) {
  const dialog = document.getElementById("settings-dialog");
  const form = document.getElementById("settings-form");
  const review = document.getElementById("import-review");
  const summary = document.getElementById("import-summary");
  const error = document.getElementById("import-error");
  const fileInput = document.getElementById("import-file");
  const exportButton = document.getElementById("export-button");
  let pending = null;

  wireDialog(dialog);
  exportButton.append(glyph("download"), "Export to file");
  document.getElementById("import-label").append(glyph("upload"), "Import from file");

  const resetImport = () => {
    pending = null;
    review.hidden = true;
    fileInput.value = "";
  };

  form.addEventListener("change", (event) => {
    if (event.target === fileInput) return;
    showSettingsError("");
    const { settings } = getState();
    onSettings({
      ...settings,
      theme: form.elements.theme.value,
      tileSize: form.elements.tileSize.value,
      openIn: form.elements.openIn.value,
      clock: form.elements.clock.checked,
      topSites: form.elements.topSites.checked,
      topSitesCount: Number(form.elements.topSitesCount.value),
      topSitesOpenIn: form.elements.topSitesOpenIn.value,
      topSitesPrivate: form.elements.topSitesPrivate.checked
    });
  });

  form.elements.topSitesCount.addEventListener("input", () => {
    document.getElementById("top-sites-count-value").textContent = form.elements.topSitesCount.value;
  });

  document.getElementById("top-sites-restore").addEventListener("click", () => {
    const { settings } = getState();
    onSettings({ ...settings, topSitesHidden: [] });
  });

  exportButton.addEventListener("click", () => {
    const { board, settings } = getState();
    download(`tessera-${today()}.json`, exportData(board, settings));
  });

  fileInput.addEventListener("change", async () => {
    const [file] = fileInput.files;
    error.textContent = "";
    if (!file) return;
    try {
      if (file.size > MAX_IMPORT) throw new ImportError("The file is too large for a Tessera backup");
      pending = parseImport(await file.text());
      const { groups, links, skipped } = pending.stats;
      const lost = skipped ? ` Skipped ${skipped} without a valid http(s) address.` : "";
      summary.textContent = `The file has ${countGroups(groups)} and ${countLinks(links)}.${lost}`;
      review.hidden = false;
      document.getElementById("import-merge").focus();
    } catch (problem) {
      resetImport();
      error.textContent = problem instanceof ImportError ? problem.message : "The file could not be read";
    }
  });

  document.getElementById("import-merge").addEventListener("click", () => {
    const data = pending;
    resetImport();
    if (!data) return;
    dialog.close();
    onImport("merge", data);
  });

  document.getElementById("import-replace").addEventListener("click", async () => {
    if (!pending) return;
    const data = pending;
    const ok = await confirmAction({
      title: "Replace everything?",
      text: "Your current groups and tiles will be deleted and replaced with the contents of the file.",
      action: "Replace"
    });
    if (ok) {
      resetImport();
      dialog.close();
      onImport("replace", data);
    }
  });

  document.getElementById("import-cancel").addEventListener("click", resetImport);

  document.getElementById("clear-board").addEventListener("click", async () => {
    const ok = await confirmAction({
      title: "Delete all groups and tiles?",
      text: "The board will be empty. Export a backup first if you might want them back."
    });
    if (!ok) return;
    dialog.close();
    onClear();
  });

  dialog.addEventListener("close", () => {
    resetImport();
    error.textContent = "";
    showSettingsError("");
  });
}

export function fillSettingsForm(settings) {
  const form = document.getElementById("settings-form");
  form.elements.theme.value = settings.theme;
  form.elements.tileSize.value = settings.tileSize;
  form.elements.openIn.value = settings.openIn;
  form.elements.clock.checked = settings.clock;
  form.elements.topSites.checked = settings.topSites;
  form.elements.topSitesCount.value = String(settings.topSitesCount);
  form.elements.topSitesOpenIn.value = settings.topSitesOpenIn;
  form.elements.topSitesPrivate.checked = settings.topSitesPrivate;
  document.getElementById("top-sites-count-value").textContent = String(settings.topSitesCount);
  document.getElementById("top-sites-options").hidden = !settings.topSites;
  const hidden = settings.topSitesHidden.length;
  const restore = document.getElementById("top-sites-restore").closest(".setting");
  restore.hidden = hidden === 0;
  document.getElementById("top-sites-hidden-label").textContent = hidden === 1 ? "1 site hidden" : `${hidden} sites hidden`;
}

export function showSettingsError(message) {
  document.getElementById("top-sites-error").textContent = message;
}

export function openSettings(settings) {
  fillSettingsForm(settings);
  document.getElementById("settings-dialog").showModal();
}

export function openImportPicker() {
  document.getElementById("import-file").click();
}
