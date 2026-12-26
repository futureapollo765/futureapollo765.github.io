import en from "./en.js";
import ar from "./ar.js";
import zh from "./zh.js";
import es from "./es.js";
import fr from "./fr.js";
import ru from "./ru.js";

// Register a pack here to enable it in the picker and browser language matching.
export const languages = [en, ar, zh, es, fr, ru];

export function resolveLanguage(preferences) {
  for (const preference of preferences) {
    if (!preference) continue;
    const tag = preference.toLowerCase();
    const exact = languages.find(pack => [pack.code, pack.locale.toLowerCase()].includes(tag));
    if (exact) return exact;
    const base = languages.find(pack => pack.code === tag.split("-")[0]);
    if (base) return base;
  }
  return en;
}

export function formatter(pack) {
  const date = new Intl.DateTimeFormat(pack.locale, {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC", calendar: "gregory",
  });
  const number = new Intl.NumberFormat(pack.locale, { useGrouping: false });
  const plurals = new Intl.PluralRules(pack.locale);
  return {
    date: date.format,
    number: number.format,
    text(key, fields = {}) {
      const message = pack.messages[key] ?? en.messages[key] ?? key;
      return message.replace(/\{(\w+)\}/g, (token, field) => fields[field] ?? token);
    },
    versions(count) {
      const forms = pack.versions ?? en.versions;
      const message = forms[plurals.select(count)] ?? forms.other;
      return message.replace("{count}", number.format(count));
    },
  };
}
