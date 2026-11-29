/** @file shared.js – Shared constants, URL normalization, storage, and API helpers */

const API_BASE = "https://api.holdmymail.app";
const APP_BASE = "https://holdmymail.app";
const SAVED_URLS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ── URL normalization & matching ──

function isHashRoute(hash) {
  return hash.startsWith("#/") || hash.startsWith("#!");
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
 * - Strips non-route hash fragments (preserves #/... and #!...)
 * - Removes trailing slashes on non-root paths
 */
function normalizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const u = new URL(trimmed);
    if (u.hash && !isHashRoute(u.hash)) {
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

function getAuth() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["token", "userId"], (data) => {
      resolve(data.token ? data : null);
    });
  });
}

function setAuth(token, userId) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ token, userId }, resolve);
  });
}

function clearAuth() {
  return new Promise((resolve) => {
    chrome.storage.local.remove(
      ["token", "userId", "savedPins", "savedUrls", "savedUrlsSyncedAt"],
      resolve,
    );
  });
}

function getSavedUrlsCache() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["savedUrls", "savedUrlsSyncedAt"], (data) => {
      resolve({
        urls: Array.isArray(data.savedUrls) ? data.savedUrls : [],
        syncedAt:
          typeof data.savedUrlsSyncedAt === "number"
            ? data.savedUrlsSyncedAt
            : 0,
      });
    });
  });
}

function isPinnedUrl(url) {
  return isCheckableUrl(url) && new URL(url).hash.includes("|hml-pin=");
}

function setSavedUrlsCache(urls, syncedAt = Date.now()) {
  const normalized = [
    ...new Set(
      (urls || [])
        .map((u) => normalizeUrl(u))
        .filter((u) => u.length > 0),
    ),
  ];
  return new Promise((resolve) => {
    chrome.storage.local.set(
      { savedUrls: normalized, savedPins: (urls || []).filter(isPinnedUrl), savedUrlsSyncedAt: syncedAt },
      () => resolve(normalized),
    );
  });
}

async function addSavedUrlToCache(url) {
  const normalized = normalizeUrl(url);
  if (!normalized) return;
  const cache = await getSavedUrlsCache();
  if (isPinnedUrl(url)) {
    const { savedPins = [] } = await chrome.storage.local.get("savedPins");
    if (!savedPins.includes(url)) await chrome.storage.local.set({savedPins: [...savedPins, url]});
  }
  if (!cache.urls.includes(normalized)) {
    const updated = [normalized, ...cache.urls];
    await new Promise((resolve) => {
      chrome.storage.local.set({ savedUrls: updated }, resolve);
    });
  }
}

async function removeSavedUrlFromCache(url) {
  const normalized = normalizeUrl(url);
  if (!normalized) return;
  const cache = await getSavedUrlsCache();
  if (isPinnedUrl(url)) {
    const { savedPins = [] } = await chrome.storage.local.get("savedPins");
    await chrome.storage.local.set({savedPins: savedPins.filter(pin => pin !== url)});
  }
  const updated = cache.urls.filter((u) => u !== normalized);
  if (updated.length !== cache.urls.length) {
    await new Promise((resolve) => {
      chrome.storage.local.set({ savedUrls: updated }, resolve);
    });
  }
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

/**
 * Check whether a URL is already saved for the authenticated user.
 * Returns { saved: boolean, link: object | null }.
 * Falls back to GET /link if the server doesn't expose GET /link/check yet.
 */
async function checkSavedUrl(url, token) {
  try {
    const data = await apiRequest(
      `/link/check?url=${encodeURIComponent(url)}`,
      { token },
    );
    return {
      saved: Boolean(data?.saved),
      link: data?.link || null,
    };
  } catch (err) {
    if (err.status !== 404) throw err;
    const links = await apiRequest("/link", { token });
    const match = Array.isArray(links)
      ? links.find((l) => urlsMatch(l?.url, url)) || null
      : null;
    return {
      saved: Boolean(match),
      link: match,
    };
  }
}

// Export for Node/Bun test environments while staying a plain classic script in Chrome
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    API_BASE,
    APP_BASE,
    SAVED_URLS_CACHE_TTL_MS,
    isCheckableUrl,
    normalizeUrl,
    urlsMatch,
    getAuth,
    setAuth,
    clearAuth,
    getSavedUrlsCache,
    setSavedUrlsCache,
    addSavedUrlToCache,
    removeSavedUrlFromCache,
    isUrlInSavedCache,
    apiRequest,
    isAuthError,
    fetchSavedUrls,
    checkSavedUrl,
  };
}
