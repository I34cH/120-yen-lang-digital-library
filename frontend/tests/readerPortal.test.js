import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLoanHistoryPath,
  classifyReaderError,
  evaluateRenewEligibility,
  formatDayMonth,
  getFineStatusMeta,
  getFineTypeKey,
  getHoldStatusMeta,
  getNotificationTypeKey,
  getRequestStatusMeta,
  getReturnConditionKey,
  isLoanOverdue,
  readHistoryState,
  readReaderTab,
  resolveActiveTabState,
} from "../src/features/reader/readerApi.js";

test("readReaderTab supports all 7 M9 tabs including history and falls back safely", () => {
  for (const tab of ["loans", "history", "holds", "fines", "bookmarks", "requests", "notifications"]) {
    assert.equal(readReaderTab(new URLSearchParams(`tab=${tab}`)), tab);
  }
  assert.equal(readReaderTab(new URLSearchParams("tab=invalid")), "loans");
});

test("resolveActiveTabState hides stale previous-tab items during fast tab switches", () => {
  const bookmarksReady = {
    status: "ready",
    tab: "bookmarks",
    data: { items: [{ title_id: 101, title: "Sách A" }] },
  };
  assert.deepEqual(resolveActiveTabState(bookmarksReady, "bookmarks"), {
    status: "ready",
    data: bookmarksReady.data,
    message: "",
  });
  assert.deepEqual(resolveActiveTabState(bookmarksReady, "requests"), {
    status: "loading",
    data: null,
    message: "",
  });
  assert.deepEqual(
    resolveActiveTabState({ status: "error", tab: "requests", message: "Lỗi tải" }, "requests"),
    { status: "error", data: null, message: "Lỗi tải" }
  );
  assert.deepEqual(
    resolveActiveTabState({ status: "error", tab: "bookmarks", message: "Lỗi tải" }, "requests"),
    { status: "loading", data: null, message: "" }
  );
});

test("readHistoryState and buildLoanHistoryPath handle status filtering and pagination cleanly", () => {
  assert.deepEqual(readHistoryState(new URLSearchParams("")), { status: "all", page: 1 });
  assert.deepEqual(readHistoryState(new URLSearchParams("history_status=lost&page=3")), { status: "lost", page: 3 });
  assert.deepEqual(readHistoryState(new URLSearchParams("history_status=bad&page=0")), { status: "all", page: 1 });

  assert.equal(
    buildLoanHistoryPath({ status: "all", page: 1, pageSize: 10 }),
    "/api/v1/reader/loan-history?page=1&page_size=10"
  );
  assert.equal(
    buildLoanHistoryPath({ status: "returned", page: 2, pageSize: 10 }),
    "/api/v1/reader/loan-history?page=2&page_size=10&status=returned"
  );
  assert.equal(
    buildLoanHistoryPath({ status: "lost", page: -5, pageSize: 10 }),
    "/api/v1/reader/loan-history?page=1&page_size=10&status=lost"
  );
});

test("isLoanOverdue computes overdue status dynamically per spec 5.2", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  assert.equal(isLoanOverdue({ status: "borrowed", due_at: "2026-12-10T17:00:00Z" }, now), true);
  assert.equal(isLoanOverdue({ status: "borrowed", due_at: "2026-12-20T17:00:00Z" }, now), false);
  assert.equal(isLoanOverdue({ status: "returned", due_at: "2026-12-10T17:00:00Z" }, now), false);
});

test("evaluateRenewEligibility enforces spec M5e card, in-library, overdue, max-renewals and hold rules", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const activeReader = { role: "reader", reader_status: "active", card_expiry: "2027-06-30" };
  const pendingReader = { role: "reader", reader_status: "pending" };
  const expiredReader = { role: "reader", reader_status: "active", card_expiry: "2026-12-01" };
  const validLoan = {
    status: "borrowed",
    loan_type: "home",
    due_at: "2026-12-20T17:00:00Z",
    renewal_count: 1,
    max_renewals: 2,
    has_waiting_holds: false,
  };

  assert.deepEqual(evaluateRenewEligibility(validLoan, activeReader, now), { allowed: true, reasonKey: null });
  assert.equal(evaluateRenewEligibility(validLoan, pendingReader, now).reasonKey, "reader.loans.renewBlockedPending");
  assert.equal(evaluateRenewEligibility(validLoan, expiredReader, now).reasonKey, "reader.loans.renewBlockedCard");
  assert.equal(
    evaluateRenewEligibility({ ...validLoan, loan_type: "in_library" }, activeReader, now).reasonKey,
    "reader.loans.renewBlockedInLibrary"
  );
  assert.equal(
    evaluateRenewEligibility({ ...validLoan, due_at: "2026-12-10T17:00:00Z" }, activeReader, now).reasonKey,
    "reader.loans.renewBlockedOverdue"
  );
  assert.equal(
    evaluateRenewEligibility({ ...validLoan, renewal_count: 2, max_renewals: 2 }, activeReader, now).reasonKey,
    "reader.loans.renewBlockedMax"
  );
  assert.equal(
    evaluateRenewEligibility({ ...validLoan, has_waiting_holds: true }, activeReader, now).reasonKey,
    "reader.loans.renewBlockedHold"
  );
});

test("reader status, fine, request and notification mappers align with ERD enum values", () => {
  assert.equal(getHoldStatusMeta("ready").tone, "available");
  assert.equal(getHoldStatusMeta("expired").labelKey, "reader.holds.statusExpired");
  assert.equal(getFineTypeKey("card_fee"), "reader.fines.typeCardFee");
  assert.equal(getFineStatusMeta("waived").labelKey, "reader.fines.statusWaived");
  assert.equal(getRequestStatusMeta("received").tone, "available");
  assert.equal(getNotificationTypeKey("hold_ready"), "reader.notifications.typeHoldReady");
  assert.equal(getReturnConditionKey("light_damage"), "reader.history.condLight");
  assert.equal(classifyReaderError({ status: 409 }, "renew"), "reader.loans.renewConflict");
  assert.equal(classifyReaderError(new Error("offline"), "load"), "reader.err.load");
  assert.equal(formatDayMonth("2026-10-01T08:30:00Z"), "01/10");
  assert.equal(formatDayMonth("invalid"), "");
  assert.equal(formatDayMonth(null), "");
});
