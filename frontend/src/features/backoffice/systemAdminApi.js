import { apiRequest } from "../../core/apiClient.js";

export const ADMIN_SECTIONS = ["nhan-vien", "chinh-sach", "gop-trung", "nhat-ky"];
export const AUDIT_SOURCE_TABLES = ["catalog_edits", "copy_status_history", "reader_status_history"];

export const POLICY_FIELDS = [
  { key: "max_items", min: 1, wide: false },
  { key: "loan_days", min: 1, wide: false },
  { key: "max_renewals", min: 1, wide: false },
  { key: "renew_days", min: 1, wide: false },
  { key: "max_reservations", min: 1, wide: false },
  { key: "hold_days", min: 1, wide: false },
  { key: "fine_per_day", min: 0, wide: true },
  { key: "lost_fee", min: 0, wide: true },
  { key: "card_fee", min: 0, wide: true },
  { key: "max_debt", min: 0, wide: true },
];

export function validateStaffForm({ full_name, email, role, password }) {
  const errors = {};
  if (!String(full_name || "").trim()) errors.full_name = "Nhập họ tên nhân viên.";
  const mail = String(email || "").trim();
  if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) errors.email = "Email không hợp lệ.";
  if (role !== "librarian" && role !== "admin") errors.role = "Vai trò phải là Thủ thư hoặc Admin.";
  if (String(password || "").length < 8) errors.password = "Mật khẩu khởi tạo tối thiểu 8 ký tự.";
  return errors;
}

// Spec M1 edge case: an Admin cannot lock themselves and at least 1 active Admin must remain.
export function canToggleStaffActive(member, staffList, currentUserId) {
  if (!member) return { allowed: false, reason: "invalid" };
  if (member.id === currentUserId) {
    return { allowed: false, reason: "self" };
  }
  if (member.role === "admin" && member.is_active) {
    const activeAdmins = (staffList || []).filter((m) => m.role === "admin" && m.is_active).length;
    if (activeAdmins <= 1) {
      return { allowed: false, reason: "last_admin" };
    }
  }
  return { allowed: true, reason: "" };
}

export function validatePolicyRow(row) {
  const positiveFields = ["max_items", "loan_days", "max_renewals", "renew_days", "max_reservations", "hold_days"];
  for (const key of positiveFields) {
    if (!Number.isFinite(Number(row[key])) || Number(row[key]) <= 0) {
      return `Trường ${key} phải lớn hơn 0.`;
    }
  }
  const nonNegativeFields = ["fine_per_day", "lost_fee", "max_debt"];
  for (const key of nonNegativeFields) {
    if (!Number.isFinite(Number(row[key])) || Number(row[key]) < 0) {
      return `Trường ${key} không được âm.`;
    }
  }
  if (row.card_fee !== undefined && row.card_fee !== null && row.card_fee !== "") {
    if (!Number.isFinite(Number(row.card_fee)) || Number(row.card_fee) < 0) {
      return "Trường card_fee không được âm.";
    }
  }
  return "";
}

export function isPolicyRowDirty(original, draft) {
  if (!original || !draft) return false;
  return POLICY_FIELDS.some(({ key }) => {
    if (original[key] === undefined && (draft[key] === undefined || draft[key] === "")) return false;
    return Number(original[key] ?? 0) !== Number(draft[key] ?? 0);
  });
}

// Spec M4c: prepare & reverse canonical direction during the Merge Preview step.
export function createMergePreview(pair, entity) {
  if (!pair) return null;
  return {
    entity: entity || "authors",
    source_id: pair.source_id,
    source_name: pair.source_name,
    source_count: Number(pair.source_count) || 0,
    target_id: pair.target_id,
    target_name: pair.target_name,
    target_count: Number(pair.target_count) || 0,
    similarity: Number(pair.similarity) || 0,
    overlap_count: Number(pair.overlap_count) || 0,
    sample_titles: Array.isArray(pair.sample_titles) ? pair.sample_titles : [],
  };
}

export function swapMergePreview(preview) {
  if (!preview) return null;
  return {
    ...preview,
    source_id: preview.target_id,
    source_name: preview.target_name,
    source_count: preview.target_count,
    target_id: preview.source_id,
    target_name: preview.source_name,
    target_count: preview.source_count,
  };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function buildAuditLogsPath({ q = "", source_table = "", date_from = "", date_to = "" } = {}) {
  const qs = new URLSearchParams();
  const cleanQ = String(q || "").trim();
  if (cleanQ) qs.set("q", cleanQ);
  if (AUDIT_SOURCE_TABLES.includes(source_table)) qs.set("source_table", source_table);
  if (ISO_DATE_RE.test(date_from || "")) qs.set("date_from", date_from);
  if (ISO_DATE_RE.test(date_to || "")) qs.set("date_to", date_to);
  const str = qs.toString();
  return str ? `/api/v1/admin/audit-logs?${str}` : "/api/v1/admin/audit-logs";
}

export function fetchAdminSectionData(section, params, token, options) {
  if (section === "chinh-sach") return apiRequest("/api/v1/admin/reader-types", { token, ...options });
  if (section === "gop-trung") {
    const entity = params?.entity || "authors";
    return apiRequest(`/api/v1/admin/duplicates?entity=${encodeURIComponent(entity)}`, { token, ...options });
  }
  if (section === "nhat-ky") {
    return apiRequest(buildAuditLogsPath(params), { token, ...options });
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
  const body = {
    max_items: Number(payload.max_items),
    loan_days: Number(payload.loan_days),
    max_renewals: Number(payload.max_renewals),
    renew_days: Number(payload.renew_days),
    max_reservations: Number(payload.max_reservations),
    hold_days: Number(payload.hold_days),
    fine_per_day: Number(payload.fine_per_day),
    lost_fee: Number(payload.lost_fee),
    max_debt: Number(payload.max_debt),
  };
  if (payload.card_fee !== undefined && payload.card_fee !== "") {
    body.card_fee = Number(payload.card_fee);
  }
  return apiRequest(`/api/v1/admin/reader-types/${encodeURIComponent(typeId)}`, {
    method: "PATCH",
    token,
    body,
  });
}

export function mergeDuplicatePair({ entity, source_id, target_id }, token) {
  return apiRequest("/api/v1/admin/duplicates/merge", {
    method: "POST",
    token,
    body: { entity, source_id, target_id },
  });
}
