import { languages, resolveLanguage, formatter } from "./locales/index.js";

const storageKey = "futureapollo.language";
let saved;
try { saved = localStorage.getItem(storageKey); } catch {}
export let language = resolveLanguage([saved, ...navigator.languages, navigator.language]);
let format = formatter(language);

export const t = (key, fields) => format.text(key, fields);
export const dateLabel = value => format.date(value);
export const numberLabel = value => format.number(value);
export const versionCount = value => format.versions(value);

// Translate only explicitly marked interface text. Project names, credits,
// notes and other user-provided content never become HTML or dictionary keys.
export function translate(scope) {
  for (const node of scope.querySelectorAll("[data-i18n]")) {
    const value = t(node.dataset.i18n);
    if (!node.childElementCount) node.textContent = value;
    else {
      // Keep embedded icons, counters and interactive children intact.
      const text = [...node.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.data.trim());
      if (text) text.data = text.data.replace(text.data.trim(), () => value);
    }
  }
  for (const [key, attribute] of [["label", "aria-label"], ["description", "aria-description"], ["alt", "alt"]]) {
    for (const node of scope.querySelectorAll(`[data-${key}]`)) node.setAttribute(attribute, t(node.dataset[key]));
  }
  for (const node of scope.querySelectorAll("[data-number]")) {
    node.textContent = numberLabel(node.dataset.number);
  }
}

function applyLanguage() {
  document.documentElement.lang = language.locale;
  document.documentElement.dir = language.dir;
  document.querySelector('meta[name="description"]').content = t("description");
  document.querySelector(".brand").setAttribute("aria-label", "FutureApollo765 — " + t("home"));
  translate(document);
}

applyLanguage();

export function mountLanguagePicker(before, after) {
  const picker = document.querySelector(".language-picker");
  const select = picker.querySelector("select");
  const label = picker.querySelector("span");
  for (const pack of languages) {
    const option = new Option(pack.name, pack.code);
    option.lang = pack.locale;
    option.dir = pack.dir;
    select.add(option);
  }
  function sync() {
    select.value = language.code;
    label.textContent = language.code.toUpperCase();
    picker.title = t("language") + " · " + language.name;
  }
  sync();
  picker.hidden = false;
  select.addEventListener("change", () => {
    const next = resolveLanguage([select.value]);
    if (next === language) return;
    before();
    language = next;
    format = formatter(language);
    try { localStorage.setItem(storageKey, language.code); } catch {}
    applyLanguage();
    sync();
    window.dispatchEvent(new Event("studio-language"));
    after();
  });
}
