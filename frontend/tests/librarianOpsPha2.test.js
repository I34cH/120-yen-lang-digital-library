import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultCirculationTypeForDocType,
  getAllowedCopyTransitions,
  getAllowedFineActions,
  getAllowedPurchaseTransitions,
  getAllowedReaderActions,
  getAllowedReservationActions,
  isAcademicThesisDocType,
  isCardExpired,
  isMergeablePurchaseStatus,
  isSystemManagedCopyStatus,
  toFriendlyErrorMessage,
} from "../src/features/backoffice/lifecycleRules.js";
import {
  buildReferenceListPath,
  canDeleteReferenceItem,
  validateReferenceForm,
} from "../src/features/backoffice/referenceDataApi.js";
import {
  buildPurchaseRequestsPath,
  validatePurchaseMerge,
  validatePurchaseStatusAction,
  validateStaffPurchaseForm,
} from "../src/features/backoffice/purchaseRequestsApi.js";
import {
  buildImportErrorsCsv,
  buildQualityQueuePath,
  validateBatchUpdate,
} from "../src/features/backoffice/curationApi.js";
import {
  validateApproveReaderForm,
  validateLockCardForm,
} from "../src/features/backoffice/readersAdminApi.js";

test("Spec 5.1 copy lifecycle forbids manual transitions to/from on_loan, on_hold and withdrawn", () => {
  assert.deepEqual(getAllowedCopyTransitions("available"), ["in_repair", "lost", "withdrawn"]);
  assert.deepEqual(getAllowedCopyTransitions("in_repair"), ["available", "withdrawn"]);
  assert.deepEqual(getAllowedCopyTransitions("lost"), ["available", "withdrawn"]);

  // Edge cases: system-managed states & terminal state have zero manual transitions
  assert.deepEqual(getAllowedCopyTransitions("on_loan"), []);
  assert.deepEqual(getAllowedCopyTransitions("on_hold"), []);
  assert.deepEqual(getAllowedCopyTransitions("withdrawn"), []);
  assert.equal(isSystemManagedCopyStatus("on_loan"), true);
  assert.equal(isSystemManagedCopyStatus("on_hold"), true);
  assert.equal(isSystemManagedCopyStatus("available"), false);
});

test("Spec 5.3, 5.4, 5.5 lifecycles only expose valid actions and compute card expiry dynamically", () => {
  // 5.3 Reservations
  assert.deepEqual(getAllowedReservationActions("ready"), ["fulfill", "expire", "cancel"]);
  assert.deepEqual(getAllowedReservationActions("waiting"), ["cancel"]);
  assert.deepEqual(getAllowedReservationActions("fulfilled"), []);
  assert.deepEqual(getAllowedReservationActions("expired"), []);
  assert.deepEqual(getAllowedReservationActions("cancelled"), []);

  // 5.4 Fines
  assert.deepEqual(getAllowedFineActions({ status: "unpaid", type: "late" }, { isAdmin: false }), ["collect"]);
  assert.deepEqual(getAllowedFineActions({ status: "partial", type: "late" }, { isAdmin: true }), ["collect", "waive"]);
  assert.deepEqual(getAllowedFineActions({ status: "paid", type: "lost" }, { isAdmin: false }), ["refund"]);
  assert.deepEqual(getAllowedFineActions({ status: "paid", type: "late" }, { isAdmin: true }), []);
  assert.deepEqual(getAllowedFineActions({ status: "waived", type: "late" }, { isAdmin: true }), []);
  assert.deepEqual(getAllowedFineActions({ status: "refunded", type: "lost" }, { isAdmin: true }), []);

  // 5.5 Readers + dynamic card expiry
  assert.deepEqual(getAllowedReaderActions("pending"), ["approve"]);
  assert.deepEqual(getAllowedReaderActions("active"), ["renew-card", "lock", "reissue-card", "close"]);
  assert.deepEqual(getAllowedReaderActions("locked"), ["unlock"]);
  assert.deepEqual(getAllowedReaderActions("closed"), []);

  const refDate = new Date(2026, 11, 13, 12, 0, 0);
  assert.equal(isCardExpired("2026-12-12", refDate), true);
  assert.equal(isCardExpired("2026-12-13", refDate), false);
  assert.equal(isCardExpired("2027-06-30", refDate), false);
});

