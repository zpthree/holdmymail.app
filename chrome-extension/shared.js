/** @file shared.js – Shared constants, URL normalization, storage, and API helpers */

const API_BASE = "https://api.holdmymail.app";
const APP_BASE = "https://holdmymail.app";
const SAVED_URLS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const PIN_HASH_DELIMITER = "|hml-pin=";

// ── URL normalization & matching ──

function isHashRoute(hash) {
  return hash.startsWith("#/") || hash.startsWith("#!");
}

function stripPinHash(hash) {
  const idx = hash.lastIndexOf(PIN_HASH_DELIMITER);
  if (idx < 0) return hash;
  const cleaned = hash.slice(0, idx);
  return cleaned === "#" ? "" : cleaned;
}

/**
 * Returns true if the URL is an http(s) webpage that can be checked/saved.
 */
function isCheckableUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const u = new URL(rawUrl.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Canonicalize a URL for saved-link comparison:
 * - Lowercases protocol and hostname, drops default ports (via URL)
 * - Strips pin markers and non-route hash fragments (preserves #/... and #!...)
 * - Removes trailing slashes on non-root paths
 */
function normalizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const u = new URL(trimmed);
    const cleanedHash = stripPinHash(u.hash);
    if (cleanedHash && isHashRoute(cleanedHash)) {
      u.hash = cleanedHash;
    } else {
      u.hash = "";
    }
    if (u.pathname.length > 1) {
      u.pathname = u.pathname.replace(/\/+$/, "") || "/";
    }
    return u.toString();
  } catch {
    return trimmed;
  }
}

function urlsMatch(a, b) {
  if (!a || !b) return false;
  return normalizeUrl(a) === normalizeUrl(b);
}

// ── Storage helpers ──

async function getAuth() {
  const data = await chrome.storage.local.get(["token", "userId"]);
  return data.token ? data : null;
}

async function setAuth(token, userId) {
  await chrome.storage.local.set({ token, userId });
}

async function clearAuth() {
  await chrome.storage.local.remove([
    "token",
    "userId",
    "savedPins",
    "savedUrls",
    "savedUrlsSyncedAt",
  ]);
}

async function getSavedUrlsCache() {
  const data = await chrome.storage.local.get(["savedUrls", "savedUrlsSyncedAt"]);
  return {
    urls: Array.isArray(data.savedUrls) ? data.savedUrls : [],
    syncedAt:
      typeof data.savedUrlsSyncedAt === "number" ? data.savedUrlsSyncedAt : 0,
  };
}

async function setSavedUrlsCache(urls, syncedAt = Date.now()) {
  const normalized = [
    ...new Set(
      (urls || [])
        .map((u) => normalizeUrl(u))
        .filter((u) => u.length > 0),
    ),
  ];
  await chrome.storage.local.set({
    savedUrls: normalized,
    savedUrlsSyncedAt: syncedAt,
  });
  return normalized;
}

async function updateSavedUrlsCache(url, present) {
  const normalized = normalizeUrl(url);
  if (!normalized) return;
  const cache = await getSavedUrlsCache();
  if (present) {
    if (!cache.urls.includes(normalized)) {
      await chrome.storage.local.set({ savedUrls: [normalized, ...cache.urls] });
    }
    return;
  }
  const updated = cache.urls.filter((u) => u !== normalized);
  if (updated.length !== cache.urls.length) {
    await chrome.storage.local.set({ savedUrls: updated });
  }
}

function addSavedUrlToCache(url) {
  return updateSavedUrlsCache(url, true);
}

function removeSavedUrlFromCache(url) {
  return updateSavedUrlsCache(url, false);
}

function isUrlInSavedCache(url, cachedUrls) {
  const normalized = normalizeUrl(url);
  if (!normalized || !Array.isArray(cachedUrls)) return false;
  return cachedUrls.includes(normalized);
}

// ── API helpers ──

async function apiRequest(path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: "omit",
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout
      ? AbortSignal.timeout(15_000)
      : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error(data?.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }

  return data;
}

function isAuthError(err) {
  return (
    err?.status === 401 ||
    err?.message === "Token expired" ||
    err?.message === "Unauthorized"
  );
}

/**
 * Fetch all saved link URLs for the authenticated user.
 * Falls back to GET /link if the server doesn't expose GET /link/urls yet.
 */
async function fetchSavedUrls(token) {
  try {
    const data = await apiRequest("/link/urls", { token });
    return Array.isArray(data?.urls) ? data.urls : [];
  } catch (err) {
    if (err.status !== 404) throw err;
    const links = await apiRequest("/link", { token });
    return Array.isArray(links)
      ? links.map((l) => l?.url).filter(Boolean)
      : [];
  }
}

// Export for Node/Bun test environments while staying a plain classic script in Chrome
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    API_BASE,
    APP_BASE,
    SAVED_URLS_CACHE_TTL_MS,
    PIN_HASH_DELIMITER,
    isHashRoute,
    stripPinHash,
    isCheckableUrl,
    normalizeUrl,
    urlsMatch,
    getAuth,
    setAuth,
    clearAuth,
    getSavedUrlsCache,
    setSavedUrlsCache,
    updateSavedUrlsCache,
    addSavedUrlToCache,
    removeSavedUrlFromCache,
    isUrlInSavedCache,
    apiRequest,
    isAuthError,
    fetchSavedUrls,
  };
}
