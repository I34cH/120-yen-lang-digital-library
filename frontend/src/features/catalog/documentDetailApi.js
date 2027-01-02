// Pure helpers for Document Detail (/tai-lieu/:id), kept free of React/DOM so node --test covers them directly.
import { getReaderCardState, isReaderUser } from "../auth/authApi.js";

export const DETAIL_TABS = ["copies", "details", "files"];
export const THESIS_DOC_TYPES = ["dissertation", "thesis", "graduation_thesis", "research_report"];
export const COPY_STATUSES = ["available", "on_loan", "on_hold", "in_repair", "lost"];

export function buildDocumentDetailPath(id) {
  const clean = String(id ?? "").trim();
  if (!clean) return "";
  return `/api/v1/documents/${encodeURIComponent(clean)}`;
}

export function buildDocumentTranslationPath(id, targetLang = "en") {
  const clean = String(id ?? "").trim();
  const safeLang = targetLang === "vi" ? "vi" : "en";
  if (!clean) return "";
  return `/api/v1/documents/${encodeURIComponent(clean)}/translation?target_lang=${safeLang}`;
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

// Accepts only relative API paths starting with "/" (blocks external URLs, protocol-relative "//", backslash, or javascript:).
export function isSafeRelativeDownloadPath(path) {
  const clean = String(path || "").trim();
  if (!clean.startsWith("/") || clean.startsWith("//")) return false;
  if (clean.includes("\\") || /[\u0000-\u001F\u007F]/.test(clean)) return false;
  return true;
}

// Resolves Backend download path per docs/api-contract.md (prefers safe explicit download_url,
// then canonical /api/v1/documents/{title_id}/files/{file_id}/download, else legacy /api/v1/files/{id}/download).
export function resolveFileDownloadPath(file, titleId = null) {
  if (!file) return "";
  const explicit = String(file.download_url || "").trim();
  if (explicit) {
    return isSafeRelativeDownloadPath(explicit) ? explicit : "";
  }
  const id = String(file.id ?? "").trim();
  if (!id) return "";
  const resolvedTitleId = String(titleId ?? file.title_id ?? "").trim();
  if (resolvedTitleId) {
    return `/api/v1/documents/${encodeURIComponent(resolvedTitleId)}/files/${encodeURIComponent(id)}/download`;
  }
  return `/api/v1/files/${encodeURIComponent(id)}/download`;
}

// Spec M3c & section 6: Guests download public files; authenticated readers/staff download public and member files.
export function canDownloadFile(file, isAuthenticated = false) {
  if (!resolveFileDownloadPath(file)) return false;
  return file.access_level === "public" || Boolean(isAuthenticated);
}

// Spec M6 & M9: Reservations are allowed ONLY when no lendable copy is available (kind === "out"),
// and the signed-in reader has an active, non-expired card.
export function evaluateReservationAction({
  availabilityKind,
  isAuthenticated = false,
  user = null,
  alreadyReserved = false,
  now = new Date(),
}) {
  if (availabilityKind === "available") {
    return { mode: "available_on_shelf", hintKey: "detail.reader.reserveAvailableHint" };
  }
  if (availabilityKind !== "out") {
    return { mode: "not_applicable", hintKey: null };
  }
  if (!isAuthenticated) {
    return { mode: "guest_signin", hintKey: null };
  }
  if (!isReaderUser(user)) {
    return { mode: "staff_readonly", hintKey: "detail.reader.reserveStaffHint" };
  }
  if (alreadyReserved) {
    return { mode: "already_reserved", hintKey: null };
  }
  const cardState = getReaderCardState(user, now);
  if (cardState === "pending") {
    return { mode: "blocked_pending", hintKey: "detail.reader.reservePendingHint" };
  }
  if (cardState !== "active") {
    return { mode: "blocked_card", hintKey: "detail.reader.reserveCardBlockedHint" };
  }
  return { mode: "can_reserve", hintKey: null };
}

// Spec M9 & section 6: Readers (including pending cards) can maintain personal reading lists;
// guests are redirected to sign in and return; staff accounts are read-only for personal bookmarks.
export function evaluateBookmarkAction({ isAuthenticated = false, user = null }) {
  if (!isAuthenticated) return { mode: "guest_signin" };
  if (!isReaderUser(user)) return { mode: "staff_readonly" };
  return { mode: "can_toggle" };
}

// Maps Backend M6 reservation errors (403/409/422/network) to clear reader-facing i18n keys.
export function classifyReservationError(error, cardState = "active") {
  const status = Number(error?.status);
  const raw = String(error?.message || "").toLowerCase();

  if (status === 403) {
    if (cardState === "pending" || raw.includes("pending") || raw.includes("chờ duyệt")) {
      return "detail.reader.reservePendingHint";
    }
    return "detail.reader.reserveCardBlockedHint";
  }

  if (status === 409) {
    if (raw.includes("available") || raw.includes("trên kệ") || raw.includes("còn bản")) {
      return "detail.reader.reserveAvailableHint";
    }
    if (raw.includes("max_reservations") || raw.includes("limit") || raw.includes("tối đa")) {
      return "detail.reader.reserveLimit";
    }
    return "detail.reader.reserveAlready";
  }

  if (status === 422) {
    if (raw.includes("max_reservations") || raw.includes("limit") || raw.includes("tối đa")) {
      return "detail.reader.reserveLimit";
    }
    return "detail.reader.reserveError";
  }

  return "detail.reader.reserveError";
}