test("Spec M3a/M3b doc_type helpers set reference default for theses/proceedings and guard thesis fields", () => {
  assert.equal(defaultCirculationTypeForDocType("thesis"), "reference");
  assert.equal(defaultCirculationTypeForDocType("dissertation"), "reference");
  assert.equal(defaultCirculationTypeForDocType("proceedings"), "reference");
  assert.equal(defaultCirculationTypeForDocType("book"), "lend");

  assert.equal(isAcademicThesisDocType("thesis"), true);
  assert.equal(isAcademicThesisDocType("research_report"), true);
  assert.equal(isAcademicThesisDocType("book"), false);
  assert.equal(isAcademicThesisDocType("proceedings"), false);
});

test("Spec M3d reference data CRUD validators and delete guard block deletion when usage_count > 0", () => {
  assert.equal(buildReferenceListPath("categories", "CSDL"), "/api/v1/catalog/categories?q=CSDL");
  assert.equal(buildReferenceListPath("unknown_entity", ""), "/api/v1/catalog/categories");

  assert.deepEqual(validateReferenceForm("categories", { code: "CSDL", name: "Cơ sở dữ liệu" }), {});
  assert.equal(validateReferenceForm("categories", { code: "", name: "" }).code, "required");
  assert.deepEqual(validateReferenceForm("shelves", { code: "B2-04", location: "Tầng 2" }), {});
  assert.equal(validateReferenceForm("shelves", { code: "B2-04", location: "   " }).location, "required");

  assert.equal(canDeleteReferenceItem({ id: 1, usage_count: 0 }), true);
  assert.equal(canDeleteReferenceItem({ id: 2, usage_count: 5 }), false);
});

test("Spec M10 purchase requests lifecycle, reject reason, linked_title_id and open-only duplicate merge", () => {
  assert.equal(buildPurchaseRequestsPath({ status: "new", q: "SQL" }), "/api/v1/purchase-requests?status=new&q=SQL");
  assert.deepEqual(getAllowedPurchaseTransitions("new"), ["approved", "rejected"]);
  assert.deepEqual(getAllowedPurchaseTransitions("approved"), ["ordered", "rejected"]);
  assert.deepEqual(getAllowedPurchaseTransitions("ordered"), ["received"]);
  assert.deepEqual(getAllowedPurchaseTransitions("rejected"), []);
  assert.deepEqual(getAllowedPurchaseTransitions("received"), []);

  assert.equal(isMergeablePurchaseStatus("new"), true);
  assert.equal(isMergeablePurchaseStatus("approved"), true);
  assert.equal(isMergeablePurchaseStatus("rejected"), false);
  assert.equal(isMergeablePurchaseStatus("received"), false);

  assert.deepEqual(
    validateStaffPurchaseForm({
      source_type: "report_b2",
      requested_title: "PostgreSQL Internals",
      requested_author: "Egor Rogov",
      reason: "Tìm 0 kết quả nhiều lần trong báo cáo B2",
    }),
    {}
  );
  assert.equal(validateStaffPurchaseForm({ requested_title: "", requested_author: "", reason: "" }).reason, "required");
  // A manual request must not silently count as a B2 report entry.
  assert.equal(validateStaffPurchaseForm({ source_type: "", requested_title: "A", requested_author: "B", reason: "C" }).source_type, "required");

  assert.equal(validatePurchaseStatusAction({ nextStatus: "rejected", reject_reason: "   " }), "reject_reason_required");
  assert.equal(validatePurchaseStatusAction({ nextStatus: "rejected", reject_reason: "Đã có bản điện tử" }), "");
  assert.equal(validatePurchaseStatusAction({ nextStatus: "received", linked_title_id: "" }), "linked_title_required");
  assert.equal(validatePurchaseStatusAction({ nextStatus: "received", linked_title_id: "42" }), "");

  const rows = [
    { id: 1, status: "new" },
    { id: 2, status: "approved" },
    { id: 3, status: "rejected" },
  ];
  assert.equal(validatePurchaseMerge({ primaryId: 1, duplicateIds: [2], items: rows }), "");
  assert.equal(validatePurchaseMerge({ primaryId: 1, duplicateIds: [3], items: rows }), "not_open");
  assert.equal(validatePurchaseMerge({ primaryId: 1, duplicateIds: [1], items: rows }), "duplicates_required");
});

