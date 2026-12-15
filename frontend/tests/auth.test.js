import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLoginRedirectPath,
  classifyAuthError,
  defaultLandingRoute,
  getReaderCardState,
  hasRole,
  isJwtExpired,
  isPendingReader,
  isReaderCardExpired,
  isReaderUser,
  isStaffUser,
  resolveSafeNextPath,
  validateChangePasswordForm,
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

  // PR #34 bcrypt 72-byte UTF-8 limit & whitespace-only rejection
  const longUtf8 = "ă".repeat(40); // 80 bytes UTF-8
  const tooLong = validateRegisterForm({
    student_code: "23001522",
    full_name: "Hoàng Phi Hùng",
    email: "23001522@hus.edu.vn",
    password: longUtf8,
    confirm_password: longUtf8,
  });
  assert.equal(tooLong.password, "auth.err.passwordMaxBytes");

  const blankPw = validateRegisterForm({
    student_code: "23001522",
    full_name: "Hoàng Phi Hùng",
    email: "23001522@hus.edu.vn",
    password: "        ",
    confirm_password: "        ",
  });
  assert.equal(blankPw.password, "auth.err.passwordMin");
});

test("validateChangePasswordForm enforces non-empty current, length >= 8, distinctness and match", () => {
  assert.deepEqual(
    validateChangePasswordForm({
      current_password: "OldPassword1",
      new_password: "NewPassword2",
      confirm_password: "NewPassword2",
    }),
    {}
  );

  const missingAndShort = validateChangePasswordForm({
    current_password: "",
    new_password: "123",
    confirm_password: "456",
  });
  assert.equal(missingAndShort.current_password, "auth.err.currentPasswordRequired");
  assert.equal(missingAndShort.new_password, "auth.err.passwordMin");
  assert.equal(missingAndShort.confirm_password, "auth.err.passwordMismatch");

  const sameAsOld = validateChangePasswordForm({
    current_password: "SamePassword1",
    new_password: "SamePassword1",
    confirm_password: "SamePassword1",
  });
  assert.equal(sameAsOld.new_password, "auth.err.passwordSameAsOld");
});

test("reader card state computes expiry dynamically and preserves pending/locked/closed states", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  assert.equal(isReaderUser({ role: "reader" }), true);
  assert.equal(isReaderUser({ role: "librarian" }), false);

  assert.equal(getReaderCardState({ role: "reader", reader_status: "pending" }, now), "pending");
  assert.equal(getReaderCardState({ role: "reader", reader_status: "locked" }, now), "locked");
  assert.equal(getReaderCardState({ role: "reader", reader_status: "closed" }, now), "closed");
  assert.equal(
    getReaderCardState({ role: "reader", reader_status: "active", card_expiry: "2026-12-01" }, now),
    "expired"
  );
  assert.equal(
    isReaderCardExpired({ role: "reader", reader_status: "active", card_expiry: "2027-06-30" }, now),
    false
  );
  assert.equal(
    getReaderCardState({ role: "reader", reader_status: "active", card_expiry: "2027-06-30" }, now),
    "active"
  );
  assert.equal(getReaderCardState({ role: "librarian" }, now), null);
});

test("resolveSafeNextPath and buildLoginRedirectPath guard against open redirects and loops", () => {
  assert.equal(resolveSafeNextPath("/tai-lieu/12?tab=files", "/tra-cuu"), "/tai-lieu/12?tab=files");
  assert.equal(resolveSafeNextPath("//evil.example/steal", "/tra-cuu"), "/tra-cuu");
  assert.equal(resolveSafeNextPath("/\\evil.example/steal", "/tra-cuu"), "/tra-cuu");
  assert.equal(resolveSafeNextPath("/tai-lieu/12\r\nSet-Cookie:a=1", "/tra-cuu"), "/tra-cuu");
  assert.equal(resolveSafeNextPath("https://evil.example", "/tra-cuu"), "/tra-cuu");
  assert.equal(resolveSafeNextPath("/dang-nhap?next=/x", "/tra-cuu"), "/tra-cuu");
  assert.equal(resolveSafeNextPath("/dang-ky", "/tra-cuu"), "/tra-cuu");
  assert.equal(buildLoginRedirectPath("/tai-lieu/12", "?tab=copies"), "/dang-nhap?next=%2Ftai-lieu%2F12%3Ftab%3Dcopies");
});

test("classifyAuthError maps M1 lockout (423), invalid credentials, duplicates and network failures", () => {
  assert.equal(classifyAuthError({ status: 423 }, "login").key, "auth.err.locked");
  const withTime = classifyAuthError(
    { status: 423, detail: { code: "account_locked", locked_until: "2026-12-15T09:15:00Z" } },
    "login"
  );
  assert.equal(withTime.key, "auth.err.lockedUntil");
  assert.match(withTime.params.time, /^\d{2}:\d{2}$/);
  assert.equal(classifyAuthError({ status: 401 }, "login").key, "auth.err.invalidCredentials");
  assert.equal(classifyAuthError({ status: 403 }, "login").key, "auth.err.accountDisabled");
  assert.equal(classifyAuthError({ status: 409 }, "register").key, "auth.err.duplicateAccount");
  assert.equal(classifyAuthError({ status: 400 }, "changePassword").key, "auth.err.wrongCurrentPassword");
  assert.equal(classifyAuthError({ status: 401 }, "changePassword").key, "auth.err.generic");
  assert.equal(classifyAuthError(new Error("fetch failed"), "login").key, "auth.err.network");
});

test("isJwtExpired detects expired JWT exp claims without throwing on invalid tokens", () => {
  const makeJwt = (exp) => {
    const payload = Buffer.from(JSON.stringify({ sub: "1", exp })).toString("base64url");
    return `eyJhbGciOiJIUzI1NiJ9.${payload}.sig`;
  };
  const nowMs = Date.parse("2026-12-15T08:00:00Z");
  assert.equal(isJwtExpired(makeJwt(Math.floor(nowMs / 1000) - 60), nowMs), true);
  assert.equal(isJwtExpired(makeJwt(Math.floor(nowMs / 1000) + 3600), nowMs), false);
  assert.equal(isJwtExpired("not-a-jwt", nowMs), false);
});
