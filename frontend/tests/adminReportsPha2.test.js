import test from "node:test";
import assert from "node:assert/strict";
import {
  POLICY_FIELDS,
  buildAuditLogsPath,
  canToggleStaffActive,
  createMergePreview,
  formatMoneyInput,
  isPolicyRowDirty,
  parseMoneyInput,
  swapMergePreview,
  validatePolicyRow,
} from "../src/features/backoffice/systemAdminApi.js";
import {
  REPORT_TABS,
  buildB1Path,
  buildB2Path,
  buildB3Path,
  buildB4Path,
  buildB5Path,
  buildB6Path,
  buildCsvString,
  buildPeakHoursMatrix,
  buildPurchaseRequestPayload,
  buildQ1Path,
  buildS4Path,
  buildS5Path,
  buildS6Path,
  buildS7Path,
  computeDeltaPct,
  computeInventoryMix,
  readReportState,
} from "../src/features/reports/reportsApi.js";

test("M1 staff guard blocks self-lock and locking the last active Admin", () => {
  const onlyOneAdmin = [
    { id: 1, role: "admin", is_active: true },
    { id: 2, role: "librarian", is_active: true },
    { id: 3, role: "admin", is_active: false },
  ];

  assert.deepEqual(canToggleStaffActive(onlyOneAdmin[0], onlyOneAdmin, 1), {
    allowed: false,
    reason: "self",
  });
  assert.deepEqual(canToggleStaffActive(onlyOneAdmin[0], onlyOneAdmin, 99), {
    allowed: false,
    reason: "last_admin",
  });
  assert.deepEqual(canToggleStaffActive(onlyOneAdmin[1], onlyOneAdmin, 1), {
    allowed: true,
    reason: "",
  });
  assert.deepEqual(canToggleStaffActive(onlyOneAdmin[2], onlyOneAdmin, 1), {
    allowed: true,
    reason: "",
  });

  const twoActiveAdmins = [
    { id: 1, role: "admin", is_active: true },
    { id: 4, role: "admin", is_active: true },
  ];
  assert.deepEqual(canToggleStaffActive(twoActiveAdmins[1], twoActiveAdmins, 1), {
    allowed: true,
    reason: "",
  });
});

test("M11 policy exposes exact 9 spec fields, formats money with thousands separators, and validates cleanly", () => {
  assert.deepEqual(
    POLICY_FIELDS.map((f) => f.key),
    ["max_items", "loan_days", "max_renewals", "renew_days", "max_reservations", "hold_days", "fine_per_day", "lost_fee", "max_debt"]
  );
  assert.equal(formatMoneyInput(2000, "vi"), "2.000");
  assert.equal(formatMoneyInput(200000, "vi"), "200.000");
  assert.equal(formatMoneyInput(50000, "en"), "50,000");
  assert.equal(parseMoneyInput("200.000 ₫"), 200000);
  assert.equal(parseMoneyInput(""), "");

  const base = {
    max_items: 5,
    loan_days: 14,
    max_renewals: 2,
    renew_days: 7,
    max_reservations: 3,
    hold_days: 3,
    fine_per_day: 2000,
    lost_fee: 50000,
    max_debt: 200000,
  };
  assert.equal(validatePolicyRow(base), "");
  const negErr = validatePolicyRow({ ...base, max_debt: -100 });
  assert.match(negErr, /không được âm/);
  assert.doesNotMatch(negErr, /max_debt/);
  assert.equal(isPolicyRowDirty(base, { ...base }), false);
  assert.equal(isPolicyRowDirty(base, { ...base, loan_days: 21 }), true);
});

test("M4c duplicate merge preview swaps source and target cleanly", () => {
  const preview = createMergePreview(
    {
      source_id: 10,
      source_name: "PGS.TS Vũ Thị Phụng",
      source_count: 4,
      target_id: 2,
      target_name: "Vũ Thị Phụng",
      target_count: 18,
      similarity: 0.86,
      overlap_count: 1,
      sample_titles: ["Văn bản quản lý nhà nước"],
    },
    "authors"
  );

  const swapped = swapMergePreview(preview);
  assert.equal(swapped.source_id, 2);
  assert.equal(swapped.source_name, "Vũ Thị Phụng");
  assert.equal(swapped.source_count, 18);
  assert.equal(swapped.target_id, 10);
  assert.equal(swapped.target_name, "PGS.TS Vũ Thị Phụng");
  assert.equal(swapped.target_count, 4);
  assert.equal(swapped.overlap_count, 1);
  assert.equal(swapped.entity, "authors");
});

test("M11 audit log path builder serializes valid filters and drops unknown source tables", () => {
  assert.equal(buildAuditLogsPath({}), "/api/v1/admin/audit-logs");
  assert.equal(
    buildAuditLogsPath({
      q: "  Ngọc ",
      source_table: "catalog_edits",
      date_from: "2026-12-01",
      date_to: "2026-12-13",
    }),
    "/api/v1/admin/audit-logs?q=Ng%E1%BB%8Dc&source_table=catalog_edits&date_from=2026-12-01&date_to=2026-12-13"
  );
  assert.equal(
    buildAuditLogsPath({ source_table: "users", date_from: "bad-date" }),
    "/api/v1/admin/audit-logs"
  );
});

