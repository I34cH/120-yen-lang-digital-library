import { apiRequest } from "../../core/apiClient.js";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MISSING_FIELD_OPTIONS = [
  { value: "", label: "Tất cả trường thiếu" },
  { value: "author", label: "Thiếu tác giả" },
  { value: "supervisor", label: "Thiếu GVHD" },
  { value: "publisher", label: "Thiếu NXB" },
  { value: "pub_year", label: "Thiếu năm xuất bản" },
  { value: "category", label: "Thiếu chủ đề" },
  { value: "degree_level", label: "Thiếu bậc đào tạo" },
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

export function buildQualityQueuePath({ doc_type = "", source_sheet = "", missing_field = "", max_score = "" } = {}) {
  const params = new URLSearchParams();
  if (doc_type) params.set("doc_type", doc_type);
  if (String(source_sheet || "").trim()) params.set("source_sheet", String(source_sheet).trim());
  if (missing_field) params.set("missing_field", missing_field);
  if (max_score) params.set("max_score", String(max_score));
  const qs = params.toString();
  return qs ? `/api/v1/catalog/quality-queue?${qs}` : "/api/v1/catalog/quality-queue";
}

export function validateBatchUpdate({ title_ids, field, value }) {
  if (!Array.isArray(title_ids) || title_ids.length === 0) return "Chọn ít nhất một bản ghi.";
  const clean = String(value || "").trim();
  if (!clean) return "Nhập giá trị cần gán hàng loạt.";
  if (field === "pub_year") {
    const year = Number(clean);
    const maxYear = new Date().getFullYear();
    if (!Number.isInteger(year) || year < 1800 || year > maxYear) {
      return `Năm xuất bản phải nằm trong 1800–${maxYear}.`;
    }
  }
  return "";
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// Spec M4a item 5: export non-imported rows (warning, skipped, rejected) to CSV.
export function buildImportErrorsCsv(rows) {
  const problemRows = (Array.isArray(rows) ? rows : []).filter((row) => row.status !== "imported");
  const header = ["row_no", "sheet_name", "status", "reason"];
  const lines = [header.join(",")];
  for (const row of problemRows) {
    lines.push(
      [
        escapeCsvCell(row.row_no ?? ""),
        escapeCsvCell(row.sheet_name ?? ""),
        escapeCsvCell(row.status ?? ""),
        escapeCsvCell(row.reason || row.message || ""),
      ].join(",")
    );
  }
  return lines.join("\n");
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

export function undoBatchEdit(batchEditId, token) {
  return apiRequest(`/api/v1/catalog/batch-edits/${encodeURIComponent(batchEditId)}/undo`, {
    method: "POST",
    token,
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

export function fetchImportBatches(token, options) {
  return apiRequest("/api/v1/catalog/imports", { token, ...options });
}
