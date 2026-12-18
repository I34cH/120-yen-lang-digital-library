// Server faults are not actionable for library users, so they get one plain message instead of the raw detail.
const SERVER_ERROR_MESSAGE = "Hệ thống chưa xử lý được yêu cầu này. Vui lòng thử lại sau ít phút.";

const DEFAULT_BASE_URL = (
  import.meta.env?.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

function extractDetailMessage(detail, fallback = "Yêu cầu không thành công.") {
  if (Array.isArray(detail)) {
    const joined = detail.map((item) => item?.msg).filter(Boolean).join("; ");
    return joined || fallback;
  }
  if (typeof detail === "string" && detail.trim()) return detail;
  if (detail && typeof detail === "object" && typeof detail.message === "string" && detail.message.trim()) {
    return detail.message;
  }
  return fallback;
}

export function buildApiUrl(path, baseUrl = DEFAULT_BASE_URL) {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${normalizedBase}${normalizedPath}`;
}

export async function apiRequest(path, { method = "GET", body, signal, headers = {}, token } = {}) {
  const url = buildApiUrl(path);
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const mergedHeaders = { ...headers };
  if (token) mergedHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined && !isFormData) mergedHeaders["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(url, {
      method,
      signal,
      headers: mergedHeaders,
      body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Không thể kết nối tới hệ thống thư viện lúc này. Vui lòng thử lại sau ít phút.");
  }

  if (response.status === 204) return null;

  const raw = await response.text();
  let data;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    const error = new Error(SERVER_ERROR_MESSAGE);
    error.status = response.status;
    throw error;
  }

  if (!response.ok) {
    if (response.status === 401 && token && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    }
    const detail = data?.detail;
    const message = extractDetailMessage(detail, "Yêu cầu không thành công.");
    // "Not Found" is FastAPI's own reply for a route that does not exist yet.
    const error = new Error(response.status >= 500 || detail === "Not Found" ? SERVER_ERROR_MESSAGE : message);
    error.status = response.status;
    if (detail !== undefined) error.detail = detail;
    if (detail && typeof detail === "object" && !Array.isArray(detail) && typeof detail.code === "string") {
      error.code = detail.code;
    }
    throw error;
  }

  return data;
}

// Downloads binary files through the Backend with optional Bearer JWT (spec M3c: public/member access).
export async function apiDownloadFile(path, { token, filename = "download", signal } = {}) {
  const url = buildApiUrl(path);
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(url, { method: "GET", headers, signal });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Không thể tải tệp lúc này. Vui lòng thử lại sau ít phút.");
  }

  if (!response.ok) {
    if (response.status === 401 && token && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    }
    let detailMessage = "Không thể tải tệp.";
    let detail;
    try {
      const data = await response.json();
      detail = data?.detail;
      detailMessage = extractDetailMessage(detail, detailMessage);
    } catch {
      // Non-JSON error body
    }
    const error = new Error(response.status >= 500 ? SERVER_ERROR_MESSAGE : detailMessage);
    error.status = response.status;
    if (detail !== undefined) error.detail = detail;
    if (detail && typeof detail === "object" && !Array.isArray(detail) && typeof detail.code === "string") {
      error.code = detail.code;
    }
    throw error;
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename || "download";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
