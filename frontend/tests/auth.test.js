import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultLandingRoute,
  hasRole,
  isPendingReader,
  isStaffUser,
  validateLoginForm,
  validateRegisterForm,
} from "../src/features/auth/authApi.js";

test("role helpers enforce reader, librarian and admin access cleanly", () => {
  const reader = { role: "reader", reader_status: "active" };
  const pending = { role: "reader", reader_status: "pending" };
  const librarian = { role: "librarian", reader_status: null };
  const admin = { role: "admin", reader_status: null };

  assert.equal(hasRole(null, ["reader"]), false);
  assert.equal(isStaffUser(reader), false);
  assert.equal(isStaffUser(librarian), true);
  assert.equal(isStaffUser(admin), true);
  assert.equal(isPendingReader(pending), true);
  assert.equal(isPendingReader(reader), false);
  assert.equal(defaultLandingRoute(reader), "/tra-cuu");
  assert.equal(defaultLandingRoute(librarian), "/thu-thu");
  assert.equal(defaultLandingRoute(admin), "/thu-thu");
});

test("validateLoginForm accepts valid credentials and flags blank fields", () => {
  assert.deepEqual(validateLoginForm({ identifier: "23001522", password: "secret" }), {});
  const missing = validateLoginForm({ identifier: "   ", password: "" });
  assert.equal(missing.identifier, "auth.err.identifierRequired");
  assert.equal(missing.password, "auth.err.passwordRequired");
});

test("validateRegisterForm validates student code, email format and password match", () => {
  assert.deepEqual(
    validateRegisterForm({
      student_code: "23001522",
      full_name: "Hoàng Phi Hùng",
      email: "23001522@hus.edu.vn",
      password: "Password123",
      confirm_password: "Password123",
    }),
    {}
  );

  const bad = validateRegisterForm({
    student_code: "",
    full_name: "",
    email: "not-an-email",
    password: "123",
    confirm_password: "456",
  });
  assert.equal(bad.student_code, "auth.err.studentCodeRequired");
  assert.equal(bad.full_name, "auth.err.fullNameRequired");
  assert.equal(bad.email, "auth.err.emailInvalid");
  assert.equal(bad.password, "auth.err.passwordMin");
  assert.equal(bad.confirm_password, "auth.err.passwordMismatch");
});
