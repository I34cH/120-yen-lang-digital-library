import { apiRequest } from "../../core/apiClient.js";
import { DOC_TYPES } from "../catalog/docTypes.js";

export const REPORT_TABS = [
  "s2",
  "s3",
  "s4",
  "s5",
  "s6",
  "s7",
  "b1",
  "b2",
  "b3",
  "b4",
  "b5",
  "b6",
  "q1",
];

export const REPORT_GROUPS = [
  { key: "circulation", tabs: ["s2", "s3", "s4", "s5", "s6", "s7"] },
  { key: "behavior", tabs: ["b1", "b2", "b3", "b4", "b5", "b6"] },
  { key: "quality", tabs: ["q1"] },
];

export const REPORT_PAGE_SIZE = 10;
export const INVENTORY_STATUSES = ["available", "on_loan", "on_hold", "in_repair", "lost", "withdrawn"];
export const Q1_FIELDS = ["authors", "supervisor", "publisher", "pub_year", "degree_level", "survey_org", "category"];
export const B4_DOW_ORDER = [1, 2, 3, 4, 5, 6, 0];

const isYear = (value) => /^\d{4}$/.test(value || "");
const isPositiveInt = (value) => /^\d+$/.test(value || "") && Number(value) > 0;
const isIsoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "");
const isPositiveNumber = (value) => {
  if (value === "" || value === null || value === undefined) return false;
  const num = Number(value);
  return Number.isFinite(num) && num > 0;
};

// Keeps the exact 6-key URL state shape for S2/S3 while accepting all 13 report tab IDs.
export function readReportState(searchParams) {
  const report = searchParams.get("report");
  const year = searchParams.get("year");
  const docType = searchParams.get("doc_type");
  const facultyId = searchParams.get("faculty_id");
  const minDays = searchParams.get("min_days_late");

  return {
    report: REPORT_TABS.includes(report) ? report : "s2",
    year: isYear(year) ? year : "",
    doc_type: DOC_TYPES.includes(docType) ? docType : "",
    faculty_id: isPositiveInt(facultyId) ? facultyId : "",
    min_days_late: isPositiveInt(minDays) ? minDays : "",
    page: Math.max(1, Number.parseInt(searchParams.get("page"), 10) || 1),
  };
}

export function toReportSearchParams(state) {
  const params = new URLSearchParams();
  if (state.report !== "s2") params.set("report", state.report);
  if (state.year) params.set("year", state.year);
  if (state.doc_type) params.set("doc_type", state.doc_type);
  if (state.faculty_id) params.set("faculty_id", state.faculty_id);
  if (state.min_days_late) params.set("min_days_late", state.min_days_late);
  if (state.page > 1) params.set("page", String(state.page));
  return params;
}

export function buildS2Path(state) {
  const params = new URLSearchParams();
  if (state.year) params.set("year", state.year);
  if (state.doc_type) params.set("doc_type", state.doc_type);
  if (state.faculty_id) params.set("faculty_id", state.faculty_id);
  const query = params.toString();
  return query ? `/api/v1/reports/loans-summary?${query}` : "/api/v1/reports/loans-summary";
}

export function buildS3Path(state) {
  const params = new URLSearchParams();
  if (state.faculty_id) params.set("faculty_id", state.faculty_id);
  if (state.min_days_late) params.set("min_days_late", state.min_days_late);
  params.set("page", String(state.page));
  params.set("page_size", String(REPORT_PAGE_SIZE));
  return `/api/v1/reports/overdue-debt?${params}`;
}

export function buildS4Path({ category_id = "", doc_type = "", date_from = "", date_to = "", top_n = "5" } = {}) {
  const params = new URLSearchParams();
  if (isPositiveInt(category_id)) params.set("category_id", String(category_id));
  if (DOC_TYPES.includes(doc_type)) params.set("doc_type", doc_type);
  if (isIsoDate(date_from)) params.set("date_from", date_from);
  if (isIsoDate(date_to)) params.set("date_to", date_to);
  if (isPositiveInt(String(top_n))) params.set("top_n", String(top_n));
  const q = params.toString();
  return q ? `/api/v1/reports/top-titles?${q}` : "/api/v1/reports/top-titles";
}

export function buildS5Path({ shelf_code = "", circulation_type = "" } = {}) {
  const params = new URLSearchParams();
  const shelf = String(shelf_code || "").trim();
  if (shelf) params.set("shelf_code", shelf);
  if (circulation_type === "lend" || circulation_type === "reference") {
    params.set("circulation_type", circulation_type);
  }
  const q = params.toString();
  return q ? `/api/v1/reports/inventory-status?${q}` : "/api/v1/reports/inventory-status";
}

