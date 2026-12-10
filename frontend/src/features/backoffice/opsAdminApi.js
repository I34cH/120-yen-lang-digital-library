import { apiRequest } from "../../core/apiClient.js";

export const RESERVATION_STATUS_OPTIONS = [
  { value: "ready", label: "Sẵn sàng chờ lấy (ready)" },
  { value: "waiting", label: "Đang xếp hàng (waiting)" },
  { value: "expired", label: "Hết hạn lấy (expired)" },
  { value: "", label: "Tất cả trạng thái" },
];

export const FINE_STATUS_OPTIONS = [
  { value: "unpaid", label: "Chưa thu (unpaid)" },
  { value: "partial", label: "Thu một phần (partial)" },
  { value: "paid", label: "Đã thu đủ (paid)" },
  { value: "waived", label: "Đã miễn (waived)" },
  { value: "refunded", label: "Đã hoàn tiền (refunded)" },
  { value: "", label: "Tất cả trạng thái" },
];

export function validateFinePayment({ amount, remaining }) {
  const num = Number(amount);
  const rem = Number(remaining);
  if (!Number.isFinite(num) || num <= 0) return "Số tiền thu phải lớn hơn 0.";
  if (Number.isFinite(rem) && num > rem) return "Số tiền thu không được vượt quá số còn nợ (spec M7).";
  return "";
}

export function validateWaiveReason(reason) {
  if (!String(reason || "").trim()) return "Miễn phạt bắt buộc phải ghi rõ lý do (spec M7).";
  return "";
}

export function fetchReservationsQueue({ status = "ready", q = "" } = {}, token, options) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q.trim()) params.set("q", q.trim());
  const qs = params.toString();
  return apiRequest(qs ? `/api/v1/reservations?${qs}` : "/api/v1/reservations", { token, ...options });
}

export function actOnReservation(reservationId, action, token) {
  return apiRequest(`/api/v1/reservations/${encodeURIComponent(reservationId)}/${action}`, {
    method: "POST",
    token,
  });
}

export function fetchFinesList({ status = "unpaid", q = "" } = {}, token, options) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q.trim()) params.set("q", q.trim());
  const qs = params.toString();
  return apiRequest(qs ? `/api/v1/fines?${qs}` : "/api/v1/fines", { token, ...options });
}

export function collectFinePayment(fineId, { amount, method, receipt_no }, token) {
  return apiRequest(`/api/v1/fines/${encodeURIComponent(fineId)}/payments`, {
    method: "POST",
    token,
    body: { amount: Number(amount), method: method || "cash", receipt_no: receipt_no?.trim() || undefined },
  });
}

export function waiveFine(fineId, reason, token) {
  return apiRequest(`/api/v1/fines/${encodeURIComponent(fineId)}/waive`, {
    method: "POST",
    token,
    body: { reason: reason.trim() },
  });
}

export function refundFine(fineId, token) {
  return apiRequest(`/api/v1/fines/${encodeURIComponent(fineId)}/refund`, {
    method: "POST",
    token,
  });
}
