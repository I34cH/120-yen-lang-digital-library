import test from "node:test";
import assert from "node:assert/strict";
import { buildReadersPath, validateCreateReaderForm } from "../src/features/backoffice/readersAdminApi.js";
import {
  MAX_DIGITAL_FILE_BYTES,
  validateCopiesBatchForm,
  validateDigitalFile,
  validateTitleForm,
} from "../src/features/backoffice/catalogAdminApi.js";
import { validateFinePayment, validateWaiveReason } from "../src/features/backoffice/opsAdminApi.js";
import { validatePolicyRow, validateStaffForm } from "../src/features/backoffice/systemAdminApi.js";

test("M2 reader helpers build clean query path and validate desk creation fields", () => {
  assert.equal(buildReadersPath(), "/api/v1/readers");
  assert.equal(
    buildReadersPath({ q: "23001522", status: "pending", faculty: "CNTT" }),
    "/api/v1/readers?q=23001522&status=pending&faculty=CNTT"
  );

  assert.deepEqual(
    validateCreateReaderForm({
      student_code: "23001522",
      full_name: "Hoàng Phi Hùng",
      email: "23001522@hus.edu.vn",
      card_expiry: "2027-06-30",
    }),
    {}
  );
  const bad = validateCreateReaderForm({ student_code: "", full_name: "", email: "bad", card_expiry: "" });
  assert.ok(bad.student_code && bad.full_name && bad.email && bad.card_expiry);
});

test("M3 catalog validators enforce call number, year range, batch copies and 20MB file rules", () => {
  assert.deepEqual(
    validateTitleForm({ call_number: "LV.01", title: "Luận văn mẫu", doc_type: "thesis", pub_year: "2025" }),
    {}
  );
  assert.ok(validateTitleForm({ call_number: "", title: "", doc_type: "", pub_year: "1700" }).pub_year);

  assert.deepEqual(validateCopiesBatchForm({ count: 3, shelf_code: "B2-04", price: 120000 }), {});
  assert.ok(validateCopiesBatchForm({ count: 0, shelf_code: "", price: -10 }).count);

  assert.equal(validateDigitalFile({ name: "toan-van.pdf", size: 1024 }, "full_text"), "");
  assert.equal(validateDigitalFile({ name: "bia.png", size: 1024 }, "cover"), "");
  assert.equal(validateDigitalFile({ name: "bia.jpg", size: 1024 }, "cover"), "");
  assert.match(validateDigitalFile({ name: "bia.webp", size: 1024 }, "cover"), /\.jpg/i);
  assert.match(validateDigitalFile({ name: "empty.pdf", size: 0 }, "full_text"), /trống/i);
  assert.match(validateDigitalFile({ name: "toan-van.docx", size: 1024 }, "full_text"), /\.pdf/i);
  assert.match(validateDigitalFile({ name: "bia.pdf", size: 1024 }, "cover"), /\.jpg/i);
  assert.match(validateDigitalFile({ name: "huge.pdf", size: MAX_DIGITAL_FILE_BYTES + 1 }, "full_text"), /20 MB/i);
});

test("M7 fine validators block overpayment and empty waive reason", () => {
  assert.equal(validateFinePayment({ amount: 25000, remaining: 50000 }), "");
  assert.match(validateFinePayment({ amount: 0, remaining: 50000 }), /lớn hơn 0/i);
  assert.match(validateFinePayment({ amount: 60000, remaining: 50000 }), /vượt quá/i);

  assert.equal(validateWaiveReason("Sinh viên có hoàn cảnh đặc biệt"), "");
  assert.match(validateWaiveReason("   "), /lý do/i);
});

test("M11 admin validators enforce staff role/password and positive reader policy constraints", () => {
  assert.deepEqual(
    validateStaffForm({ full_name: "Thủ thư A", email: "tt@hus.edu.vn", role: "librarian", password: "Password123" }),
    {}
  );
  assert.ok(validateStaffForm({ full_name: "", email: "x", role: "reader", password: "123" }).role);

  assert.equal(
    validatePolicyRow({
      max_items: 5,
      loan_days: 14,
      max_renewals: 2,
      renew_days: 7,
      max_reservations: 3,
      hold_days: 3,
      fine_per_day: 2000,
      lost_fee: 50000,
      max_debt: 200000,
    }),
    ""
  );
  assert.match(
    validatePolicyRow({
      max_items: 0,
      loan_days: 14,
      max_renewals: 2,
      renew_days: 7,
      max_reservations: 3,
      hold_days: 3,
      fine_per_day: 2000,
      lost_fee: 50000,
      max_debt: 200000,
    }),
    /lớn hơn 0/i
  );
});
