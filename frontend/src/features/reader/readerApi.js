import { apiRequest } from "../../core/apiClient.js";
import { getReaderCardState } from "../auth/authApi.js";

export const READER_TABS = ["loans", "history", "holds", "fines", "bookmarks", "requests", "notifications"];
export const HISTORY_STATUSES = ["all", "returned", "lost"];
export const HISTORY_PAGE_SIZE = 10;

export function readReaderTab(searchParams) {
  const tab = searchParams.get("tab");
  return READER_TABS.includes(tab) ? tab : "loans";
}

// Guard against rendering a previous tab's cached items for one frame during fast tab switches.
export function resolveActiveTabState(state, activeTab) {
  if (!state || state.status === "loading") {
    return { status: "loading", data: null, message: "" };
  }
  if (state.tab !== activeTab) {
    return { status: "loading", data: null, message: "" };
  }
  if (state.status === "error") {
    return { status: "error", data: null, message: state.message || "" };
  }
  if (state.status === "ready") {
    return { status: "ready", data: state.data || {}, message: "" };
  }
  return { status: "loading", data: null, message: "" };
}

export function readHistoryState(searchParams) {
  const rawStatus = searchParams.get("history_status");
  const status = HISTORY_STATUSES.includes(rawStatus) ? rawStatus : "all";
  const parsedPage = Number.parseInt(searchParams.get("page") || "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  return { status, page };
}

export function buildLoanHistoryPath({ status = "all", page = 1, pageSize = HISTORY_PAGE_SIZE } = {}) {
  const params = new URLSearchParams();
  const safePage = Number.isFinite(Number(page)) && Number(page) >= 1 ? Math.floor(Number(page)) : 1;
  const safeSize = Number.isFinite(Number(pageSize)) && Number(pageSize) >= 1 ? Math.floor(Number(pageSize)) : HISTORY_PAGE_SIZE;
  params.set("page", String(safePage));
  params.set("page_size", String(safeSize));
  if (status === "returned" || status === "lost") {
    params.set("status", status);
  }
  return `/api/v1/reader/loan-history?${params.toString()}`;
}

export function validateSuggestionForm({ title, author, reason }) {
  const errors = {};
  if (!String(title || "").trim()) errors.title = "reader.err.titleRequired";
  if (!String(author || "").trim()) errors.author = "reader.err.authorRequired";
  if (!String(reason || "").trim()) errors.reason = "reader.err.reasonRequired";
  return errors;
}

// Per spec 5.2: "Overdue" is computed from status === 'borrowed' && due_at < now(), not stored.
export function isLoanOverdue(row, now = new Date()) {
  if (!row || row.status !== "borrowed") return false;
  if (row.is_overdue === true) return true;
  if (!row.due_at) return false;
  const due = new Date(row.due_at);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() < now.getTime();
}

// Per spec M5e: reader can renew only when card is active & valid, loan is home (not in_library),
// not overdue, below max_renewals, and no waiting hold queue exists.
export function evaluateRenewEligibility(row, user, now = new Date()) {
  if (!row || row.status !== "borrowed") {
    return { allowed: false, reasonKey: null };
  }
  const cardState = getReaderCardState(user, now);
  if (cardState === "pending") {
    return { allowed: false, reasonKey: "reader.loans.renewBlockedPending" };
  }
  if (cardState && cardState !== "active") {
    return { allowed: false, reasonKey: "reader.loans.renewBlockedCard" };
  }
  if (row.loan_type === "in_library") {
    return { allowed: false, reasonKey: "reader.loans.renewBlockedInLibrary" };
  }
  if (isLoanOverdue(row, now)) {
    return { allowed: false, reasonKey: "reader.loans.renewBlockedOverdue" };
  }
  const maxRenewals = Number(row.max_renewals);
  const renewalCount = Number(row.renewal_count || 0);
  if (Number.isFinite(maxRenewals) && maxRenewals > 0 && renewalCount >= maxRenewals) {
    return { allowed: false, reasonKey: "reader.loans.renewBlockedMax" };
  }
  if (row.has_waiting_holds === true || row.can_renew === false) {
    return { allowed: false, reasonKey: "reader.loans.renewBlockedHold" };
  }
  return { allowed: true, reasonKey: null };
}

export function classifyReaderError(error, action = "load") {
  const status = Number(error?.status);
  if (action === "renew" && (status === 409 || status === 422)) {
    return "reader.loans.renewConflict";
  }
  if (action === "load") return "reader.err.load";
  return "reader.err.action";
}

export function getHoldStatusMeta(status) {
  const map = {
    waiting: { tone: "out", labelKey: "reader.holds.statusWaiting" },
    ready: { tone: "available", labelKey: "reader.holds.statusReady" },
    fulfilled: { tone: "reference", labelKey: "reader.holds.statusFulfilled" },
    cancelled: { tone: "none", labelKey: "reader.holds.statusCancelled" },
    expired: { tone: "unavailable", labelKey: "reader.holds.statusExpired" },
  };
  return map[status] || { tone: "none", labelKey: "reader.holds.statusWaiting" };
}

export function getFineTypeKey(type) {
  const map = {
    late: "reader.fines.typeLate",
    damaged: "reader.fines.typeDamaged",
    lost: "reader.fines.typeLost",
    card_fee: "reader.fines.typeCardFee",
  };
  return map[type] || "reader.fines.typeLate";
}

export function getFineStatusMeta(status) {
  const map = {
    unpaid: { tone: "unavailable", labelKey: "reader.fines.statusUnpaid" },
    partial: { tone: "out", labelKey: "reader.fines.statusPartial" },
    paid: { tone: "available", labelKey: "reader.fines.statusPaid" },
    waived: { tone: "reference", labelKey: "reader.fines.statusWaived" },
    refunded: { tone: "none", labelKey: "reader.fines.statusRefunded" },
  };
  return map[status] || { tone: "none", labelKey: "reader.fines.statusUnpaid" };
}

export function getRequestStatusMeta(status) {
  const map = {
    new: { tone: "none", labelKey: "reader.requests.statusNew" },
    approved: { tone: "reference", labelKey: "reader.requests.statusApproved" },
    rejected: { tone: "unavailable", labelKey: "reader.requests.statusRejected" },
    ordered: { tone: "out", labelKey: "reader.requests.statusOrdered" },
    received: { tone: "available", labelKey: "reader.requests.statusReceived" },
  };
  return map[status] || { tone: "none", labelKey: "reader.requests.statusNew" };
}

export function getNotificationTypeKey(type) {
  const map = {
    due_soon: "reader.notifications.typeDueSoon",
    overdue: "reader.notifications.typeOverdue",
    hold_ready: "reader.notifications.typeHoldReady",
    hold_expired: "reader.notifications.typeHoldExpired",
    fine_created: "reader.notifications.typeFineCreated",
    card_expiring: "reader.notifications.typeCardExpiring",
    request_updated: "reader.notifications.typeRequestUpdated",
  };
  return map[type] || null;
}

export function getReturnConditionKey(condition) {
  const map = {
    normal: "reader.history.condNormal",
    light_damage: "reader.history.condLight",
    heavy_damage: "reader.history.condHeavy",
  };
  return map[condition] || null;
}

// Compact DD/MM formatter for mobile loan/history cards (e.g. "01/10").
export function formatDayMonth(isoDate) {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
}

export function fetchReaderTabData(tab, token, options = {}) {
  const { historyParams, ...reqOptions } = options;
  if (tab === "history") {
    return apiRequest(buildLoanHistoryPath(historyParams), { token, ...reqOptions });
  }
  const paths = {
    loans: "/api/v1/reader/loans",
    holds: "/api/v1/reader/reservations",
    fines: "/api/v1/reader/fines",
    bookmarks: "/api/v1/reader/bookmarks",
    requests: "/api/v1/reader/purchase-requests",
    notifications: "/api/v1/reader/notifications",
  };
  return apiRequest(paths[tab] || paths.loans, { token, ...reqOptions });
}

export function renewOwnLoan(loanItemId, token) {
  return apiRequest(`/api/v1/reader/loan-items/${encodeURIComponent(loanItemId)}/renew`, { method: "POST", token });
}

export function createReservation(titleId, token) {
  return apiRequest("/api/v1/reader/reservations", {
    method: "POST",
    token,
    body: { title_id: Number(titleId) || titleId },
  });
}

export function cancelOwnReservation(reservationId, token) {
  return apiRequest(`/api/v1/reader/reservations/${encodeURIComponent(reservationId)}`, { method: "DELETE", token });
}

export function createBookmark(titleId, token) {
  return apiRequest("/api/v1/reader/bookmarks", {
    method: "POST",
    token,
    body: { title_id: Number(titleId) || titleId },
  });
}

export function removeBookmark(titleId, token) {
  return apiRequest(`/api/v1/reader/bookmarks/${encodeURIComponent(titleId)}`, { method: "DELETE", token });
}

export function createPurchaseRequest({ title, author, reason }, token) {
  return apiRequest("/api/v1/reader/purchase-requests", {
    method: "POST",
    token,
    body: { title: title.trim(), author: author.trim(), reason: reason.trim() },
  });
}

export function markNotificationRead(notificationId, token) {
  return apiRequest(`/api/v1/reader/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: "POST",
    token,
  });
}

export function markAllNotificationsRead(token) {
  return apiRequest("/api/v1/reader/notifications/read-all", {
    method: "POST",
    token,
  });
}
