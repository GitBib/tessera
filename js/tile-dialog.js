import { confirmAction, waitClose, wireDialog } from "./dialogs.js";
import { h } from "./dom.js";
import { BUNDLED_ICONS, iconLabel, iconPath, iconSlug, suggestIcon } from "./icons.js";
import { hostOf, LIMITS, safeIcon, safeUrl, urlFromInput } from "./schema.js";
import { renderIcon } from "./tiles.js";

const NEW_GROUP = "__new__";
const ICON_SIZE = 128;
const MAX_UPLOAD = 5 * 1024 * 1024;
const DEFAULT_GROUP_NAME = "Links";
const PREVIEW_DELAY_MS = 700;

const state = {
  mode: "set",
  setIcon: "",
  fileIcon: "",
  auto: true,
  previewTimer: 0,
  result: null
};

function elements() {
  const form = document.getElementById("tile-form");
  return {
    dialog: document.getElementById("tile-dialog"),
    form,
    title: document.getElementById("tile-dialog-title"),
    name: form.elements.name,
    url: form.elements.url,
    description: form.elements.description,
    group: document.getElementById("tile-group"),
    newGroupField: document.getElementById("tile-new-group-field"),
    newGroup: form.elements.newGroup,
    urlError: document.getElementById("tile-url-error"),
    preview: document.getElementById("tile-preview-icon"),
    tabs: document.getElementById("icon-tabs"),
    filter: document.getElementById("icon-filter"),
    grid: document.getElementById("icon-grid"),
    iconUrl: document.getElementById("icon-url"),
    iconFile: document.getElementById("icon-file"),
    remove: document.getElementById("tile-delete")
  };
}

function currentIcon(ui) {
  if (state.mode === "set") return state.setIcon;
  if (state.mode === "url") return safeUrl(ui.iconUrl.value) || "";
  if (state.mode === "file") return state.fileIcon;
  return "";
}

function updatePreview(ui) {
  const name = ui.name.value.trim() || hostOf(urlFromInput(ui.url.value) || "") || "?";
  renderIcon(ui.preview, { name, icon: currentIcon(ui) });
}

function selectTab(ui, mode) {
  state.mode = mode;
  for (const tab of ui.tabs.querySelectorAll("[data-tab]")) {
    tab.setAttribute("aria-selected", String(tab.dataset.tab === mode));
  }
  for (const panel of ui.form.querySelectorAll("[data-panel]")) {
    panel.hidden = panel.dataset.panel !== mode;
  }
  updatePreview(ui);
}

function markSelected(ui) {
  const slug = iconSlug(state.setIcon);
  for (const option of ui.grid.children) {
    option.setAttribute("aria-selected", String(option.dataset.slug === slug));
  }
}

function buildGrid(ui) {
  ui.grid.replaceChildren(
    ...BUNDLED_ICONS.map((slug) =>
      h(
        "button",
        {
          type: "button",
          class: "icon-option",
          role: "option",
          title: iconLabel(slug),
          dataset: { slug },
          onclick: () => {
            state.auto = false;
            state.setIcon = iconPath(slug);
            markSelected(ui);
            updatePreview(ui);
          }
        },
        h("img", { src: iconPath(slug), alt: "", loading: "lazy", decoding: "async" }),
        h("span", {}, iconLabel(slug))
      )
    )
  );
}

function filterGrid(ui) {
  const needle = ui.filter.value.trim().toLowerCase().replace(/\s+/g, "-");
  for (const option of ui.grid.children) {
    option.hidden = needle !== "" && !option.dataset.slug.includes(needle) && !option.title.toLowerCase().includes(needle);
  }
}

function autoSuggest(ui) {
  if (!state.auto) return;
  const suggestion = suggestIcon(ui.name.value, urlFromInput(ui.url.value) || "");
  state.setIcon = suggestion;
  if (suggestion && state.mode === "letters") selectTab(ui, "set");
  markSelected(ui);
  if (ui.dialog.open) ui.grid.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  updatePreview(ui);
}

async function imageToDataUrl(file) {
  if (file.size > MAX_UPLOAD) throw new Error("The image is larger than 5 MB");
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const width = image.naturalWidth || ICON_SIZE;
    const height = image.naturalHeight || ICON_SIZE;
    const scale = Math.min(1, ICON_SIZE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    return png.length <= LIMITS.dataUrl ? png : canvas.toDataURL("image/webp", 0.85);
  } finally {
    URL.revokeObjectURL(source);
  }
}

