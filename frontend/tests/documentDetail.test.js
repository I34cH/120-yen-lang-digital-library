import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDocumentDetailPath,
  canDownloadFile,
  filterDownloadableFiles,
  formatFileSize,
  formatShortDate,
  groupCopiesByShelf,
  readDetailTab,
  resolveFileDownloadPath,
} from "../src/features/catalog/documentDetailApi.js";

test("buildDocumentDetailPath builds a clean API path and rejects blank IDs", () => {
  assert.equal(buildDocumentDetailPath("12"), "/api/v1/documents/12");
  assert.equal(buildDocumentDetailPath(" 42 "), "/api/v1/documents/42");
  assert.equal(buildDocumentDetailPath(""), "");
  assert.equal(buildDocumentDetailPath(null), "");
});

test("readDetailTab reads recognised tabs and falls back to copies", () => {
  assert.equal(readDetailTab(new URLSearchParams("")), "copies");
  assert.equal(readDetailTab(new URLSearchParams("tab=details")), "details");
  assert.equal(readDetailTab(new URLSearchParams("tab=files")), "files");
  assert.equal(readDetailTab(new URLSearchParams("tab=unknown")), "copies");
});

test("formatShortDate formats valid ISO dates as DD/MM/YYYY and ignores invalid input", () => {
  assert.equal(formatShortDate("2026-12-15"), "15/12/2026");
  assert.equal(formatShortDate(null), "");
  assert.equal(formatShortDate("not-a-date"), "");
});

test("formatFileSize formats bytes, KB and MB with locale decimal separators", () => {
  assert.equal(formatFileSize(512, "vi"), "512 B");
  assert.equal(formatFileSize(1536, "vi"), "1,5 KB");
  assert.equal(formatFileSize(1536, "en"), "1.5 KB");
  assert.equal(formatFileSize(3145728, "vi"), "3,0 MB");
  assert.equal(formatFileSize(0), "");
  assert.equal(formatFileSize(null), "");
});

test("groupCopiesByShelf excludes withdrawn copies and groups active holdings by shelf", () => {
  const grouped = groupCopiesByShelf([
    { id: 1, barcode: "BC-1", shelf: "B1-11", status: "available" },
    { id: 2, barcode: "BC-2", shelf: "B1-11", status: "on_loan" },
    { id: 3, barcode: "BC-3", shelf: "B2-04", status: "withdrawn" },
    { id: 4, barcode: "BC-4", shelf: "", status: "in_repair" },
  ]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].shelf, "B1-11");
  assert.equal(grouped[0].items.length, 2);
  assert.equal(grouped[1].shelf, "");
  assert.equal(grouped[1].items[0].barcode, "BC-4");
});

test("filterDownloadableFiles hides cover files while keeping full_text, toc and abstract", () => {
  const files = filterDownloadableFiles([
    { id: 1, kind: "cover" },
    { id: 2, kind: "toc" },
    { id: 3, kind: "full_text" },
  ]);
  assert.deepEqual(
    files.map((f) => f.kind),
    ["toc", "full_text"]
  );
});

test("resolveFileDownloadPath prefers explicit download_url and falls back to /api/v1/files/{id}/download", () => {
  assert.equal(
    resolveFileDownloadPath({ id: "abc", download_url: "/api/v1/documents/12/files/55/download" }),
    "/api/v1/documents/12/files/55/download"
  );
  assert.equal(resolveFileDownloadPath({ id: "uuid-123" }), "/api/v1/files/uuid-123/download");
  assert.equal(resolveFileDownloadPath({ id: "" }), "");
  assert.equal(resolveFileDownloadPath(null), "");
});

test("canDownloadFile enforces spec M3c public vs member access rules", () => {
  const pubFile = { id: 1, access_level: "public", download_url: "/api/v1/files/1/download" };
  const memberFile = { id: 2, access_level: "member", download_url: "/api/v1/files/2/download" };
  const brokenFile = { id: "", access_level: "public" };

  assert.equal(canDownloadFile(pubFile, false), true);
  assert.equal(canDownloadFile(pubFile, true), true);
  assert.equal(canDownloadFile(memberFile, false), false);
  assert.equal(canDownloadFile(memberFile, true), true);
  assert.equal(canDownloadFile(brokenFile, true), false);
});
