import { DOC_TYPES } from "../catalog/docTypes.js";

export const REPORT_TABS = ["s2", "s3"];
export const REPORT_PAGE_SIZE = 10;

const isYear = (value) => /^\d{4}$/.test(value || "");
const isPositiveInt = (value) => /^\d+$/.test(value || "") && Number(value) > 0;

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

export function computeMaxLoanCount(items) {
  return Math.max(1, ...(items || []).map((row) => Number(row.loan_count) || 0));
}
