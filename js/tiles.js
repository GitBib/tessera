import { glyph, h, iconButton } from "./dom.js";
import { hostOf } from "./schema.js";

const SMALT = Object.freeze(["#2B4DA3", "#1F7A6E", "#A87A12", "#A4462F", "#5E6B2E", "#6B3F8F", "#3D5A73", "#8C5A3C"]);

export function initials(name) {
  const words = (name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (Array.from(words[0])[0] + Array.from(words[1])[0]).toUpperCase();
  const [first = "?", second = ""] = Array.from(words[0] || "?");
  return first.toUpperCase() + second;
}

export function smaltColor(name) {
  let hash = 0;
  for (const char of name || "") hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return SMALT[hash % SMALT.length];
}

function renderLetters(container, name) {
  container.classList.add("letters");
  container.style.setProperty("--smalt", smaltColor(name));
  container.replaceChildren(h("span", {}, initials(name)));
}

export function renderIcon(container, link) {
  container.classList.remove("letters");
  container.style.removeProperty("--smalt");
  container.replaceChildren();
  if (!link.icon) {
    renderLetters(container, link.name);
    return;
  }
  const image = h("img", { src: link.icon, alt: "", decoding: "async", draggable: "false" });
  image.addEventListener("error", () => renderLetters(container, link.name), { once: true });
  container.append(image);
}

function tileBody(link) {
  const icon = h("span", { class: "tile-icon" });
  renderIcon(icon, link);
  return [
    icon,
    h(
      "span",
      { class: "tile-text" },
      h("span", { class: "tile-name" }, link.name),
      h("span", { class: "tile-desc" }, link.description || hostOf(link.url))
    )
  ];
}

export function skeletonTile() {
  return h(
    "div",
    { class: "tile tile-skeleton", "aria-hidden": "true" },
    h("span", { class: "tile-icon" }),
    h("span", { class: "tile-text" }, h("span", { class: "tile-name" }, " "), h("span", { class: "tile-desc" }, " "))
  );
}

export function viewTile(link, openIn) {
  return h(
    "a",
    {
      class: "tile",
      href: link.url,
      title: link.url,
      target: openIn === "new" ? "_blank" : null,
      rel: openIn === "new" ? "noopener noreferrer" : "noreferrer",
      dataset: { id: link.id }
    },
    tileBody(link)
  );
}

export function editTile(link, { onEdit, onDelete }) {
  const tile = h(
    "div",
    {
      class: "tile editing",
      tabindex: "0",
      role: "button",
      draggable: "true",
      title: "Edit tile",
      "aria-label": `Edit “${link.name}”`,
      dataset: { id: link.id },
      onclick: () => onEdit(link.id),
      onkeydown: (event) => {
        if (event.target !== tile) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onEdit(link.id);
        } else if (event.key === "Delete" || event.key === "Backspace") {
          event.preventDefault();
          onDelete(link.id);
        }
      }
    },
    h("span", { class: "tile-grip" }, glyph("grip")),
    tileBody(link),
    iconButton(
      "close",
      "Delete tile",
      (event) => {
        event.stopPropagation();
        onDelete(link.id);
      },
      "icon-button tile-remove"
    )
  );
  return tile;
}

export function addTile(onAdd) {
  return h(
    "button",
    { type: "button", class: "tile tile-add", onclick: onAdd },
    h("span", { class: "tile-icon" }, glyph("plus")),
    h("span", { class: "tile-text" }, h("span", { class: "tile-name" }, "Add a tile"))
  );
}
