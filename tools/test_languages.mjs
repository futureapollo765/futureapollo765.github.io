import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { languages, resolveLanguage, formatter } from "../locales/index.js";

const english = resolveLanguage(["en"]);
const fields = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

test("browser and saved preferences resolve in priority order", () => {
  assert.equal(resolveLanguage(["fr", "en-US"]).code, "fr");
  assert.equal(resolveLanguage(["unknown", "zh-CN"]).code, "zh");
  assert.equal(resolveLanguage(["es-MX"]).code, "es");
  assert.equal(resolveLanguage(["ar-SA"]).dir, "rtl");
  assert.equal(resolveLanguage(["ru-RU"]).code, "ru");
  assert.equal(resolveLanguage([null, "unknown"]), english);
  assert.equal(new Set(languages.map(pack => pack.code)).size, languages.length);
});

for (const pack of languages) {
  test(`${pack.name} covers the interface and preserves all substitutions`, () => {
    assert.ok(pack.name.trim());
    assert.ok(["ltr", "rtl"].includes(pack.dir));
    assert.equal(Intl.getCanonicalLocales(pack.locale)[0], pack.locale);
    assert.equal(resolveLanguage([pack.locale]), pack);
    assert.deepEqual(Object.keys(pack.messages).sort(), Object.keys(english.messages).sort());
    for (const [key, message] of Object.entries(pack.messages)) {
      assert.ok(message.trim(), key);
      assert.deepEqual(fields(message), fields(english.messages[key]), key);
    }
    const local = formatter(pack);
    assert.equal(local.text("openTitle", {title: "$& {author}"}).includes("$& {author}"), true);
    assert.ok(pack.versions.other);
    for (const count of [0, 1, 2, 3, 10, 11, 21, 26, 70, 101]) {
      assert.ok(local.versions(count) && !local.versions(count).includes("{"));
    }
    const midnight = Date.parse("2025-01-01T00:30:00Z");
    assert.ok(local.date(midnight).includes(local.number(2025)));
  });
}

test("partial future translations use English and plural rules follow each locale", () => {
  const draft = formatter({ ...english, messages: {} });
  assert.equal(draft.text("openTitle", {title:"FutureOS"}), "Open FutureOS");
  const ru = formatter(resolveLanguage(["ru"]));
  assert.equal(ru.versions(21), "21 версия");
  assert.equal(ru.versions(22), "22 версии");
  assert.equal(ru.versions(12), "12 версий");
  assert.equal(formatter(resolveLanguage(["ar"])).versions(2), "إصداران");
});

test("static template translation keys are registered", () => {
  const files = ["index.html", "loader.js", "projects.js", "project-stack.js", "timeline.js", "studies.js", "selected.js", "sites.js"];
  for (const file of files) {
    const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
    for (const [,key] of source.matchAll(/data-(?:i18n|label|description|alt)="(\w+)"/g)) {
      assert.ok(english.messages[key], file + " " + key);
    }
  }
});

test("contact delivery, retry and preview states use translated text", () => {
  const source = readFileSync(new URL("../contact.js", import.meta.url), "utf8");
  for (const [,key] of source.matchAll(/"(contact[A-Z]\w+)"/g)) {
    assert.ok(english.messages[key], "contact.js " + key);
  }
});
