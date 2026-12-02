/** @file background.js – service worker for auth callback and saved-page badge */

importScripts("shared.js");

const BADGE_SAVED_TEXT = "✓";
const BADGE_SAVED_COLOR = "#2e7d32";
const BADGE_SAVED_TEXT_COLOR = "#ffffff";
const TITLE_DEFAULT = "Hold My Link";
const TITLE_SAVED = "Hold My Link — Already saved";

let activationEpoch = 0;
let syncInFlight = null;
let syncInFlightToken = null;

// Prevent content scripts on arbitrary pages from reading chrome.storage.local
chrome.storage?.local
  ?.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" })
  ?.catch?.(() => {});

// ── Badge helpers ──

async function setTabBadge(tabId, isSaved) {
  if (typeof tabId !== "number" || tabId < 0) return;

  try {
    if (isSaved) {
      await chrome.action.setBadgeText({ tabId, text: BADGE_SAVED_TEXT });
      await chrome.action.setBadgeBackgroundColor({
        tabId,
        color: BADGE_SAVED_COLOR,
      });
      if (typeof chrome.action.setBadgeTextColor === "function") {
        await chrome.action.setBadgeTextColor({
          tabId,
          color: BADGE_SAVED_TEXT_COLOR,
        });
      }
      await chrome.action.setTitle({ tabId, title: TITLE_SAVED });
    } else {
      await chrome.action.setBadgeText({ tabId, text: "" });
      await chrome.action.setTitle({ tabId, title: TITLE_DEFAULT });
    }
  } catch {
    // Tab may have been closed before badge update completed
  }
}

async function clearAllTabBadges() {
  try {
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs.map((tab) => setTabBadge(tab.id, false)));
  } catch {
    // Ignore errors querying tabs
  }
}

// ── Saved URL cache sync ──

async function syncSavedUrls(token, { force = false } = {}) {
  if (!token) return [];

  const cache = await getSavedUrlsCache();
  const isFresh =
    cache.syncedAt > 0 && Date.now() - cache.syncedAt < SAVED_URLS_CACHE_TTL_MS;
  if (!force && isFresh) {
    return cache.urls;
  }

  if (syncInFlight && syncInFlightToken === token) return syncInFlight;

  syncInFlightToken = token;
  const run = (async () => {
    try {
      const urls = await fetchSavedUrls(token);
      const currentAuth = await getAuth();
      if (currentAuth?.token !== token) return [];
      return await setSavedUrlsCache(urls);
    } catch (err) {
      if (isAuthError(err)) {
        const currentAuth = await getAuth();
        if (currentAuth?.token === token) {
          await clearAuth();
          await clearAllTabBadges();
        }
        return [];
      }
      return cache.urls;
    } finally {
      if (syncInFlight === run) {
        syncInFlight = null;
        syncInFlightToken = null;
      }
    }
  })();
  syncInFlight = run;

  return run;
}

async function updateBadgeForTab(tabId, tabUrl) {
  if (typeof tabId !== "number" || tabId < 0) return;

  if (!isCheckableUrl(tabUrl)) {
    await setTabBadge(tabId, false);
    return;
  }

  const auth = await getAuth();
  if (!auth) {
    await setTabBadge(tabId, false);
    return;
  }

  const cache = await getSavedUrlsCache();
  await setTabBadge(tabId, isUrlInSavedCache(tabUrl, cache.urls));

  const isStale =
    !cache.syncedAt || Date.now() - cache.syncedAt >= SAVED_URLS_CACHE_TTL_MS;
  if (isStale) {
    const freshUrls = await syncSavedUrls(auth.token);
    try {
      const currentTab = await chrome.tabs.get(tabId);
      if (currentTab?.url && urlsMatch(currentTab.url, tabUrl)) {
        await setTabBadge(tabId, isUrlInSavedCache(currentTab.url, freshUrls));
      }
    } catch {
      // Tab closed while syncing
    }
  }
}

async function updateActiveTabsBadges() {
  try {
    const activeTabs = await chrome.tabs.query({ active: true });
    await Promise.all(
      activeTabs.map((tab) => updateBadgeForTab(tab.id, tab.url)),
    );
  } catch {
    // Ignore errors querying active tabs
  }
}

// ── Event listeners ──

const AUTH_CALLBACK = new URL("/auth/extension-callback", APP_BASE);

