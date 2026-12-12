import { apiRequest } from "../../core/apiClient.js";

export const READER_TABS = ["loans", "holds", "fines", "bookmarks", "requests", "notifications"];

export function readReaderTab(searchParams) {
  const tab = searchParams.get("tab");
  return READER_TABS.includes(tab) ? tab : "loans";
}

export function validateSuggestionForm({ title, author, reason }) {
  const errors = {};
  if (!String(title || "").trim()) errors.title = "reader.err.titleRequired";
  if (!String(author || "").trim()) errors.author = "reader.err.authorRequired";
  if (!String(reason || "").trim()) errors.reason = "reader.err.reasonRequired";
  return errors;
}

export function fetchReaderTabData(tab, token, options) {
  const paths = {
    loans: "/api/v1/reader/loans",
    holds: "/api/v1/reader/reservations",
    fines: "/api/v1/reader/fines",
    bookmarks: "/api/v1/reader/bookmarks",
    requests: "/api/v1/reader/purchase-requests",
    notifications: "/api/v1/reader/notifications",
  };
  return apiRequest(paths[tab] || paths.loans, { token, ...options });
}

export function renewOwnLoan(loanItemId, token) {
  return apiRequest(`/api/v1/reader/loan-items/${encodeURIComponent(loanItemId)}/renew`, { method: "POST", token });
}

export function cancelOwnReservation(reservationId, token) {
  return apiRequest(`/api/v1/reader/reservations/${encodeURIComponent(reservationId)}`, { method: "DELETE", token });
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
