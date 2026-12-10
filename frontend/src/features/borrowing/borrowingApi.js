import { apiRequest } from "../../core/apiClient.js";

export const RETURN_CONDITIONS = [
  { value: "normal", label: "Bình thường" },
  { value: "light_damage", label: "Hỏng nhẹ (30% giá sách)" },
  { value: "heavy_damage", label: "Hỏng nặng (100% giá sách)" },
];

export const PAYMENT_METHODS = [
  { value: "cash", label: "Tiền mặt" },
  { value: "transfer", label: "Chuyển khoản" },
];

// Spec M5 edge case: scanning the same copy barcode twice in one loan slip ignores the second scan.
export function addBarcodeToQueue(queue, rawBarcode) {
  const code = String(rawBarcode || "").trim();
  if (!code) return { nextQueue: queue, status: "empty" };
  const exists = queue.some((item) => item.toLowerCase() === code.toLowerCase());
  if (exists) return { nextQueue: queue, status: "duplicate" };
  return { nextQueue: [...queue, code], status: "added" };
}

export function formatVnd(amount) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "0 ₫";
  return `${Math.round(value).toLocaleString("vi-VN")} ₫`;
}

// Evaluates borrowing eligibility from live database fields (never relies on stored computed status).
export function evaluateEligibility(reader) {
  if (!reader) return { eligible: false, reasons: [] };
  const reasons = [];
  if (reader.card_status && reader.card_status !== "active") {
    reasons.push(`Thẻ đang ở trạng thái “${reader.card_status}”, chưa đủ điều kiện mượn.`);
  }
  if (reader.is_expired) {
    reasons.push("Thẻ bạn đọc đã hết hạn sử dụng.");
  }
  if (Number(reader.overdue_count) > 0) {
    reasons.push(`Đang có ${reader.overdue_count} tài liệu quá hạn chưa trả.`);
  }
  const debt = Number(reader.debt_total) || 0;
  const maxDebt = Number(reader.max_debt);
  if (Number.isFinite(maxDebt) && debt > maxDebt) {
    reasons.push(`Dư nợ phạt (${formatVnd(debt)}) vượt ngưỡng cho phép (${formatVnd(maxDebt)}).`);
  }
  const activeLoans = Number(reader.active_loans_count) || 0;
  const maxItems = Number(reader.max_items);
  if (Number.isFinite(maxItems) && maxItems > 0 && activeLoans >= maxItems) {
    reasons.push(`Đã mượn đủ hạn mức (${activeLoans}/${maxItems} bản).`);
  }
  return { eligible: reasons.length === 0, reasons };
}

// Distinguishes HTTP 409 concurrency conflict (last copy race condition) from validation/network errors.
export function classifyMutationError(error) {
  if (error?.status === 409) {
    return {
      isConflict: true,
      title: "Xung đột dữ liệu đồng thời (HTTP 409)",
      message: error.message || "Bản sao cuối cùng vừa được người khác mượn hoặc đang giữ chỗ. Vui lòng kiểm tra lại.",
    };
  }
  return {
    isConflict: false,
    title: "Không thể hoàn tất giao dịch",
    message: error?.message || "Đã xảy ra lỗi khi gửi yêu cầu lên máy chủ.",
  };
}

export function lookupReaderByCard(cardNo, token, options) {
  return apiRequest(`/api/v1/borrowing/readers/${encodeURIComponent(cardNo.trim())}`, { token, ...options });
}

export function checkoutLoans({ card_no, barcodes, loan_type }, token) {
  return apiRequest("/api/v1/borrowing/checkout", {
    method: "POST",
    token,
    body: { card_no, barcodes, loan_type },
  });
}

export function returnCopy({ barcode, condition }, token) {
  return apiRequest("/api/v1/borrowing/return", {
    method: "POST",
    token,
    body: { barcode: barcode.trim(), condition },
  });
}

export function renewLoanItem(loanItemId, token) {
  return apiRequest(`/api/v1/borrowing/loan-items/${encodeURIComponent(loanItemId)}/renew`, {
    method: "POST",
    token,
  });
}

export function reportLostCopy(loanItemId, token) {
  return apiRequest(`/api/v1/borrowing/loan-items/${encodeURIComponent(loanItemId)}/report-lost`, {
    method: "POST",
    token,
  });
}

export function recordFinePayment(fineId, { amount, method }, token) {
  return apiRequest(`/api/v1/fines/${encodeURIComponent(fineId)}/payments`, {
    method: "POST",
    token,
    body: { amount: Number(amount), method },
  });
}
