import { apiRequest } from "../../core/apiClient.js";
import { isMergeablePurchaseStatus } from "./lifecycleRules.js";

// Spec M10 & ERD purchase_requests.status values.
export const PURCHASE_STATUS_LIST = ["new", "approved", "rejected", "ordered", "received"];

// Matches database/migrations/004_core_library_schema.sql CHECK (source_type IN ('reader', 'report_b2', 'report_s7')).
export const PURCHASE_SOURCE_TYPES = ["report_b2", "report_s7", "reader"];

export function buildPurchaseRequestsPath({ status = "", q = "" } = {}) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (String(q || "").trim()) params.set("q", String(q).trim());
  const qs = params.toString();
  return qs ? `/api/v1/purchase-requests?${qs}` : "/api/v1/purchase-requests";
}

export function validateStaffPurchaseForm({ source_type, requested_title, requested_author, reason }) {
  const errors = {};
  if (!PURCHASE_SOURCE_TYPES.includes(source_type)) errors.source_type = "required";
  if (!String(requested_title || "").trim()) errors.requested_title = "required";
  if (!String(requested_author || "").trim()) errors.requested_author = "required";
  if (!String(reason || "").trim()) errors.reason = "required";
  return errors;
}

export function validatePurchaseStatusAction({ nextStatus, reject_reason, linked_title_id }) {
  if (nextStatus === "rejected" && !String(reject_reason || "").trim()) {
    return "reject_reason_required";
  }
  if (nextStatus === "received") {
    const id = Number(linked_title_id);
    if (!Number.isInteger(id) || id <= 0) {
      return "linked_title_required";
    }
  }
  return "";
}

export function validatePurchaseMerge({ primaryId, duplicateIds, items = [] }) {
  if (!primaryId) return "primary_required";
  const targets = (duplicateIds || []).filter((id) => String(id) !== String(primaryId));
  if (targets.length === 0) return "duplicates_required";
  if (items.length > 0) {
    const byId = new Map(items.map((item) => [String(item.id), item]));
    const primary = byId.get(String(primaryId));
    if (primary && !isMergeablePurchaseStatus(primary.status)) return "not_open";
    for (const dupId of targets) {
      const dup = byId.get(String(dupId));
      if (dup && !isMergeablePurchaseStatus(dup.status)) return "not_open";
    }
  }
  return "";
}

export function fetchPurchaseRequests(filters, token, options) {
  return apiRequest(buildPurchaseRequestsPath(filters), { token, ...options });
}

export function createStaffPurchaseRequest(payload, token) {
  return apiRequest("/api/v1/purchase-requests", {
    method: "POST",
    token,
    body: {
      source_type: payload.source_type,
      requested_title: payload.requested_title.trim(),
      requested_author: payload.requested_author.trim(),
      reason: payload.reason.trim(),
    },
  });
}

export function updatePurchaseRequestStatus(requestId, { status, reject_reason, linked_title_id }, token) {
  return apiRequest(`/api/v1/purchase-requests/${encodeURIComponent(requestId)}/status`, {
    method: "POST",
    token,
    body: {
      status,
      reject_reason: reject_reason ? String(reject_reason).trim() : undefined,
      linked_title_id: linked_title_id ? Number(linked_title_id) : undefined,
    },
  });
}

export function mergePurchaseRequests({ primary_id, duplicate_ids }, token) {
  return apiRequest("/api/v1/purchase-requests/merge", {
    method: "POST",
    token,
    body: {
      primary_id: Number(primary_id),
      duplicate_ids: duplicate_ids.map((id) => Number(id)),
    },
  });
}