export function buildS6Path({ years = "2", doc_type = "", category_id = "", page = 1 } = {}) {
  const params = new URLSearchParams();
  params.set("years", isPositiveInt(String(years)) ? String(years) : "2");
  if (DOC_TYPES.includes(doc_type)) params.set("doc_type", doc_type);
  if (isPositiveInt(category_id)) params.set("category_id", String(category_id));
  params.set("page", String(Math.max(1, Number(page) || 1)));
  params.set("page_size", String(REPORT_PAGE_SIZE));
  return `/api/v1/reports/dormant-titles?${params}`;
}

export function buildS7Path({ doc_type = "", category_id = "", min_ratio = "", limit = "20" } = {}) {
  const params = new URLSearchParams();
  if (DOC_TYPES.includes(doc_type)) params.set("doc_type", doc_type);
  if (isPositiveInt(category_id)) params.set("category_id", String(category_id));
  if (isPositiveNumber(min_ratio)) params.set("min_ratio", String(min_ratio));
  if (isPositiveInt(String(limit))) params.set("limit", String(limit));
  const q = params.toString();
  return q ? `/api/v1/reports/high-demand?${q}` : "/api/v1/reports/high-demand";
}

export function buildB1Path({ period = "month", limit = "20" } = {}) {
  const params = new URLSearchParams();
  params.set("period", period === "week" ? "week" : "month");
  if (isPositiveInt(String(limit))) params.set("limit", String(limit));
  return `/api/v1/reports/top-keywords?${params}`;
}

export function buildB2Path({ date_from = "", date_to = "", min_count = "", limit = "20" } = {}) {
  const params = new URLSearchParams();
  if (isIsoDate(date_from)) params.set("date_from", date_from);
  if (isIsoDate(date_to)) params.set("date_to", date_to);
  if (isPositiveInt(String(min_count))) params.set("min_count", String(min_count));
  if (isPositiveInt(String(limit))) params.set("limit", String(limit));
  const q = params.toString();
  return q ? `/api/v1/reports/zero-result-keywords?${q}` : "/api/v1/reports/zero-result-keywords";
}

export function buildB3Path({ faculty_id = "", reader_type_id = "", date_from = "", date_to = "" } = {}) {
  const params = new URLSearchParams();
  if (isPositiveInt(faculty_id)) params.set("faculty_id", String(faculty_id));
  if (isPositiveInt(reader_type_id)) params.set("reader_type_id", String(reader_type_id));
  if (isIsoDate(date_from)) params.set("date_from", date_from);
  if (isIsoDate(date_to)) params.set("date_to", date_to);
  const q = params.toString();
  return q ? `/api/v1/reports/category-interest?${q}` : "/api/v1/reports/category-interest";
}

export function buildB4Path({ metric = "all", date_from = "", date_to = "" } = {}) {
  const params = new URLSearchParams();
  const safeMetric = ["all", "loans", "searches"].includes(metric) ? metric : "all";
  params.set("metric", safeMetric);
  if (isIsoDate(date_from)) params.set("date_from", date_from);
  if (isIsoDate(date_to)) params.set("date_to", date_to);
  return `/api/v1/reports/peak-hours?${params}`;
}

export function buildB5Path({ q = "" } = {}) {
  const clean = String(q || "").trim();
  if (!clean) return "";
  return `/api/v1/reports/reader-behavior?q=${encodeURIComponent(clean)}`;
}

export function buildB6Path({ faculty_id = "", reader_type_id = "" } = {}) {
  const params = new URLSearchParams();
  if (isPositiveInt(faculty_id)) params.set("faculty_id", String(faculty_id));
  if (isPositiveInt(reader_type_id)) params.set("reader_type_id", String(reader_type_id));
  const q = params.toString();
  return q ? `/api/v1/reports/reader-segments?${q}` : "/api/v1/reports/reader-segments";
}

export function buildQ1Path({ doc_type = "", source_sheet = "", weeks = "8" } = {}) {
  const params = new URLSearchParams();
  if (DOC_TYPES.includes(doc_type)) params.set("doc_type", doc_type);
  const sheet = String(source_sheet || "").trim();
  if (sheet) params.set("source_sheet", sheet);
  if (isPositiveInt(String(weeks))) params.set("weeks", String(weeks));
  const q = params.toString();
  return q ? `/api/v1/reports/data-quality?${q}` : "/api/v1/reports/data-quality";
}

