import test from "node:test";
import assert from "node:assert/strict";
import {
  addBarcodeToQueue,
  classifyMutationError,
  evaluateEligibility,
  formatVnd,
} from "../src/features/borrowing/borrowingApi.js";
import {
  buildS2Path,
  buildS3Path,
  computeMaxLoanCount,
  readReportState,
  toReportSearchParams,
} from "../src/features/reports/reportsApi.js";

test("addBarcodeToQueue adds unique codes and skips duplicate or blank scans (spec M5)", () => {
  const first = addBarcodeToQueue([], " BC-001 ");
  assert.equal(first.status, "added");
  assert.deepEqual(first.nextQueue, ["BC-001"]);

  const dup = addBarcodeToQueue(first.nextQueue, "bc-001");
  assert.equal(dup.status, "duplicate");
  assert.deepEqual(dup.nextQueue, ["BC-001"]);

  const empty = addBarcodeToQueue(first.nextQueue, "   ");
  assert.equal(empty.status, "empty");
});

test("evaluateEligibility detects expired card, overdue books, over-debt and full quota", () => {
  const ok = evaluateEligibility({
    card_status: "active",
    is_expired: false,
    overdue_count: 0,
    debt_total: 10000,
    max_debt: 50000,
    active_loans_count: 2,
    max_items: 5,
  });
  assert.equal(ok.eligible, true);
  assert.equal(ok.reasons.length, 0);

  const blocked = evaluateEligibility({
    card_status: "locked",
    is_expired: true,
    overdue_count: 2,
    debt_total: 120000,
    max_debt: 50000,
    active_loans_count: 5,
    max_items: 5,
  });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.reasons.length, 5);
});

test("classifyMutationError highlights HTTP 409 last-copy concurrency conflict", () => {
  const err409 = Object.assign(new Error("HTTP 409: Bản sao cuối vừa được mượn"), { status: 409 });
  const parsed = classifyMutationError(err409);
  assert.equal(parsed.isConflict, true);
  assert.match(parsed.title, /409/);

  const err500 = Object.assign(new Error("HTTP 500: Lỗi máy chủ"), { status: 500 });
  assert.equal(classifyMutationError(err500).isConflict, false);
});

test("formatVnd formats currency amounts safely", () => {
  assert.match(formatVnd(150000), /150[.,]000 ₫/);
  assert.equal(formatVnd(0), "0 ₫");
});

test("readReportState and path builders sync S2 and S3 filters cleanly with URL", () => {
  const state = readReportState(new URLSearchParams("report=s3&faculty_id=4&min_days_late=7&page=2&doc_type=invalid"));
  assert.deepEqual(state, {
    report: "s3",
    year: "",
    doc_type: "",
    faculty_id: "4",
    min_days_late: "7",
    page: 2,
  });
  assert.equal(toReportSearchParams(state).toString(), "report=s3&faculty_id=4&min_days_late=7&page=2");
  assert.equal(buildS3Path(state), "/api/v1/reports/overdue-debt?faculty_id=4&min_days_late=7&page=2&page_size=10");

  const s2 = readReportState(new URLSearchParams("year=2026&doc_type=book&faculty_id=2"));
  assert.equal(buildS2Path(s2), "/api/v1/reports/loans-summary?year=2026&doc_type=book&faculty_id=2");
  assert.equal(computeMaxLoanCount([{ loan_count: 12 }, { loan_count: 45 }]), 45);
  assert.equal(computeMaxLoanCount([]), 1);
});
