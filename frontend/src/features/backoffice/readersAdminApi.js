import { apiRequest } from "../../core/apiClient.js";

export const READER_STATUS_OPTIONS = [
  { value: "", label: "Tất cả trạng thái" },
  { value: "pending", label: "Chờ duyệt" },
  { value: "active", label: "Đang hoạt động" },
  { value: "locked", label: "Đang khoá" },
  { value: "closed", label: "Đã đóng thẻ" },
];

export const READER_STATUS_META = {
  pending: { label: "Chờ duyệt", tone: "warn" },
  active: { label: "Hoạt động", tone: "ok" },
  locked: { label: "Đã khoá", tone: "danger" },
  closed: { label: "Đã đóng", tone: "" },
};

export function buildReadersPath({ q = "", status = "", faculty = "" } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (status) params.set("status", status);
  if (faculty.trim()) params.set("faculty", faculty.trim());
  const qs = params.toString();
  return qs ? `/api/v1/readers?${qs}` : "/api/v1/readers";
}

export function validateCreateReaderForm({ student_code, full_name, email, card_expiry }) {
  const errors = {};
  if (!String(student_code || "").trim()) errors.student_code = "Nhập mã SV / mã cán bộ.";
  if (!String(full_name || "").trim()) errors.full_name = "Nhập họ và tên bạn đọc.";
  const mail = String(email || "").trim();
  if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) errors.email = "Email không hợp lệ.";
  if (!String(card_expiry || "").trim()) errors.card_expiry = "Chọn ngày hết hạn thẻ.";
  return errors;
}

export function validateApproveReaderForm({ card_expiry }) {
  const errors = {};
  if (!String(card_expiry || "").trim()) errors.card_expiry = "Chọn ngày hết hạn thẻ.";
  return errors;
}

export function validateLockCardForm({ reason }) {
  if (!String(reason || "").trim()) return "Vui lòng nhập lý do khoá thẻ.";
  return "";
}

export function fetchReaders(filters, token, options) {
  return apiRequest(buildReadersPath(filters), { token, ...options });
}

export function fetchReaderProfile(readerId, token, options) {
  return apiRequest(`/api/v1/readers/${encodeURIComponent(readerId)}`, { token, ...options });
}

export function createDeskReader(payload, token) {
  return apiRequest("/api/v1/readers", {
    method: "POST",
    token,
    body: {
      student_code: payload.student_code.trim(),
      full_name: payload.full_name.trim(),
      email: payload.email.trim(),
      reader_type: payload.reader_type || "student",
      faculty: payload.faculty?.trim() || undefined,
      card_expiry: payload.card_expiry,
    },
  });
}

export function approveReader(readerId, payload, token) {
  return apiRequest(`/api/v1/readers/${encodeURIComponent(readerId)}/approve`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function performCardAction(readerId, action, payload, token) {
  return apiRequest(`/api/v1/readers/${encodeURIComponent(readerId)}/${action}`, {
    method: "POST",
    token,
    body: payload,
  });
}

export function resetReaderPassword(readerId, token) {
  return apiRequest(`/api/v1/readers/${encodeURIComponent(readerId)}/reset-password`, {
    method: "POST",
    token,
  });
}