async function startSignIn() {
  const state = crypto.randomUUID();
  // Register the tab before navigating so even an immediate redirect is bound.
  const tab = await chrome.tabs.create({ url: "about:blank", active: false });
  try {
    await chrome.storage.session.set({
      pendingSignIn: { tabId: tab.id, state, expires: Date.now() + 15 * 60_000 },
    });
    const url = new URL(AUTH_CALLBACK);
    url.searchParams.set("state", state);
    await chrome.tabs.update(tab.id, { url: url.href, active: true });
  } catch (error) {
    await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
}

async function finishSignIn(tabId, url) {
  const { pendingSignIn } = await chrome.storage.session.get("pendingSignIn");
  if (pendingSignIn?.tabId !== tabId || pendingSignIn.expires <= Date.now() ||
      pendingSignIn.state !== url.searchParams.get("state")) return;
  const result = new URLSearchParams(url.hash.slice(1));
  const token = result.get("hmm_token");
  const userId = result.get("hmm_user");
  if (!token || !userId) return;
  await chrome.storage.session.remove("pendingSignIn");
  await chrome.storage.local.set({ token, userId });
  await chrome.tabs.remove(tabId).catch(() => {});
}

async function clearTabPinSessions(tabId) {
  try {
    const all = await chrome.storage.session.get(null);
    const prefix = `pin:${tabId}:`;
    const keys = Object.keys(all).filter((k) => k.startsWith(prefix));
    if (keys.length > 0) {
      await chrome.storage.session.remove(keys);
    }
  } catch {
    // Ignore session cleanup errors
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === "loading") {
    clearTabPinSessions(tabId);
  }
  if (changeInfo.url) {
    let url;
    try {
      url = new URL(changeInfo.url);
    } catch {
      return;
    }
    if (url.origin === AUTH_CALLBACK.origin && url.pathname === AUTH_CALLBACK.pathname) {
      if (url.hash) finishSignIn(tabId, url).catch(() => {});
      return;
    }

    updateBadgeForTab(tabId, changeInfo.url);
    return;
  }

  if (changeInfo.status === "complete" && tab?.url) {
    updateBadgeForTab(tabId, tab.url);
  }
});

chrome.tabs.onRemoved.addListener(tabId => {
  clearTabPinSessions(tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  activationEpoch++;
  chrome.tabs
    .get(tabId)
    .then((tab) => updateBadgeForTab(tabId, tab.url))
    .catch(() => {});
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  activationEpoch++;
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  chrome.tabs
    .query({ active: true, windowId })
    .then(([tab]) => {
      if (tab) updateBadgeForTab(tab.id, tab.url);
    })
    .catch(() => {});
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;

  if (changes.token) {
    const newToken = changes.token.newValue;
    if (newToken) {
      syncSavedUrls(newToken, { force: true }).then(() =>
        updateActiveTabsBadges(),
      );
    } else {
      clearAllTabBadges();
    }
    return;
  }

  if (changes.savedUrls) {
    updateActiveTabsBadges();
  }
});

async function capturePin(sender) {
  const tab = sender.tab;
  if (sender.frameId !== 0 || !tab || !isCheckableUrl(sender.url)) return null;
  const epoch = activationEpoch;
  async function stillActive() {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return epoch === activationEpoch && active?.id === tab.id && active.url === sender.url;
  }
  if (!await stillActive()) return null;
  const image = await chrome.tabs.captureVisibleTab(tab.windowId, {format: "jpeg", quality: 80});
  if (!await stillActive()) return null;
  const bitmap = await createImageBitmap(await (await fetch(image)).blob());
  try {
    let blob = null;
    for (const maxDim of [1440, 1080, 800]) {
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const canvas = new OffscreenCanvas(
        Math.max(1, Math.round(bitmap.width * scale)),
        Math.max(1, Math.round(bitmap.height * scale)),
      );
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.72 });
      if (blob.size > 740_000) {
        blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.42 });
      }
      if (blob.size <= 740_000) break;
      blob = null;
    }
    if (!blob) return null;
    const reader = new FileReader();
    return await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } finally {
    bitmap.close();
  }
}

async function resumePinSave(tab, viewport) {
  const parent = await chrome.windows.get(tab.windowId);
  const url = new URL(chrome.runtime.getURL("popup.html"));
  url.searchParams.set("sourceTab", String(tab.id));

  const hasParentBounds =
    Number.isFinite(parent?.left) &&
    Number.isFinite(parent?.top) &&
    Number.isFinite(parent?.width) &&
    Number.isFinite(parent?.height);
  if (!hasParentBounds) {
    await chrome.windows.create({
      url: url.href,
      type: "popup",
      focused: true,
      width: 350,
      height: 680,
    });
    return;
  }

  const hasViewport =
    viewport &&
    Number.isFinite(viewport.left) &&
    Number.isFinite(viewport.top) &&
    Number.isFinite(viewport.width) &&
    Number.isFinite(viewport.height);

  // Anchor to the browser that owns the page, in screen coordinates (including
  // negative coordinates on a secondary monitor).
  const leftEdge = Math.max(parent.left, hasViewport ? viewport.left : parent.left);
  const rightEdge = Math.min(
    parent.left + parent.width,
    hasViewport ? viewport.left + viewport.width : parent.left + parent.width,
  );
  const topEdge = Math.max(parent.top, hasViewport ? viewport.top : parent.top);
  const bottomEdge = Math.min(
    parent.top + parent.height,
    hasViewport ? viewport.top + viewport.height : parent.top + parent.height,
  );
  const width = Math.round(Math.min(350, Math.max(1, rightEdge - leftEdge)));
  const top = Math.round(
    Math.max(topEdge, Math.min(parent.top + 80, bottomEdge - 320)),
  );
  const bounds = {
    width,
    height: Math.round(Math.min(680, Math.max(1, bottomEdge - top))),
    left: Math.round(Math.max(leftEdge, rightEdge - width - 8)),
    top,
  };
  await chrome.windows.create({ url: url.href, type: "popup", focused: true, ...bounds });
}

