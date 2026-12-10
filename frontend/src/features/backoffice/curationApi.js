import { apiRequest } from "../../core/apiClient.js";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MISSING_FIELD_OPTIONS = [
  { value: "", label: "Tất cả trường thiếu" },
  { value: "author", label: "Thiếu tác giả" },
  { value: "supervisor", label: "Thiếu GVHD" },
  { value: "publisher", label: "Thiếu NXB" },
  { value: "pub_year", label: "Thiếu năm xuất bản" },
  { value: "category", label: "Thiếu chủ đề" },
];

export function validateImportFile(file) {
  if (!file) return "Vui lòng chọn tệp Excel (.xlsx) hoặc CSV (.csv).";
  const name = String(file.name || "").toLowerCase();
  if (!name.endsWith(".xlsx") && !name.endsWith(".csv")) {
    return "Chỉ chấp nhận định dạng .xlsx hoặc .csv.";
  }
  if (Number(file.size) > MAX_IMPORT_BYTES) {
    return "Dung lượng tệp vượt quá giới hạn 5 MB.";
  }
  return "";
}

export function buildQualityQueuePath({ doc_type = "", missing_field = "", max_score = "" } = {}) {
  const params = new URLSearchParams();
  if (doc_type) params.set("doc_type", doc_type);
  if (missing_field) params.set("missing_field", missing_field);
  if (max_score) params.set("max_score", String(max_score));
  const qs = params.toString();
  return qs ? `/api/v1/catalog/quality-queue?${qs}` : "/api/v1/catalog/quality-queue";
}

export function fetchQualityQueue(filters, token, options) {
  return apiRequest(buildQualityQueuePath(filters), { token, ...options });
}

export function batchUpdateTitles({ title_ids, updates }, token) {
  return apiRequest("/api/v1/catalog/batch-update", {
    method: "PATCH",
    token,
    body: { title_ids, updates },
  });
}

export function flagTitleField(titleId, { field, flag }, token) {
  return apiRequest(`/api/v1/catalog/titles/${encodeURIComponent(titleId)}/flags`, {
    method: "POST",
    token,
    body: { field, flag },
  });
}

export function uploadExcelImport(file, token) {
  const formData = new FormData();
  formData.append("file", file);
  return apiRequest("/api/v1/catalog/imports", {
    method: "POST",
    token,
    body: formData,
  });
}