test("Section 7 report tabs cover S2-S7, B1-B6 and Q1 and build valid API paths", () => {
  assert.equal(REPORT_TABS.length, 13);
  for (const tab of REPORT_TABS) {
    assert.equal(readReportState(new URLSearchParams(`report=${tab}`)).report, tab);
  }
  assert.equal(readReportState(new URLSearchParams("report=unknown")).report, "s2");

  assert.equal(
    buildS4Path({ category_id: "3", doc_type: "thesis", date_from: "2026-01-01", top_n: "10" }),
    "/api/v1/reports/top-titles?category_id=3&doc_type=thesis&date_from=2026-01-01&top_n=10"
  );
  assert.equal(
    buildS5Path({ shelf_code: "B2-04", circulation_type: "lend" }),
    "/api/v1/reports/inventory-status?shelf_code=B2-04&circulation_type=lend"
  );
  assert.equal(
    buildS6Path({ years: "3", doc_type: "book", page: 2 }),
    "/api/v1/reports/dormant-titles?years=3&doc_type=book&page=2&page_size=10"
  );
  assert.equal(
    buildS7Path({ doc_type: "book", min_ratio: "5", limit: "15" }),
    "/api/v1/reports/high-demand?doc_type=book&min_ratio=5&limit=15"
  );
  assert.equal(buildB1Path({ period: "week", limit: "10" }), "/api/v1/reports/top-keywords?period=week&limit=10");
  assert.equal(
    buildB2Path({ date_from: "2026-11-01", min_count: "3" }),
    "/api/v1/reports/zero-result-keywords?date_from=2026-11-01&min_count=3&limit=20"
  );
  assert.equal(
    buildB3Path({ faculty_id: "2", reader_type_id: "1" }),
    "/api/v1/reports/category-interest?faculty_id=2&reader_type_id=1"
  );
  assert.equal(
    buildB4Path({ metric: "loans", date_from: "2026-12-01" }),
    "/api/v1/reports/peak-hours?metric=loans&date_from=2026-12-01"
  );
  assert.equal(buildB5Path({ q: "   " }), "");
  assert.equal(buildB5Path({ q: "TV-00015" }), "/api/v1/reports/reader-behavior?q=TV-00015");
  assert.equal(buildB6Path({ faculty_id: "4" }), "/api/v1/reports/reader-segments?faculty_id=4");
  assert.equal(
    buildQ1Path({ doc_type: "thesis", source_sheet: "LV", weeks: "12" }),
    "/api/v1/reports/data-quality?doc_type=thesis&source_sheet=LV&weeks=12"
  );
});

test("Report analytics helpers compute B1 deltas, S5 inventory mix, B4 heatmap, CSV and M10 payloads", () => {
  assert.deepEqual(computeDeltaPct(120, 100), { pct: 20, kind: "up" });
  assert.deepEqual(computeDeltaPct(75, 100), { pct: -25, kind: "down" });
  assert.deepEqual(computeDeltaPct(15, 0), { pct: null, kind: "new" });
  assert.deepEqual(computeDeltaPct(0, 0), { pct: 0, kind: "flat" });

  const mix = computeInventoryMix({ available: 50, on_loan: 30, on_hold: 10, in_repair: 5, lost: 3, withdrawn: 2 });
  assert.equal(mix.total, 100);
  assert.equal(mix.segments[0].pct, 50);
  assert.equal(computeInventoryMix({}).total, 0);

  const matrix = buildPeakHoursMatrix(
    [
      { dow: 1, hour: 9, loan_count: 10, search_count: 30, total_count: 40 },
      { dow: 3, hour: 14, loan_count: 25, search_count: 75, total_count: 100 },
      { dow: 9, hour: 99, loan_count: 500, search_count: 500, total_count: 1000 },
    ],
    "all"
  );
  assert.equal(matrix.maxVal, 100);
  assert.equal(matrix.peak.dow, 3);
  assert.equal(matrix.peak.hour, 14);
  const row14 = matrix.rows.find((r) => r.hour === 14);
  const wedCell = row14.cells.find((c) => c.dow === 3);
  assert.equal(wedCell.level, 4);

  const csv = buildCsvString(["Tên", "Ghi chú"], [
    ['Sách "CSDL", tập 1', "Dòng 1\nDòng 2"],
    ["=CMD|' /C calc'!A0", "+SUM(A1:A2)"],
  ]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"Sách ""CSDL"", tập 1"/);
  assert.match(csv, /"Dòng 1\nDòng 2"/);
  assert.match(csv, /'=CMD/);
  assert.match(csv, /'\+SUM\(A1:A2\)/);

  assert.deepEqual(
    buildPurchaseRequestPayload({
      source_type: "report_b2",
      requested_title: "PostgreSQL 17 Internals",
      reason: "Zero-result query",
    }),
    {
      source_type: "report_b2",
      requested_title: "PostgreSQL 17 Internals",
      requested_author: null,
      reason: "Zero-result query",
    }
  );
  assert.throws(() => buildPurchaseRequestPayload({ source_type: "reader", requested_title: "X" }));
  assert.throws(() => buildPurchaseRequestPayload({ source_type: "report_s7", requested_title: "   " }));
});