function isPopupSender(sender) {
  if (sender.id !== chrome.runtime.id || !sender.url) return false;
  try {
    const u = new URL(sender.url);
    const expected = new URL(chrome.runtime.getURL("popup.html"));
    return u.origin === expected.origin && u.pathname === expected.pathname;
  } catch {
    return false;
  }
}

const inFlightPinResumes = new Set();

function pinSessionKey(tabId, attempt) {
  return `pin:${tabId}:${attempt}`;
}

async function hasActivePinSession(sender, attempt) {
  if (
    typeof attempt !== "string" ||
    !attempt ||
    !Number.isInteger(sender.tab?.id) ||
    sender.tab.id < 0
  ) {
    return false;
  }
  const key = pinSessionKey(sender.tab.id, attempt);
  const session = (await chrome.storage.session.get(key))[key];
  return session?.attempt === attempt && session?.url === sender.url && session.expires > Date.now();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== "object" || sender.id !== chrome.runtime.id) return;

  if (message.type === "START_SIGN_IN") {
    if (!isPopupSender(sender)) return;
    startSignIn().then(() => sendResponse(true), () => sendResponse(false));
    return true;
  }

  if (message.type === "START_PIN_SESSION") {
    if (!isPopupSender(sender) || typeof message.attempt !== "string" || !message.attempt || !Number.isInteger(message.tabId) || message.tabId < 0) return;
    chrome.tabs.get(message.tabId).then(async tab => {
      if (tab.status === "loading" || !isCheckableUrl(tab.url) || tab.url !== message.url) {
        throw new Error("Page changed");
      }
      await chrome.storage.session.set({
        [pinSessionKey(tab.id, message.attempt)]: { attempt: message.attempt, url: tab.url, expires: Date.now() + 5 * 60_000 },
      });
    })
      .then(() => sendResponse(true), () => sendResponse(false));
    return true;
  }

  if (message.type === "CANCEL_PIN") {
    const tabId = isPopupSender(sender) ? message.tabId : sender.frameId === 0 ? sender.tab?.id : null;
    if (!Number.isInteger(tabId) || tabId < 0 || typeof message.attempt !== "string" || !message.attempt) return;
    chrome.storage.session
      .remove(pinSessionKey(tabId, message.attempt))
      .then(() => sendResponse(true), () => sendResponse(false));
    return true;
  }

  if (message.type === "CAPTURE_PIN") {
    if (sender.frameId !== 0 || !sender.tab || !isCheckableUrl(sender.url)) return;
    hasActivePinSession(sender, message.attempt)
      .then((allowed) => (allowed ? capturePin(sender) : null))
      .then(sendResponse, () => sendResponse(null));
    return true;
  }

  if (message.type === "RESUME_PIN_SAVE") {
    if (
      sender.frameId !== 0 ||
      !sender.tab ||
      !Number.isInteger(sender.tab.id) ||
      sender.tab.id < 0 ||
      typeof message.attempt !== "string" ||
      !message.attempt ||
      !isCheckableUrl(sender.url)
    ) {
      return;
    }
    const key = pinSessionKey(sender.tab.id, message.attempt);
    if (inFlightPinResumes.has(key)) {
      sendResponse(false);
      return;
    }
    inFlightPinResumes.add(key);
    (async () => {
      try {
        const allowed = await hasActivePinSession(sender, message.attempt);
        if (!allowed) return false;
        await chrome.storage.session.remove(key).catch(() => {});
        const liveTab = await chrome.tabs.get(sender.tab.id).catch(() => null);
        if (!liveTab || liveTab.url !== sender.url || liveTab.status === "loading") {
          return false;
        }
        await resumePinSave(liveTab, message.screen);
        return true;
      } finally {
        inFlightPinResumes.delete(key);
      }
    })().then(sendResponse, () => sendResponse(false));
    return true;
  }

  if (message.type === "LINK_STATUS_CHANGED") {
    if (!isPopupSender(sender)) return;
    const { tabId, url, saved } = message;
    const work = async () => {
      if (url) {
        if (saved) {
          await addSavedUrlToCache(url);
        } else {
          await removeSavedUrlFromCache(url);
        }
      }
      if (typeof tabId === "number") {
        await setTabBadge(tabId, Boolean(saved));
      }
      await updateActiveTabsBadges();
    };
    work().then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false }),
    );
    return true;
  }
});

async function initialize() {
  const auth = await getAuth();
  if (auth) {
    await syncSavedUrls(auth.token, { force: true });
    await updateActiveTabsBadges();
  } else {
    await clearAllTabBadges();
  }
}

chrome.runtime.onInstalled.addListener(() => {
  initialize();
});

chrome.runtime.onStartup.addListener(() => {
  initialize();
});
