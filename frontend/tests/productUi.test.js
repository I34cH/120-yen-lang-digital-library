import test from "node:test";
import assert from "node:assert/strict";
import { isEditableTarget } from "../src/shared/hooks/useSearchShortcut.js";

test("isEditableTarget ignores inputs, textareas, selects and contenteditable nodes", () => {
  assert.equal(isEditableTarget({ tagName: "INPUT" }), true);
  assert.equal(isEditableTarget({ tagName: "textarea" }), true);
  assert.equal(isEditableTarget({ tagName: "SELECT" }), true);
  assert.equal(isEditableTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isEditableTarget({ tagName: "BODY", isContentEditable: false }), false);
  assert.equal(isEditableTarget({ tagName: "BUTTON" }), false);
  assert.equal(isEditableTarget(null), false);
});
