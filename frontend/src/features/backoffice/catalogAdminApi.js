import { apiRequest } from "../../core/apiClient.js";
import { isAcademicThesisDocType } from "./lifecycleRules.js";

export const MAX_DIGITAL_FILE_BYTES = 20 * 1024 * 1024;

export const DOC_TYPE_LABELS_VI = {
  book: "Sách",
  dissertation: "Luận án",
  thesis: "Luận văn",
  graduation_thesis: "Khoá luận",
  proceedings: "Kỷ yếu",
  research_report: "Báo cáo khoa học",
};

export const FILE_KIND_OPTIONS = [
  { value: "full_text", label: "Toàn văn (PDF)" },
  { value: "cover", label: "Ảnh bìa (JPG/PNG/WebP)" },
  { value: "toc", label: "Mục lục (PDF)" },
  { value: "abstract", label: "Tóm tắt (PDF)" },
];

export function validateTitleForm({ call_number, title, doc_type, pub_year }) {
  const errors = {};
  if (!String(call_number || "").trim()) errors.call_number = "Nhập ký hiệu kho duy nhất (VD: LV.01).";
  if (!String(title || "").trim()) errors.title = "Nhập tên đầu tài liệu.";
  if (!String(doc_type || "").trim()) errors.doc_type = "Chọn loại tài liệu.";
  if (pub_year !== "" && pub_year !== null && pub_year !== undefined) {
    const y = Number(pub_year);
    const maxYear = new Date().getFullYear();
    if (!Number.isInteger(y) || y < 1800 || y > maxYear) {
      errors.pub_year = `Năm xuất bản phải nằm trong 1800–${maxYear}.`;
    }
  }
  return errors;
}

export function validateCopiesBatchForm({ count, shelf_code, price }) {
  const errors = {};
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1 || n > 100) errors.count = "Số bản thêm phải từ 1 đến 100.";
  if (!String(shelf_code || "").trim()) errors.shelf_code = "Nhập mã kệ lưu trữ.";
  if (price !== "" && Number(price) < 0) errors.price = "Giá tiền không được âm.";
  return errors;
}

export function validateDigitalFile(file, kind) {
  if (!file) return "Vui lòng chọn tệp số hoá để tải lên.";
  if (Number(file.size) > MAX_DIGITAL_FILE_BYTES) {
    return "Dung lượng tệp vượt quá giới hạn 20 MB.";
  }
  const name = String(file.name || "").toLowerCase();
  if (kind === "cover") {
    if (!/\.(jpg|jpeg|png|webp)$/.test(name)) return "Ảnh bìa chỉ hỗ trợ .jpg, .png hoặc .webp.";
  } else if (!name.endsWith(".pdf")) {
    return "Tài liệu toàn văn / mục lục / tóm tắt chỉ hỗ trợ định dạng .pdf.";
  }
  return "";
}

function buildTitleBody(payload) {
  const isAcademic = isAcademicThesisDocType(payload.doc_type);
  const body = {
    call_number: payload.call_number.trim(),
    doc_type: payload.doc_type,
    title: payload.title.trim(),
    authors: String(payload.authors || "")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean),
    publisher: payload.publisher?.trim() || undefined,
    pub_year: payload.pub_year ? Number(payload.pub_year) : undefined,
    isbn: payload.isbn?.trim() || undefined,
    language: payload.language?.trim() || undefined,
    summary: payload.summary?.trim() || undefined,
  };
  if (isAcademic) {
    body.degree_level = payload.degree_level?.trim() || undefined;
    body.education_system = payload.education_system?.trim() || undefined;
    body.cohort = payload.cohort?.trim() || undefined;
    body.survey_org = payload.survey_org?.trim() || undefined;
    body.report_kind = payload.report_kind?.trim() || undefined;
  }
  return body;
}

export function fetchAdminTitles({ q = "", doc_type = "" } = {}, token, options) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (doc_type) params.set("doc_type", doc_type);
  params.set("page_size", "30");
  return apiRequest(`/api/v1/documents?${params.toString()}`, { token, ...options });
}

export function fetchAdminTitleDetail(titleId, token, options) {
  return apiRequest(`/api/v1/documents/${encodeURIComponent(titleId)}`, { token, ...options });
}

export function createTitle(payload, token) {
  return apiRequest("/api/v1/catalog/titles", {
    method: "POST",
    token,
    body: buildTitleBody(payload),
  });
}

export function updateTitle(titleId, payload, token) {
  return apiRequest(`/api/v1/catalog/titles/${encodeURIComponent(titleId)}`, {
    method: "PATCH",
    token,
    body: buildTitleBody(payload),
  });
}

export function deleteTitle(titleId, token) {
  return apiRequest(`/api/v1/catalog/titles/${encodeURIComponent(titleId)}`, {
    method: "DELETE",
    token,
  });
}

export function addBookCopies(titleId, payload, token) {
  return apiRequest(`/api/v1/catalog/titles/${encodeURIComponent(titleId)}/copies`, {
    method: "POST",
    token,
    body: {
      count: Number(payload.count),
      shelf_code: payload.shelf_code.trim(),
      circulation_type: payload.circulation_type,
      source: payload.source,
      price: payload.price ? Number(payload.price) : 0,
    },
  });
}

export function updateCopyStatus(copyId, { status, shelf_id, reason }, token) {
  return apiRequest(`/api/v1/catalog/copies/${encodeURIComponent(copyId)}`, {
    method: "PATCH",
    token,
    body: {
      status,
      shelf_id: shelf_id || undefined,
      reason: reason?.trim() || undefined,
    },
  });
}

export function uploadTitleFile(titleId, { file, kind, access_level }, token) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("kind", kind);
  formData.append("access_level", access_level);
  return apiRequest(`/api/v1/catalog/titles/${encodeURIComponent(titleId)}/files`, {
    method: "POST",
    token,
    body: formData,
  });
}

export function deleteTitleFile(titleId, fileId, token) {
  return apiRequest(
    `/api/v1/catalog/titles/${encodeURIComponent(titleId)}/files/${encodeURIComponent(fileId)}`,
    { method: "DELETE", token }
  );
}

export function fetchTitleEdits(titleId, token, options) {
  return apiRequest(`/api/v1/catalog/titles/${encodeURIComponent(titleId)}/edits`, { token, ...options });
}

export function undoCatalogEdit(editId, token) {
  return apiRequest(`/api/v1/catalog/edits/${encodeURIComponent(editId)}/undo`, { method: "POST", token });
}
