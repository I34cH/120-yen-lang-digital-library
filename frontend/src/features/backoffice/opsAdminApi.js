import { apiRequest } from "../../core/apiClient.js";

export const RESERVATION_STATUS_OPTIONS = [
  { value: "ready", label: "Sẵn sàng chờ lấy" },
  { value: "waiting", label: "Đang xếp hàng" },
  { value: "expired", label: "Đã quá hạn lấy" },
  { value: "", label: "Tất cả trạng thái" },
];

export const RESERVATION_STATUS_LABELS = {
  ready: "Sẵn sàng chờ lấy",
  waiting: "Đang xếp hàng",
  expired: "Đã quá hạn lấy",
  fulfilled: "Đã giao sách",
  cancelled: "Đã huỷ",
};

export const FINE_STATUS_OPTIONS = [
  { value: "unpaid", label: "Chưa thu" },
  { value: "partial", label: "Thu một phần" },
  { value: "paid", label: "Đã thu đủ" },
  { value: "waived", label: "Đã miễn phạt" },
  { value: "refunded", label: "Đã hoàn tiền" },
  { value: "", label: "Tất cả trạng thái" },
];

export const FINE_STATUS_LABELS = {
  unpaid: "Chưa thu",
  partial: "Thu một phần",
  paid: "Đã thu đủ",
  waived: "Đã miễn phạt",
  refunded: "Đã hoàn tiền",
};

export const FINE_TYPE_LABELS = {
  late: "Trả muộn",
  damaged: "Hư hỏng sách",
  lost: "Mất sách",
  card_fee: "Phí làm lại thẻ",
};

export function validateFinePayment({ amount, remaining }) {
  const num = Number(amount);
  const rem = Number(remaining);
  if (!Number.isFinite(num) || num <= 0) return "Số tiền thu phải lớn hơn 0.";
  if (Number.isFinite(rem) && num > rem) return "Số tiền thu không được vượt quá số còn nợ.";
  return "";
}

export function validateWaiveReason(reason) {
  if (!String(reason || "").trim()) return "Vui lòng nhập lý do miễn phạt.";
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