export function computeMaxLoanCount(items) {
  return Math.max(1, ...(items || []).map((row) => Number(row.loan_count) || 0));
}

export function computeMaxMetric(items, pick) {
  return Math.max(1, ...(items || []).map((row) => Number(pick(row)) || 0));
}

export function computeDeltaPct(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev <= 0) {
    return cur > 0 ? { pct: null, kind: "new" } : { pct: 0, kind: "flat" };
  }
  const pct = Math.round(((cur - prev) / prev) * 1000) / 10;
  if (pct > 0) return { pct, kind: "up" };
  if (pct < 0) return { pct, kind: "down" };
  return { pct: 0, kind: "flat" };
}

export function computeInventoryMix(row) {
  const counts = INVENTORY_STATUSES.map((status) => ({
    status,
    count: Math.max(0, Number(row?.[status]) || 0),
  }));
  const total = counts.reduce((sum, item) => sum + item.count, 0) || Math.max(0, Number(row?.total) || 0);
  return {
    total,
    segments: counts.map((item) => ({
      ...item,
      pct: total > 0 ? Math.round((item.count / total) * 1000) / 10 : 0,
    })),
  };
}

// Aggregates B4 peak-hours records into a dow x hour matrix with intensity levels 0..4.
export function buildPeakHoursMatrix(items, metric = "all") {
  const map = new Map();
  const hourSet = new Set();
  for (let h = 7; h <= 20; h += 1) hourSet.add(h);

  let maxVal = 0;
  let peak = null;

  for (const row of items || []) {
    const dow = Number(row.dow);
    const hour = Number(row.hour);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6 || !Number.isInteger(hour) || hour < 0 || hour > 23) {
      continue;
    }
    hourSet.add(hour);
    const loans = Number(row.loan_count) || 0;
    const searches = Number(row.search_count) || 0;
    const value = metric === "loans" ? loans : metric === "searches" ? searches : Number(row.total_count) || loans + searches;
    const key = `${dow}:${hour}`;
    const prev = map.get(key) || { dow, hour, loan_count: 0, search_count: 0, value: 0 };
    const next = {
      dow,
      hour,
      loan_count: prev.loan_count + loans,
      search_count: prev.search_count + searches,
      value: prev.value + value,
    };
    map.set(key, next);
    if (next.value > maxVal) {
      maxVal = next.value;
      peak = next;
    }
  }

  const hours = [...hourSet].sort((a, b) => a - b);
  const rows = hours.map((hour) => ({
    hour,
    cells: B4_DOW_ORDER.map((dow) => {
      const cell = map.get(`${dow}:${hour}`) || { dow, hour, loan_count: 0, search_count: 0, value: 0 };
      let level = 0;
      if (cell.value > 0 && maxVal > 0) {
        const ratio = cell.value / maxVal;
        level = ratio >= 0.75 ? 4 : ratio >= 0.5 ? 3 : ratio >= 0.25 ? 2 : 1;
      }
      return { ...cell, level };
    }),
  }));

  return { hours, rows, maxVal, peak };
}

function escapeCsvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

// Builds RFC-4180 CSV with UTF-8 BOM so Vietnamese diacritics open cleanly in Excel.
export function buildCsvString(headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...(rows || []).map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function downloadCsv(filename, headers, rows) {
  if (typeof window === "undefined" || typeof Blob === "undefined") return;
  const csv = buildCsvString(headers, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Spec M10: Librarian creates a purchase request directly from B2 (zero-result) or S7 (high-demand).
export function buildPurchaseRequestPayload({ source_type, requested_title, requested_author = "", reason = "", linked_title_id = null }) {
  if (source_type !== "report_b2" && source_type !== "report_s7") {
    throw new Error("Nguồn đề xuất mua sách không hợp lệ.");
  }
  const title = String(requested_title || "").trim();
  if (!title) {
    throw new Error("Thiếu tên tài liệu cần đề xuất mua.");
  }
  const payload = {
    source_type,
    requested_title: title,
    requested_author: String(requested_author || "").trim() || null,
    reason: String(reason || "").trim() || null,
  };
  if (linked_title_id) payload.linked_title_id = Number(linked_title_id);
  return payload;
}

export function createPurchaseRequestFromReport(input, token) {
  const body = buildPurchaseRequestPayload(input);
  return apiRequest("/api/v1/purchase-requests", { method: "POST", token, body });
}
