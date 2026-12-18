import test from "node:test";
import assert from "node:assert/strict";
import { resolveInitialTheme } from "../src/core/theme/resolveTheme.js";

test("resolveInitialTheme uses the saved user choice over the OS preference", () => {
  assert.equal(resolveInitialTheme("dark", false), "dark");
  assert.equal(resolveInitialTheme("light", true), "light");
});

test("resolveInitialTheme follows the OS preference when nothing is saved", () => {
  assert.equal(resolveInitialTheme(null, true), "dark");
  assert.equal(resolveInitialTheme(null, false), "light");
  assert.equal(resolveInitialTheme(undefined, true), "dark");
});

test("resolveInitialTheme ignores invalid saved values and falls back to OS preference or light", () => {
  assert.equal(resolveInitialTheme("sepia", true), "dark");
  assert.equal(resolveInitialTheme("sepia", false), "light");
  assert.equal(resolveInitialTheme("", false), "light");
});
