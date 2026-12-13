// Spec Section 5 & M10 pure lifecycle rules for librarian operations.
// Enforces valid UI actions; Backend always performs authoritative validation.

// 5.1 Book copies (book_copies.status):
// Librarians CANNOT manually transition into or out of on_loan / on_hold (owned by M5/M6).
// withdrawn is terminal.
export const COPY_MANUAL_TRANSITIONS = {
  available: ["in_repair", "lost", "withdrawn"],
  in_repair: ["available", "withdrawn"],
  lost: ["available", "withdrawn"],
  on_loan: [],
  on_hold: [],
  withdrawn: [],
};

export function getAllowedCopyTransitions(status) {
  return COPY_MANUAL_TRANSITIONS[status] || [];
}

export function isSystemManagedCopyStatus(status) {
  return status === "on_loan" || status === "on_hold";
}

// 5.3 Reservations (reservations.status):
// waiting -> cancelled; ready -> fulfilled | expired | cancelled;
// fulfilled / expired / cancelled are terminal.
export function getAllowedReservationActions(status) {
  if (status === "ready") return ["fulfill", "expire", "cancel"];
  if (status === "waiting") return ["cancel"];
  return [];
}

// 5.4 Fines (fines.status):
// unpaid / partial -> collect (+ waive for Admin);
// paid (only when type === "lost") -> refund;
// waived / refunded are terminal.
export function getAllowedFineActions(fine, { isAdmin = false } = {}) {
  if (!fine) return [];
  const actions = [];
  if (fine.status === "unpaid" || fine.status === "partial") {
    actions.push("collect");
    if (isAdmin) actions.push("waive");
  }
  if (fine.status === "paid" && fine.type === "lost") {
    actions.push("refund");
  }
  return actions;
}

// 5.5 Readers (readers.status):
// pending -> approve; active -> renew-card | lock | reissue-card | close;
// locked -> unlock; closed is terminal.
// Expired is computed dynamically from card_expiry < today, never stored.
export function getAllowedReaderActions(status) {
  if (status === "pending") return ["approve"];
  if (status === "active") return ["renew-card", "lock", "reissue-card", "close"];
  if (status === "locked") return ["unlock"];
  return [];
}

export function isCardExpired(cardExpiry, now = new Date()) {
  if (!cardExpiry) return false;
  const match = String(cardExpiry).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return false;
  const expiryEnd = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
  return expiryEnd.getTime() < now.getTime();
}

// M10 Purchase requests (purchase_requests.status):
// new -> approved | rejected; approved -> ordered; ordered -> received;
// rejected / received are terminal.
export function getAllowedPurchaseTransitions(status) {
  if (status === "new") return ["approved", "rejected"];
  if (status === "approved") return ["ordered", "rejected"];
  if (status === "ordered") return ["received"];
  return [];
}

export function isMergeablePurchaseStatus(status) {
  return status === "new" || status === "approved";
}

// Default circulation type by doc_type (spec M3b: dissertations, theses, proceedings -> reference).
export function defaultCirculationTypeForDocType(docType) {
  if (docType === "dissertation" || docType === "thesis" || docType === "proceedings") {
    return "reference";
  }
  return "lend";
}

// Academic doc types that accept thesis/report metadata columns (ERD CHECK constraint on titles).
export function isAcademicThesisDocType(docType) {
  return (
    docType === "dissertation" ||
    docType === "thesis" ||
    docType === "graduation_thesis" ||
    docType === "research_report"
  );
}

// Sanitizes raw network/fetch errors into friendly user-facing copy in the active language.
export function toFriendlyErrorMessage(error, fallback) {
  const raw = String(error?.message || "").trim();
  if (!raw) return fallback;
  if (
    /cors|failed to fetch|networkerror|load failed|phản hồi không phải json|không thể kết nối tới hệ thống thư viện/i.test(
      raw
    )
  ) {
    return fallback;
  }
  return raw;
}
