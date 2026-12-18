import { DOC_TYPES } from "./docTypes.js";

export const PAGE_SIZE = 10;
export const SORT_OPTIONS = ["relevance", "year", "loans"];

const isYear = (value) => /^\d{4}$/.test(value || "");

// The page URL is the single source of the search state, so a shared link shows the same results.
// Anything the URL carries that we do not recognise is dropped here.
export function readFilters(searchParams) {
  const docType = searchParams.get("doc_type");
  const sort = searchParams.get("sort");
  const yearFrom = searchParams.get("year_from");
  const yearTo = searchParams.get("year_to");

  return {
    q: (searchParams.get("q") || "").trim(),
    doc_type: DOC_TYPES.includes(docType) ? docType : "",
    year_from: isYear(yearFrom) ? yearFrom : "",
    year_to: isYear(yearTo) ? yearTo : "",
    available_only: searchParams.get("available_only") === "true",
    sort: SORT_OPTIONS.includes(sort) ? sort : "relevance",
    page: Math.max(1, Number.parseInt(searchParams.get("page"), 10) || 1),
  };
}

// Leaves out empty values and defaults so URLs stay short.
export function toSearchParams(filters) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.doc_type) params.set("doc_type", filters.doc_type);
  if (filters.year_from) params.set("year_from", filters.year_from);
  if (filters.year_to) params.set("year_to", filters.year_to);
  if (filters.available_only) params.set("available_only", "true");
  if (filters.sort !== "relevance") params.set("sort", filters.sort);
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}

export function buildSearchPath(filters) {
  const params = toSearchParams(filters);
  params.set("page_size", String(PAGE_SIZE));
  return `/api/v1/documents?${params}`;
}

