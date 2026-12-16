import test from "node:test";
import assert from "node:assert/strict";
import { buildApiUrl } from "../src/core/apiClient.js";

test("buildApiUrl joins base URL and path without double slashes", () => {
  assert.equal(
    buildApiUrl("/api/v1/documents", "http://127.0.0.1:8000/"),
    "http://127.0.0.1:8000/api/v1/documents"
  );
  assert.equal(buildApiUrl("health", "/api"), "/api/health");
  assert.equal(buildApiUrl("health", ""), "/health");
});

test("apiRequest shows business detail for 4xx, a plain message for 5xx, and keeps status", async () => {
  const { apiRequest } = await import("../src/core/apiClient.js");
  const realFetch = globalThis.fetch;
  const reply = (status, body) => async () => new Response(JSON.stringify(body), { status });
  try {
    globalThis.fetch = reply(409, { detail: "Bản sao cuối vừa được mượn" });
    await assert.rejects(apiRequest("/api/v1/x"), (e) => e.status === 409 && e.message === "Bản sao cuối vừa được mượn");

    // Structured object detail (M3c 409 duplicate_file & M1 423 account_locked)
    globalThis.fetch = reply(409, {
      detail: { code: "duplicate_file", existing_file_id: "uuid-1", title_id: 12, message: "Tệp đã tồn tại trên hệ thống." },
    });
    await assert.rejects(
      apiRequest("/api/v1/catalog/titles/12/files"),
      (e) =>
        e.status === 409 &&
        e.code === "duplicate_file" &&
        e.detail?.existing_file_id === "uuid-1" &&
        e.message === "Tệp đã tồn tại trên hệ thống."
    );

    globalThis.fetch = reply(423, {
      detail: { code: "account_locked", locked_until: "2026-12-15T09:00:00Z", message: "Tài khoản tạm khoá." },
    });
    await assert.rejects(
      apiRequest("/api/v1/auth/login"),
      (e) => e.status === 423 && e.code === "account_locked" && e.detail?.locked_until === "2026-12-15T09:00:00Z"
    );

    globalThis.fetch = reply(404, { detail: "Not Found" });
    await assert.rejects(apiRequest("/api/v1/x"), (e) => e.status === 404 && !/Not Found/.test(e.message));

    globalThis.fetch = reply(501, { detail: "Backend chưa làm: GET /api/v1/x" });
    await assert.rejects(apiRequest("/api/v1/x"), (e) => e.status === 501 && !/HTTP|Backend/.test(e.message));
  } finally {
    globalThis.fetch = realFetch;
  }
});
