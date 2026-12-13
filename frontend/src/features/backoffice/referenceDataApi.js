import { apiRequest } from "../../core/apiClient.js";

// Spec M3d: 5 reference-data entities matching ERD tables exactly.
export const REFERENCE_ENTITIES = [
  {
    key: "categories",
    fields: [
      { name: "code", required: true, mono: true },
      { name: "name", required: true },
    ],
  },
  {
    key: "publishers",
    fields: [{ name: "name", required: true }],
  },
  {
    key: "authors",
    fields: [{ name: "full_name", required: true }],
  },
  {
    key: "faculties",
    fields: [
      { name: "code", required: true, mono: true },
      { name: "name", required: true },
    ],
  },
  {
    key: "shelves",
    fields: [
      { name: "code", required: true, mono: true },
      { name: "location", required: true },
    ],
  },
];

export function getReferenceEntityConfig(entityKey) {
  return REFERENCE_ENTITIES.find((item) => item.key === entityKey) || REFERENCE_ENTITIES[0];
}

export function buildReferenceListPath(entityKey, q = "") {
  const safeEntity = getReferenceEntityConfig(entityKey).key;
  const params = new URLSearchParams();
  if (String(q || "").trim()) params.set("q", String(q).trim());
  const qs = params.toString();
  return qs ? `/api/v1/catalog/${safeEntity}?${qs}` : `/api/v1/catalog/${safeEntity}`;
}

export function validateReferenceForm(entityKey, values) {
  const config = getReferenceEntityConfig(entityKey);
  const errors = {};
  for (const field of config.fields) {
    if (field.required && !String(values?.[field.name] || "").trim()) {
      errors[field.name] = "required";
    }
  }
  return errors;
}

// Spec M3d: items currently referenced by titles/copies/readers cannot be hard-deleted.
export function canDeleteReferenceItem(item) {
  return !(Number(item?.usage_count) > 0);
}

export function fetchReferenceItems(entityKey, q, token, options) {
  return apiRequest(buildReferenceListPath(entityKey, q), { token, ...options });
}

export function createReferenceItem(entityKey, payload, token) {
  const config = getReferenceEntityConfig(entityKey);
  const body = {};
  for (const field of config.fields) {
    body[field.name] = String(payload?.[field.name] || "").trim();
  }
  return apiRequest(`/api/v1/catalog/${config.key}`, {
    method: "POST",
    token,
    body,
  });
}

export function updateReferenceItem(entityKey, id, payload, token) {
  const config = getReferenceEntityConfig(entityKey);
  const body = {};
  for (const field of config.fields) {
    body[field.name] = String(payload?.[field.name] || "").trim();
  }
  return apiRequest(`/api/v1/catalog/${config.key}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    token,
    body,
  });
}

export function deleteReferenceItem(entityKey, id, token) {
  const config = getReferenceEntityConfig(entityKey);
  return apiRequest(`/api/v1/catalog/${config.key}/${encodeURIComponent(id)}`, {
    method: "DELETE",
    token,
  });
}