test("Spec M4a/M4b batch edit validator, source_sheet filter, and import error CSV exporter", () => {
  assert.equal(
    buildQualityQueuePath({ doc_type: "thesis", source_sheet: "LV", missing_field: "supervisor" }),
    "/api/v1/catalog/quality-queue?doc_type=thesis&source_sheet=LV&missing_field=supervisor"
  );
  assert.equal(validateBatchUpdate({ title_ids: [1, 2], field: "publisher", value: "NXB ĐHQGHN" }), "");
  assert.match(validateBatchUpdate({ title_ids: [], field: "publisher", value: "NXB" }), /ít nhất/i);
  assert.match(validateBatchUpdate({ title_ids: [1], field: "pub_year", value: "1750" }), /1800/);

  const csv = buildImportErrorsCsv([
    { row_no: 2, sheet_name: "LV", status: "imported", reason: "" },
    { row_no: 3, sheet_name: "LV", status: "warning", reason: "Thiếu GVHD, năm" },
    { row_no: 4, sheet_name: "S-TV", status: "rejected", reason: 'Thiếu "Nhan đề"' },
  ]);
  const lines = csv.split("\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "row_no,sheet_name,status,reason");
  assert.equal(lines[1], '3,LV,warning,"Thiếu GVHD, năm"');
  assert.equal(lines[2], '4,S-TV,rejected,"Thiếu ""Nhan đề"""');
});

test("Spec M2 approve/lock validators and friendly error sanitizer strip technical CORS wording", () => {
  assert.deepEqual(validateApproveReaderForm({ card_expiry: "2027-06-30" }), {});
  assert.ok(validateApproveReaderForm({ card_expiry: "" }).card_expiry);
  assert.equal(validateLockCardForm({ reason: "Quá hạn nhiều lần" }), "");
  assert.ok(validateLockCardForm({ reason: "  " }));

  const fallback = "Unable to reach the library service right now.";
  assert.equal(toFriendlyErrorMessage(new Error("Failed to fetch due to CORS"), fallback), fallback);
  assert.equal(
    toFriendlyErrorMessage(new Error("Không thể kết nối tới hệ thống thư viện lúc này. Vui lòng thử lại sau ít phút."), fallback),
    fallback
  );
  assert.equal(toFriendlyErrorMessage(new Error("HTTP 409: Trùng ký hiệu kho"), fallback), "HTTP 409: Trùng ký hiệu kho");
});

test("CSV error export neutralizes spreadsheet formula injection prefixes", async () => {
  const { buildImportErrorsCsv } = await import("../src/features/backoffice/curationApi.js");
  const { PURCHASE_SOURCE_TYPES } = await import("../src/features/backoffice/purchaseRequestsApi.js");
  const csv = buildImportErrorsCsv([{ row_no: 2, sheet_name: "LV", status: "rejected", reason: "=HYPERLINK(\"http://evil\")" }]);
  assert.match(csv, /'=HYPERLINK/);
  assert.deepEqual(PURCHASE_SOURCE_TYPES, ["report_b2", "report_s7", "reader"]);
});
