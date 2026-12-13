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
    globalThis.fetch = reply(501, { detail: "Backend chưa làm: GET /api/v1/x" });
    await assert.rejects(apiRequest("/api/v1/x"), (e) => e.status === 501 && !/HTTP|Backend/.test(e.message));
  } finally {
    globalThis.fetch = realFetch;
  }
});
