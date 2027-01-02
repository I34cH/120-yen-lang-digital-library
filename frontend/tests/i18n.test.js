import test from "node:test";
import assert from "node:assert/strict";
import { translate } from "../src/core/i18n/translate.js";
import vi from "../src/core/i18n/messages/vi.js";
import en from "../src/core/i18n/messages/en.js";

test("translate returns the text of the current language and fills in placeholders", () => {
  assert.equal(translate(en, vi, "nav.search"), "Search");
  assert.equal(translate(vi, vi, "avail.available", { available: 2, total: 5 }), "Còn 2/5 bản");
  assert.equal(translate(vi, vi, "search.count", { count: 0 }), "0 kết quả");
});

test("translate falls back to Vietnamese, then to the key, when a text is missing", () => {
  assert.equal(translate({}, vi, "nav.search"), "Tra cứu");
  assert.equal(translate({}, vi, "no.such.key"), "no.such.key");
  assert.equal(translate(vi, vi, "avail.available"), "Còn {available}/{total} bản");
});

test("Vietnamese and English dictionaries have exactly the same keys", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort());
});