function fillGroups(ui, groups, groupId) {
  ui.group.replaceChildren(
    ...groups.map((group) => h("option", { value: group.id }, group.name)),
    h("option", { value: NEW_GROUP }, "New group…")
  );
  ui.group.value = groups.some((group) => group.id === groupId) ? groupId : groups[0]?.id || NEW_GROUP;
  ui.newGroup.value = groups.length ? "" : DEFAULT_GROUP_NAME;
  ui.newGroupField.hidden = ui.group.value !== NEW_GROUP;
}

function setInitialIcon(ui, icon, existing) {
  state.setIcon = "";
  state.fileIcon = "";
  ui.iconUrl.value = "";
  ui.iconFile.value = "";
  ui.filter.value = "";
  filterGrid(ui);
  if (iconSlug(icon)) {
    state.setIcon = icon;
    selectTab(ui, "set");
  } else if (icon.startsWith("data:")) {
    state.fileIcon = icon;
    selectTab(ui, "file");
  } else if (icon) {
    ui.iconUrl.value = icon;
    selectTab(ui, "url");
  } else {
    selectTab(ui, existing ? "letters" : "set");
  }
  markSelected(ui);
}

export function wireTileDialog() {
  const ui = elements();
  wireDialog(ui.dialog);
  buildGrid(ui);
  ui.tabs.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-tab]");
    if (!tab) return;
    state.auto = false;
    selectTab(ui, tab.dataset.tab);
  });
  ui.filter.addEventListener("input", () => filterGrid(ui));
  ui.name.addEventListener("input", () => {
    autoSuggest(ui);
    updatePreview(ui);
  });
  ui.url.addEventListener("input", () => {
    ui.urlError.textContent = "";
    autoSuggest(ui);
  });
  ui.iconUrl.addEventListener("input", () => {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(() => updatePreview(ui), PREVIEW_DELAY_MS);
  });
  ui.group.addEventListener("change", () => {
    ui.newGroupField.hidden = ui.group.value !== NEW_GROUP;
    if (!ui.newGroupField.hidden) ui.newGroup.focus();
  });
  ui.iconFile.addEventListener("change", async () => {
    const [file] = ui.iconFile.files;
    if (!file) return;
    try {
      state.fileIcon = safeIcon(await imageToDataUrl(file));
      state.auto = false;
    } catch (error) {
      state.fileIcon = "";
      ui.urlError.textContent = "";
      ui.iconFile.value = "";
      ui.iconFile.setCustomValidity(error.message || "The image could not be read");
      ui.iconFile.reportValidity();
      ui.iconFile.setCustomValidity("");
    }
    updatePreview(ui);
  });
  ui.remove.addEventListener("click", async () => {
    const name = ui.name.value.trim() || "This tile";
    if (await confirmAction({ title: "Delete tile?", text: `“${name}” will be removed from the board.` })) {
      state.result = { deleted: true };
      ui.dialog.close("ok");
    }
  });
  ui.form.addEventListener("submit", (event) => {
    event.preventDefault();
    const url = urlFromInput(ui.url.value);
    if (!url) {
      ui.urlError.textContent = "Enter a web address, for example https://example.com";
      ui.url.focus();
      return;
    }
    const creatingGroup = ui.group.value === NEW_GROUP;
    const newGroupName = ui.newGroup.value.trim();
    if (creatingGroup && !newGroupName) {
      ui.newGroup.focus();
      return;
    }
    state.result = {
      groupId: creatingGroup ? null : ui.group.value,
      groupName: creatingGroup ? null : ui.group.selectedOptions[0]?.textContent || DEFAULT_GROUP_NAME,
      newGroupName: creatingGroup ? newGroupName : null,
      link: {
        name: ui.name.value.trim().slice(0, LIMITS.name) || hostOf(url),
        url,
        description: ui.description.value.trim().slice(0, LIMITS.description),
        icon: safeIcon(currentIcon(ui))
      }
    };
    ui.dialog.close("ok");
  });
}

export async function openTileDialog({ groups, groupId, link }) {
  const ui = elements();
  const existing = Boolean(link?.id);
  state.result = null;
  state.auto = !existing && !link?.icon;
  clearTimeout(state.previewTimer);
  ui.title.textContent = existing ? "Edit tile" : "New tile";
  ui.name.value = link?.name || "";
  ui.url.value = link?.url || "";
  ui.description.value = link?.description || "";
  ui.urlError.textContent = "";
  ui.remove.hidden = !existing;
  fillGroups(ui, groups, groupId);
  setInitialIcon(ui, link?.icon || "", existing);
  if (state.auto && (link?.name || link?.url)) autoSuggest(ui);
  updatePreview(ui);
  ui.dialog.returnValue = "";
  ui.dialog.showModal();
  ui.grid.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  (existing || !link?.url ? ui.name : ui.description).focus();
  await waitClose(ui.dialog);
  clearTimeout(state.previewTimer);
  return state.result;
}
