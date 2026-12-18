import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDocumentDetailPath,
  canDownloadFile,
  classifyReservationError,
  evaluateBookmarkAction,
  evaluateReservationAction,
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

test("resolveFileDownloadPath prefers safe explicit download_url, then canonical title path, and blocks unsafe URLs", () => {
  assert.equal(
    resolveFileDownloadPath({ id: "abc", download_url: "/api/v1/documents/12/files/55/download" }),
    "/api/v1/documents/12/files/55/download"
  );
  assert.equal(
    resolveFileDownloadPath({ id: "uuid-123" }, 12),
    "/api/v1/documents/12/files/uuid-123/download"
  );
  assert.equal(resolveFileDownloadPath({ id: "uuid-123" }), "/api/v1/files/uuid-123/download");
  assert.equal(resolveFileDownloadPath({ id: "1", download_url: "javascript:alert(1)" }), "");
  assert.equal(resolveFileDownloadPath({ id: "1", download_url: "//evil.example/a.pdf" }), "");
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

test("evaluateReservationAction enforces spec M6/M9 rules for shelf copies, guests, pending/blocked cards and active holds", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  const activeReader = { role: "reader", reader_status: "active", card_expiry: "2027-06-30" };
  const pendingReader = { role: "reader", reader_status: "pending" };
  const expiredReader = { role: "reader", reader_status: "active", card_expiry: "2026-12-01" };
  const librarian = { role: "librarian", reader_status: null };

  assert.equal(
    evaluateReservationAction({ availabilityKind: "available", isAuthenticated: true, user: activeReader, now }).mode,
    "available_on_shelf"
  );
  assert.equal(
    evaluateReservationAction({ availabilityKind: "reference", isAuthenticated: true, user: activeReader, now }).mode,
    "not_applicable"
  );
  assert.equal(
    evaluateReservationAction({ availabilityKind: "out", isAuthenticated: false, user: null, now }).mode,
    "guest_signin"
  );
  assert.equal(
    evaluateReservationAction({ availabilityKind: "out", isAuthenticated: true, user: librarian, now }).mode,
    "staff_readonly"
  );
  assert.equal(
    evaluateReservationAction({ availabilityKind: "out", isAuthenticated: true, user: pendingReader, now }).mode,
    "blocked_pending"
  );
  assert.equal(
    evaluateReservationAction({ availabilityKind: "out", isAuthenticated: true, user: expiredReader, now }).mode,
    "blocked_card"
  );
  assert.equal(
    evaluateReservationAction({ availabilityKind: "out", isAuthenticated: true, user: activeReader, alreadyReserved: true, now }).mode,
    "already_reserved"
  );
  assert.equal(
    evaluateReservationAction({ availabilityKind: "out", isAuthenticated: true, user: activeReader, now }).mode,
    "can_reserve"
  );
});

test("evaluateBookmarkAction and classifyReservationError cover guest redirects and M6 edge errors", () => {
  assert.equal(evaluateBookmarkAction({ isAuthenticated: false, user: null }).mode, "guest_signin");
  assert.equal(evaluateBookmarkAction({ isAuthenticated: true, user: { role: "admin" } }).mode, "staff_readonly");
  assert.equal(
    evaluateBookmarkAction({ isAuthenticated: true, user: { role: "reader", reader_status: "pending" } }).mode,
    "can_toggle"
  );

  assert.equal(classifyReservationError({ status: 403 }, "pending"), "detail.reader.reservePendingHint");
  assert.equal(classifyReservationError({ status: 403 }, "locked"), "detail.reader.reserveCardBlockedHint");
  assert.equal(classifyReservationError({ status: 409, message: "Already reserved" }), "detail.reader.reserveAlready");
  assert.equal(classifyReservationError({ status: 409, message: "Copies available on shelf" }), "detail.reader.reserveAvailableHint");
  assert.equal(classifyReservationError({ status: 422, message: "Exceeded max_reservations" }), "detail.reader.reserveLimit");
  assert.equal(classifyReservationError(new Error("network")), "detail.reader.reserveError");
});
