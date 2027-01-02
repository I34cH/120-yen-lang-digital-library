import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_RECENT_SEARCHES,
  addRecentSearch,
  clearRecentSearches,
  normalizeKeyword,
  readRecentSearches,
  removeRecentSearch,
  saveRecentSearch,
} from "../src/features/catalog/recentSearches.js";
import {
  formatDocumentTitle,
  resolveBackofficeRouteTitle,
  resolvePublicRouteTitle,
} from "../src/shared/utils/documentTitle.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("formatDocumentTitle formats page and brand titles cleanly without duplication", () => {
  assert.equal(formatDocumentTitle("Tra cứu", "Thư viện"), "Tra cứu | Thư viện");
  assert.equal(formatDocumentTitle("", "Thư viện"), "Thư viện");
  assert.equal(formatDocumentTitle("Thư viện", "Thư viện"), "Thư viện");
  assert.equal(formatDocumentTitle("  Giáo trình CSDL  ", "Thư viện"), "Giáo trình CSDL | Thư viện");
});

test("resolvePublicRouteTitle and resolveBackofficeRouteTitle cover search queries and staff sections", () => {
  const dict = {
    "nav.home": "Trang chủ",
    "nav.search": "Tra cứu",
    "detail.current": "Chi tiết tài liệu",
    "notFound.title": "Không tìm thấy trang",
    "bo.nav.desk": "Quầy lưu thông",
    "bo.env": "Quản lý thư viện",
  };
  const t = (key) => dict[key] || key;

  assert.equal(resolvePublicRouteTitle("/", "", t), "Trang chủ");
  assert.equal(resolvePublicRouteTitle("/tra-cuu", "?q=PostgreSQL", t), "Tra cứu: PostgreSQL");
  assert.equal(resolvePublicRouteTitle("/tai-lieu/123", "", t), "Chi tiết tài liệu");
  assert.equal(resolvePublicRouteTitle("/khong-ton-tai", "", t), "Không tìm thấy trang");
  assert.equal(resolveBackofficeRouteTitle("/thu-thu/luu-thong", t), "Quầy lưu thông");
  assert.equal(resolveBackofficeRouteTitle("/thu-thu/unknown", t), "Quản lý thư viện");
});

test("recentSearches normalizes, deduplicates case-insensitively, caps at 5, and handles corrupt storage", () => {
  assert.equal(normalizeKeyword("  cơ  sở   dữ liệu "), "cơ sở dữ liệu");
  assert.equal(normalizeKeyword("   "), "");
  assert.equal(normalizeKeyword("a".repeat(121)), "");

  let list = [];
  for (const term of ["SQL", "React", "FastAPI", "Docker", "Nginx", "sql", "Linux"]) {
    list = addRecentSearch(list, term);
  }
  assert.equal(list.length, MAX_RECENT_SEARCHES);
  assert.deepEqual(list, ["Linux", "sql", "Nginx", "Docker", "FastAPI"]);
  assert.deepEqual(removeRecentSearch(list, "NGINX"), ["Linux", "sql", "Docker", "FastAPI"]);

  const store = createMemoryStorage();
  saveRecentSearch("  Giải tích 1 ", store);
  saveRecentSearch("Cơ sở dữ liệu", store);
  assert.deepEqual(readRecentSearches(store), ["Cơ sở dữ liệu", "Giải tích 1"]);
  clearRecentSearches(store);
  assert.deepEqual(readRecentSearches(store), []);

  store.setItem("library_recent_searches_v1", "{bad-json");
  assert.deepEqual(readRecentSearches(store), []);
});

test("recentSearches defaults to sessionStorage so keywords do not outlive the browser tab", () => {
  const hadWindow = "window" in globalThis;
  const originalWindow = globalThis.window;
  const session = createMemoryStorage();
  const local = createMemoryStorage();
  globalThis.window = { sessionStorage: session, localStorage: local };
  try {
    saveRecentSearch("PostgreSQL");
    assert.deepEqual(readRecentSearches(), ["PostgreSQL"]);
    assert.equal(session.getItem("library_recent_searches_v1"), JSON.stringify(["PostgreSQL"]));
    assert.equal(local.getItem("library_recent_searches_v1"), null);
    clearRecentSearches();
    assert.equal(session.getItem("library_recent_searches_v1"), null);
  } finally {
    if (hadWindow) globalThis.window = originalWindow;
    else delete globalThis.window;
  }
});
