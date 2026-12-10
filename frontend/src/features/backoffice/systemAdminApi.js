import { apiRequest } from "../../core/apiClient.js";

export const ADMIN_SECTIONS = ["nhan-vien", "chinh-sach", "gop-trung", "nhat-ky"];

export function validateStaffForm({ full_name, email, role, password }) {
  const errors = {};
  if (!String(full_name || "").trim()) errors.full_name = "Nhập họ tên nhân viên.";
  const mail = String(email || "").trim();
  if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) errors.email = "Email không hợp lệ.";
  if (role !== "librarian" && role !== "admin") errors.role = "Vai trò phải là Thủ thư hoặc Admin.";
  if (String(password || "").length < 8) errors.password = "Mật khẩu khởi tạo tối thiểu 8 ký tự.";
  return errors;
}

export function validatePolicyRow(row) {
  const positiveFields = ["max_items", "loan_days", "max_renewals", "renew_days", "max_reservations", "hold_days"];
  for (const key of positiveFields) {
    if (!Number.isFinite(Number(row[key])) || Number(row[key]) <= 0) {
      return `Trường ${key} phải lớn hơn 0 (spec 8.2).`;
    }
  }
  const nonNegativeFields = ["fine_per_day", "lost_fee", "max_debt"];
  for (const key of nonNegativeFields) {
    if (!Number.isFinite(Number(row[key])) || Number(row[key]) < 0) {
      return `Trường ${key} không được âm (spec 8.2).`;
    }
  }
  return "";
}

export function fetchAdminSectionData(section, params, token, options) {
  if (section === "chinh-sach") return apiRequest("/api/v1/admin/reader-types", { token, ...options });
  if (section === "gop-trung") {
    const entity = params?.entity || "authors";
    return apiRequest(`/api/v1/admin/duplicates?entity=${encodeURIComponent(entity)}`, { token, ...options });
  }
  if (section === "nhat-ky") {
    const qs = new URLSearchParams();
    if (params?.q?.trim()) qs.set("q", params.q.trim());
    const str = qs.toString();
    return apiRequest(str ? `/api/v1/admin/audit-logs?${str}` : "/api/v1/admin/audit-logs", { token, ...options });
  }
  return apiRequest("/api/v1/admin/staff", { token, ...options });
}

export function createStaffUser(payload, token) {
  return apiRequest("/api/v1/admin/staff", {
    method: "POST",
    token,
    body: {
      full_name: payload.full_name.trim(),
      email: payload.email.trim(),
      role: payload.role,
      password: payload.password,
    },
  });
}

export function toggleStaffActive(staffId, active, token) {
  return apiRequest(`/api/v1/admin/staff/${encodeURIComponent(staffId)}/status`, {
    method: "PATCH",
    token,
    body: { is_active: active },
  });
}

export function updateReaderPolicy(typeId, payload, token) {
  return apiRequest(`/api/v1/admin/reader-types/${encodeURIComponent(typeId)}`, {
    method: "PATCH",
    token,
    body: payload,
  });
}

export function mergeDuplicatePair({ entity, source_id, target_id }, token) {
  return apiRequest("/api/v1/admin/duplicates/merge", {
    method: "POST",
    token,
    body: { entity, source_id, target_id },
  });
}
