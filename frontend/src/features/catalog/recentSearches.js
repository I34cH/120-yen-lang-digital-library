const STORAGE_KEY = "library_recent_searches_v1";
export const MAX_RECENT_SEARCHES = 5;
const MAX_KEYWORD_LENGTH = 120;

function getStorage(storage) {
  if (storage !== undefined) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function normalizeKeyword(raw) {
  const cleaned = String(raw || "").trim().replace(/\s+/g, " ");
  if (!cleaned || cleaned.length > MAX_KEYWORD_LENGTH) return "";
  return cleaned;
}

export function addRecentSearch(list, rawKeyword) {
  const keyword = normalizeKeyword(rawKeyword);
  if (!keyword) return Array.isArray(list) ? list.slice(0, MAX_RECENT_SEARCHES) : [];
  const lower = keyword.toLowerCase();
  const base = Array.isArray(list) ? list : [];
  const deduped = base.filter((item) => typeof item === "string" && item.toLowerCase() !== lower);
  return [keyword, ...deduped].slice(0, MAX_RECENT_SEARCHES);
}

export function removeRecentSearch(list, target) {
  const lower = String(target || "").trim().toLowerCase();
  if (!lower || !Array.isArray(list)) return [];
  return list.filter((item) => typeof item === "string" && item.toLowerCase() !== lower);
}

export function readRecentSearches(storage) {
  const store = getStorage(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeKeyword)
      .filter(Boolean)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function saveRecentSearch(rawKeyword, storage) {
  const next = addRecentSearch(readRecentSearches(storage), rawKeyword);
  const store = getStorage(storage);
  if (store) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota or private browsing errors.
    }
  }
  return next;
}

export function clearRecentSearches(storage) {
  const store = getStorage(storage);
  if (store) {
    try {
      store.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  return [];
}
