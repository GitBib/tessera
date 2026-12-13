import { glyph, h } from "./dom.js";

const TOAST_MS = 3200;

export function wireDialog(dialog) {
  for (const button of dialog.querySelectorAll("[data-close]")) {
    if (button.classList.contains("icon-button") && !button.firstChild) button.append(glyph("close"));
    button.addEventListener("click", () => dialog.close("cancel"));
  }
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close("cancel");
  });
}

export function waitClose(dialog) {
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
  });
}

export async function confirmAction({ title, text, action = "Delete" }) {
  const dialog = document.getElementById("confirm-dialog");
  document.getElementById("confirm-title").textContent = title;
  document.getElementById("confirm-text").textContent = text;
  document.getElementById("confirm-ok").textContent = action;
  dialog.returnValue = "";
  dialog.showModal();
  dialog.querySelector('[value="cancel"]').focus();
  return (await waitClose(dialog)) === "ok";
}

export async function askGroupName({ title, value = "" }) {
  const dialog = document.getElementById("group-dialog");
  const form = document.getElementById("group-form");
  const input = form.elements.name;
  document.getElementById("group-dialog-title").textContent = title;
  input.value = value;
  dialog.returnValue = "";
  dialog.showModal();
  input.select();
  const result = await waitClose(dialog);
  const name = input.value.trim();
  return result === "ok" && name ? name : null;
}

export function wireGroupForm() {
  const dialog = document.getElementById("group-dialog");
  const form = document.getElementById("group-form");
  wireDialog(dialog);
  wireDialog(document.getElementById("confirm-dialog"));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.elements.name.value.trim()) {
      form.elements.name.focus();
      return;
    }
    dialog.close("ok");
  });
}

let toastTimer = 0;

export function hideToast() {
  const element = document.getElementById("toast");
  clearTimeout(toastTimer);
  element.classList.remove("visible");
  element.inert = true;
}

export function toast(message, action = null) {
  const element = document.getElementById("toast");
  const hide = hideToast;
  element.inert = false;
  const parts = [h("span", {}, message)];
  if (action) {
    parts.push(
      h("button", {
        type: "button",
        class: "toast-action",
        onclick: () => {
          hide();
          action.run();
        }
      }, action.label)
    );
  }
  element.replaceChildren(...parts);
  element.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? TOAST_MS * 2 : TOAST_MS);
}
