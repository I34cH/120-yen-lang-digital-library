// Pure helpers for Document Detail (/tai-lieu/:id), kept free of React/DOM so node --test covers them directly.

export const DETAIL_TABS = ["copies", "details", "files"];
export const THESIS_DOC_TYPES = ["dissertation", "thesis", "graduation_thesis", "research_report"];
export const COPY_STATUSES = ["available", "on_loan", "on_hold", "in_repair", "lost"];

export function buildDocumentDetailPath(id) {
  const clean = String(id ?? "").trim();
  if (!clean) return "";
  return `/api/v1/documents/${encodeURIComponent(clean)}`;
}

// URL query ?tab=copies|details|files is the single source of truth for the active detail tab.
export function readDetailTab(searchParams) {
  const tab = searchParams.get("tab");
  return DETAIL_TABS.includes(tab) ? tab : "copies";
}

export function formatShortDate(isoDate) {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

export function formatFileSize(bytes, lang = "vi") {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return "";
  const sep = lang === "vi" ? "," : ".";
  if (size < 1024) return `${Math.round(size)} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1).replace(".", sep)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1).replace(".", sep)} MB`;
}

// Excludes withdrawn copies per spec 5.6 and groups remaining physical copies by shelf code.
export function groupCopiesByShelf(copies) {
  const groups = new Map();
  for (const copy of copies || []) {
    if (!copy || copy.status === "withdrawn") continue;
    const shelfKey = (copy.shelf || "").trim();
    if (!groups.has(shelfKey)) groups.set(shelfKey, []);
    groups.get(shelfKey).push(copy);
  }
  return [...groups.entries()].map(([shelf, items]) => ({ shelf, items }));
}

// Cover images are already displayed in the left column; digital download lists show full_text, toc, abstract.
export function filterDownloadableFiles(files) {
  return (files || []).filter((file) => file && file.kind !== "cover");
}

// Resolves Backend download path per docs/api-contract.md (prefers explicit download_url, else /api/v1/files/{id}/download).
export function resolveFileDownloadPath(file) {
  if (!file) return "";
  const explicit = String(file.download_url || "").trim();
  if (explicit) return explicit;
  const id = String(file.id ?? "").trim();
  if (!id) return "";
  return `/api/v1/files/${encodeURIComponent(id)}/download`;
}

// Spec M3c & section 6: Guests download public files; authenticated readers/staff download public and member files.
export function canDownloadFile(file, isAuthenticated = false) {
  if (!resolveFileDownloadPath(file)) return false;
  return file.access_level === "public" || Boolean(isAuthenticated);
}
