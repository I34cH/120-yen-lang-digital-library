import { apiRequest } from "../../core/apiClient.js";

export const STAFF_ROLES = ["librarian", "admin"];
export const READER_ROLES = ["reader"];
export const MAX_PASSWORD_BYTES = 72;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;

export function getUtf8ByteLength(text) {
  const str = String(text || "");
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str).length;
  }
  return new Blob([str]).size;
}

// Client-side UX check for JWT exp claim so expired tokens are dropped before firing dead requests.
export function isJwtExpired(token, nowMs = Date.now()) {
  const raw = String(token || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const json =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("utf8");
    const payload = JSON.parse(json);
    return typeof payload?.exp === "number" && payload.exp * 1000 <= nowMs;
  } catch {
    return false;
  }
}

export function hasRole(user, allowedRoles) {
  if (!user || !user.role) return false;
  return allowedRoles.includes(user.role);
}

export function isStaffUser(user) {
  return hasRole(user, STAFF_ROLES);
}

export function isReaderUser(user) {
  return hasRole(user, READER_ROLES);
}

// Per spec M1 edge case: pending readers can sign in and browse, but see an activation reminder.
export function isPendingReader(user) {
  return user?.role === "reader" && user?.reader_status === "pending";
}

// Per spec M2: "expired" is computed from card_expiry < today, not stored as a separate DB status.
export function isReaderCardExpired(user, now = new Date()) {
  if (!user || user.role !== "reader") return false;
  if (user.is_expired === true) return true;
  if (!user.card_expiry) return false;
  const raw = String(user.card_expiry).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return raw < today;
}

// Returns effective reader card state for UX messaging and eligibility hints (spec 5.5 + M2).
export function getReaderCardState(user, now = new Date()) {
  if (!user || user.role !== "reader") return null;
  const status = user.reader_status || "active";
  if (status === "pending" || status === "locked" || status === "closed") return status;
  if (isReaderCardExpired(user, now)) return "expired";
  return "active";
}

export function defaultLandingRoute(user) {
  return isStaffUser(user) ? "/thu-thu" : "/tra-cuu";
}

// Guards post-login redirects against open redirects, backslash normalization, control chars, and auth-page loops.
export function resolveSafeNextPath(nextPath, fallback = "/tra-cuu") {
  const clean = String(nextPath || "").trim();
  if (!clean.startsWith("/") || clean.startsWith("//")) return fallback;
  if (clean.includes("\\") || CONTROL_CHAR_RE.test(clean)) return fallback;
  if (clean.startsWith("/dang-nhap") || clean.startsWith("/dang-ky")) return fallback;
  return clean;
}

export function buildLoginRedirectPath(pathname = "/", search = "") {
  const target = `${pathname || "/"}${search || ""}`;
  return `/dang-nhap?next=${encodeURIComponent(target)}`;
}

// Maps auth API/network errors to friendly localized keys without exposing raw transport details.
export function classifyAuthError(error, action = "login") {
  const status = Number(error?.status);
  if (!status) return { key: "auth.err.network" };

  if (action === "login") {
    if (status === 423) {
      const lockedUntil = error?.detail?.locked_until;
      if (lockedUntil) {
        const dt = new Date(lockedUntil);
        if (!Number.isNaN(dt.getTime())) {
          const pad = (n) => String(n).padStart(2, "0");
          return {
            key: "auth.err.lockedUntil",
            params: { time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}` },
          };
        }
      }
      return { key: "auth.err.locked" };
    }
    if (status === 401) return { key: "auth.err.invalidCredentials" };
    if (status === 403) return { key: "auth.err.accountDisabled" };
  }

  if (action === "register") {
    if (status === 409) return { key: "auth.err.duplicateAccount" };
  }

  if (action === "changePassword") {
    if (status === 400) return { key: "auth.err.wrongCurrentPassword" };
  }

  return { key: "auth.err.generic" };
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
  if (pw.length < 8 || !pw.trim()) errors.password = "auth.err.passwordMin";
  else if (getUtf8ByteLength(pw) > MAX_PASSWORD_BYTES) errors.password = "auth.err.passwordMaxBytes";
  if (pw !== String(confirm_password || "")) errors.confirm_password = "auth.err.passwordMismatch";
  return errors;
}

export function validateChangePasswordForm({ current_password, new_password, confirm_password }) {
  const errors = {};
  const cur = String(current_password || "");
  const next = String(new_password || "");
  if (!cur) errors.current_password = "auth.err.currentPasswordRequired";
  if (next.length < 8 || !next.trim()) errors.new_password = "auth.err.passwordMin";
  else if (getUtf8ByteLength(next) > MAX_PASSWORD_BYTES) errors.new_password = "auth.err.passwordMaxBytes";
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
