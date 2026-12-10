import { apiRequest } from "../../core/apiClient.js";

export const STAFF_ROLES = ["librarian", "admin"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function hasRole(user, allowedRoles) {
  if (!user || !user.role) return false;
  return allowedRoles.includes(user.role);
}

export function isStaffUser(user) {
  return hasRole(user, STAFF_ROLES);
}

// Per spec M1 edge case: pending readers can sign in and browse, but see an activation reminder.
export function isPendingReader(user) {
  return user?.role === "reader" && user?.reader_status === "pending";
}

export function defaultLandingRoute(user) {
  return isStaffUser(user) ? "/thu-thu" : "/tra-cuu";
}

export function validateLoginForm({ identifier, password }) {
  const errors = {};
  if (!String(identifier || "").trim()) errors.identifier = "auth.err.identifierRequired";
  if (!String(password || "")) errors.password = "auth.err.passwordRequired";
  return errors;
}

export function validateRegisterForm({ student_code, full_name, email, password, confirm_password }) {
  const errors = {};
  if (!String(student_code || "").trim()) errors.student_code = "auth.err.studentCodeRequired";
  if (!String(full_name || "").trim()) errors.full_name = "auth.err.fullNameRequired";
  const cleanEmail = String(email || "").trim();
  if (!cleanEmail) errors.email = "auth.err.emailRequired";
  else if (!EMAIL_RE.test(cleanEmail)) errors.email = "auth.err.emailInvalid";

  const pw = String(password || "");
  if (pw.length < 8) errors.password = "auth.err.passwordMin";
  if (pw !== String(confirm_password || "")) errors.confirm_password = "auth.err.passwordMismatch";
  return errors;
}

export function validateChangePasswordForm({ current_password, new_password, confirm_password }) {
  const errors = {};
  const cur = String(current_password || "");
  const next = String(new_password || "");
  if (!cur) errors.current_password = "auth.err.currentPasswordRequired";
  if (next.length < 8) errors.new_password = "auth.err.passwordMin";
  else if (next === cur) errors.new_password = "auth.err.passwordSameAsOld";
  if (next !== String(confirm_password || "")) errors.confirm_password = "auth.err.passwordMismatch";
  return errors;
}

export function loginRequest({ identifier, password }, options) {
  return apiRequest("/api/v1/auth/login", {
    method: "POST",
    body: { identifier: identifier.trim(), password },
    ...options,
  });
}

export function registerRequest({ student_code, full_name, email, password }, options) {
  return apiRequest("/api/v1/auth/register", {
    method: "POST",
    body: {
      student_code: student_code.trim(),
      full_name: full_name.trim(),
      email: email.trim(),
      password,
    },
    ...options,
  });
}

export function fetchCurrentUser(token, options) {
  return apiRequest("/api/v1/auth/me", { token, ...options });
}

export function changePasswordRequest({ current_password, new_password }, token) {
  return apiRequest("/api/v1/auth/change-password", {
    method: "POST",
    token,
    body: { current_password, new_password },
  });
}
