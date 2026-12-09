const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("only the pending Hold My Mail callback can complete sign-in", async () => {
  let updated;
  let pendingSignIn;
  const credentials = [];
  const closed = [];
  const event = { addListener() {} };
  const chrome = {
    tabs: {
      onUpdated: { addListener(listener) { updated = listener; } },
      onActivated: event,
      onRemoved: event,
      sendMessage: async () => {},
      remove: async id => closed.push(id),
    },
    windows: { onFocusChanged: event },
    runtime: { onMessage: event, onInstalled: event, onStartup: event },
    storage: {
      onChanged: event,
      session: {
        get: async () => ({ pendingSignIn }),
        remove: async key => { if (key === "pendingSignIn") pendingSignIn = undefined; },
      },
      local: { set: async value => { credentials.push(value); } },
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../background.js"), "utf8"), {
    chrome, URL, URLSearchParams, importScripts() {}, APP_BASE: "https://holdmymail.app",
    isCheckableUrl: () => true, getAuth: async () => null,
    setAuth: async (token, userId) => chrome.storage.local.set({ token, userId }),
  });

  const callback = "https://holdmymail.app/auth/extension-callback?state=random#hmm_user=user&hmm_token=token";
  async function navigate(tabId, url) {
    updated(tabId, { url });
    await new Promise(resolve => setImmediate(resolve));
  }
  await navigate(42, callback);
  pendingSignIn = { tabId: 42, state: "random", expires: Date.now() - 1 };
  await navigate(42, callback);
  pendingSignIn.expires = Date.now() + 60_000;
  await navigate(42, callback.replace("holdmymail.app", "example.org"));
  await navigate(42, callback.replace("extension-callback", "other"));
  await navigate(43, callback);
  await navigate(42, callback.replace("random", "wrong"));
  assert.equal(credentials.length, 0);
  assert.deepEqual(closed, []);
  await navigate(42, callback);
  await navigate(42, callback);
  assert.equal(credentials.length, 1);
  assert.equal(credentials[0].token, "token");
  assert.deepEqual(closed, [42]);
});

test("pin attempts are scoped to the current tab, URL and attempt ID", async () => {
  const events = {};
  const event = name => ({ addListener(fn) { events[name] = fn; } });
  const session = new Map();
  const url = "https://example.org/article";
  const popup = { id: "extension", url: "chrome-extension://extension/popup.html" };
  const windowsCreated = [];
  const chrome = {
    action: { openPopup: async () => { throw new Error("no popup"); } },
    tabs: {
      onUpdated: event("updated"), onRemoved: event("removed"), onActivated: event("activated"),
      get: async id => ({ id, url, status: "complete" }),
    },
    windows: {
      onFocusChanged: event("focus"),
      get: async () => ({}),
      create: async opts => { windowsCreated.push(opts); },
    },
    runtime: {
      id: popup.id, getURL: path => "chrome-extension://extension/" + path,
      onMessage: event("message"), onInstalled: event("installed"), onStartup: event("startup"),
    },
    storage: {
      onChanged: event("storage"),
      session: {
        get: async key =>
          key === null
            ? Object.fromEntries(session.entries())
            : { [key]: session.get(key) },
        set: async items => { for (const [key, value] of Object.entries(items)) session.set(key, value); },
        remove: async keys => {
          for (const key of Array.isArray(keys) ? keys : [keys]) session.delete(key);
        },
      },
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../background.js"), "utf8"), {
    chrome, URL, URLSearchParams, importScripts() {}, APP_BASE: "https://holdmymail.app",
    isCheckableUrl: value => value.startsWith("https://"),
  });
  const send = (message, sender) => new Promise(resolve => events.message(message, sender, resolve));
  const tab = { id: 4, url };
  const page = { id: popup.id, frameId: 0, tab, url };
  assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "one" }, popup), true);
  assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "two" }, popup), true);
  await send({ type: "CANCEL_PIN", attempt: "one" }, page);
  assert.equal(session.has("pin:4:one"), false);
  assert.equal(session.get("pin:4:two").attempt, "two");
  await send({ type: "CANCEL_PIN", attempt: "two" }, page);
  assert.equal(session.has("pin:4:two"), false);

  // tabs.onUpdated clears active pin sessions for the tab
  assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "nav" }, popup), true);
  events.updated(tab.id, { status: "loading" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(session.has("pin:4:nav"), false);

  // Concurrent RESUME_PIN_SAVE calls for the same attempt only resume once
  assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "resume" }, popup), true);
  const [r1, r2] = await Promise.all([
    send({ type: "RESUME_PIN_SAVE", attempt: "resume" }, page),
    send({ type: "RESUME_PIN_SAVE", attempt: "resume" }, page),
  ]);
  assert.equal(r1, true);
  assert.equal(r2, false);
  assert.equal(windowsCreated.length, 1);
  assert.equal(session.has("pin:4:resume"), false);

  // tabs.onRemoved clears remaining sessions
  await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "three" }, popup);
  events.removed(tab.id);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(session.has("pin:4:three"), false);
});

test("resumePinSave prefers chrome.action.openPopup and falls back with safe bounds", async () => {
  const url = "https://example.org/article";
  const popup = { id: "extension", url: "chrome-extension://extension/popup.html" };

  function loadHarness({ tabState, parentBounds, openPopupImpl }) {
    const events = {};
    const event = name => ({ addListener(fn) { events[name] = fn; } });
    const session = new Map();
    const openPopupCalls = [];
    const windowsCreated = [];
    const chrome = {
      action: {
        openPopup: async opts => {
          openPopupCalls.push({ ...opts });
          if (openPopupImpl) return openPopupImpl(opts);
        },
      },
      tabs: {
        onUpdated: event("updated"), onRemoved: event("removed"), onActivated: event("activated"),
        get: async id => ({ id, url, status: "complete", windowId: 9, active: true, ...tabState }),
      },
      windows: {
        onFocusChanged: event("focus"),
        get: async () => parentBounds,
        create: async opts => { windowsCreated.push({ ...opts }); },
      },
      runtime: {
        id: popup.id, getURL: p => "chrome-extension://extension/" + p,
        onMessage: event("message"), onInstalled: event("installed"), onStartup: event("startup"),
      },
      storage: {
        onChanged: event("storage"),
        session: {
          get: async key =>
            key === null
              ? Object.fromEntries(session.entries())
              : { [key]: session.get(key) },
          set: async items => { for (const [k, v] of Object.entries(items)) session.set(k, v); },
          remove: async keys => {
            for (const k of Array.isArray(keys) ? keys : [keys]) session.delete(k);
          },
        },
      },
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../background.js"), "utf8"), {
      chrome, URL, URLSearchParams, importScripts() {}, APP_BASE: "https://holdmymail.app",
      isCheckableUrl: value => value.startsWith("https://"),
    });
    const send = (message, sender) => new Promise(resolve => events.message(message, sender, resolve));
    return { send, openPopupCalls, windowsCreated };
  }

  // 1. Active tab + openPopup succeeds -> opens native toolbar popup, no standalone window
  {
    const { send, openPopupCalls, windowsCreated } = loadHarness({
      tabState: { active: true, windowId: 9 },
      parentBounds: { left: 0, top: 0, width: 1440, height: 900 },
    });
    const tab = { id: 4, url };
    const page = { id: popup.id, frameId: 0, tab, url };
    assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "a1" }, popup), true);
    assert.equal(await send({ type: "RESUME_PIN_SAVE", attempt: "a1" }, page), true);
    assert.deepEqual(openPopupCalls, [{ windowId: 9 }]);
    assert.equal(windowsCreated.length, 0);
  }

  // 2. openPopup rejects on maximized Windows browser -> standalone popup anchored top-right, full size
  {
    const { send, openPopupCalls, windowsCreated } = loadHarness({
      tabState: { active: true, windowId: 9 },
      parentBounds: { left: -8, top: -8, width: 1936, height: 1056 },
      openPopupImpl: async () => { throw new Error("Could not find an active browser window"); },
    });
    const tab = { id: 4, url };
    const page = { id: popup.id, frameId: 0, tab, url };
    assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "a2" }, popup), true);
    assert.equal(await send({ type: "RESUME_PIN_SAVE", attempt: "a2" }, page), true);
    assert.equal(openPopupCalls.length, 1);
    assert.equal(windowsCreated.length, 1);
    assert.deepEqual(windowsCreated[0], {
      url: "chrome-extension://extension/popup.html?sourceTab=4",
      type: "popup",
      focused: true,
      width: 380,
      height: 680,
      left: 1532,
      top: 72,
    });
  }

  // 3. openPopup rejects on a small parent window -> enforces minimum readable dimensions
  {
    const { send, windowsCreated } = loadHarness({
      tabState: { active: true, windowId: 9 },
      parentBounds: { left: 100, top: 100, width: 200, height: 200 },
      openPopupImpl: async () => { throw new Error("no popup"); },
    });
    const tab = { id: 4, url };
    const page = { id: popup.id, frameId: 0, tab, url };
    assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "a3" }, popup), true);
    assert.equal(await send({ type: "RESUME_PIN_SAVE", attempt: "a3" }, page), true);
    assert.equal(windowsCreated.length, 1);
    assert.equal(windowsCreated[0].width, 360);
    assert.equal(windowsCreated[0].height, 480);
  }

  // 4. Marked tab is no longer active -> skips openPopup and opens fallback bound to sourceTab
  {
    const { send, openPopupCalls, windowsCreated } = loadHarness({
      tabState: { active: false, windowId: 9 },
      parentBounds: { left: 0, top: 0, width: 1440, height: 900 },
    });
    const tab = { id: 4, url };
    const page = { id: popup.id, frameId: 0, tab, url };
    assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "a4" }, popup), true);
    assert.equal(await send({ type: "RESUME_PIN_SAVE", attempt: "a4" }, page), true);
    assert.equal(openPopupCalls.length, 0);
    assert.equal(windowsCreated.length, 1);
    assert.equal(windowsCreated[0].url, "chrome-extension://extension/popup.html?sourceTab=4");
  }

  // 5. Minimized parent window on Windows reports sentinel bounds (-32000) -> opens unbounded popup
  {
    const { send, windowsCreated } = loadHarness({
      tabState: { active: true, windowId: 9 },
      parentBounds: { state: "minimized", left: -32000, top: -32000, width: 160, height: 28 },
      openPopupImpl: async () => { throw new Error("window minimized"); },
    });
    const tab = { id: 4, url };
    const page = { id: popup.id, frameId: 0, tab, url };
    assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "a5" }, popup), true);
    assert.equal(await send({ type: "RESUME_PIN_SAVE", attempt: "a5" }, page), true);
    assert.equal(windowsCreated.length, 1);
    assert.deepEqual(windowsCreated[0], {
      url: "chrome-extension://extension/popup.html?sourceTab=4",
      type: "popup",
      focused: true,
      width: 380,
      height: 680,
    });
  }

  // 6. chrome.windows.get rejects -> opens unbounded popup
  {
    const { send, windowsCreated } = loadHarness({
      tabState: { active: true, windowId: 9 },
      parentBounds: Promise.reject(new Error("No window")),
      openPopupImpl: async () => { throw new Error("no popup"); },
    });
    const tab = { id: 4, url };
    const page = { id: popup.id, frameId: 0, tab, url };
    assert.equal(await send({ type: "START_PIN_SESSION", tabId: tab.id, url, attempt: "a6" }, popup), true);
    assert.equal(await send({ type: "RESUME_PIN_SAVE", attempt: "a6" }, page), true);
    assert.equal(windowsCreated.length, 1);
    assert.deepEqual(windowsCreated[0], {
      url: "chrome-extension://extension/popup.html?sourceTab=4",
      type: "popup",
      focused: true,
      width: 380,
      height: 680,
    });
  }
});

test("shared.js updateSavedUrlsCache adds, deduplicates, and removes normalized URLs", async () => {
  const store = {};
  const shared = require("../shared.js");
  const prevChrome = globalThis.chrome;
  globalThis.chrome = {
    storage: {
      local: {
        get: async (keys) => {
          const out = {};
          for (const k of Array.isArray(keys) ? keys : [keys]) {
            if (k in store) out[k] = store[k];
          }
          return out;
        },
        set: async (items) => {
          Object.assign(store, items);
        },
        remove: async (keys) => {
          for (const k of Array.isArray(keys) ? keys : [keys]) delete store[k];
        },
      },
    },
  };
  try {
    await shared.setSavedUrlsCache(["https://example.com/a/", "https://example.com/a#section"]);
    assert.deepEqual((await shared.getSavedUrlsCache()).urls, ["https://example.com/a"]);

    await shared.addSavedUrlToCache("https://example.com/b/#|hml-pin=abc");
    assert.deepEqual((await shared.getSavedUrlsCache()).urls, [
      "https://example.com/b",
      "https://example.com/a",
    ]);

    await shared.removeSavedUrlFromCache("https://example.com/a/");
    assert.deepEqual((await shared.getSavedUrlsCache()).urls, ["https://example.com/b"]);
  } finally {
    globalThis.chrome = prevChrome;
  }
});

test("CAPTURE_TAB_SCREENSHOT captures active stable tab and reports discriminated errors", async () => {
  const events = {};
  const event = name => ({ addListener(fn) { events[name] = fn; } });
  const url = "https://example.org/article";
  const popup = { id: "extension", url: "chrome-extension://extension/popup.html" };
  const page = { id: "extension", frameId: 0, tab: { id: 7, url }, url };

  let currentTab = { id: 7, windowId: 3, url, status: "complete", active: true };
  let afterCaptureTab = null;
  let onCaptureHook = null;
  let blobSize = 128;
  const captureCalls = [];

  class MockOffscreenCanvas {
    constructor(width, height) {
      this.width = width;
      this.height = height;
    }
    getContext() {
      return { drawImage() {} };
    }
    async convertToBlob() {
      return { size: blobSize, type: "image/jpeg" };
    }
  }

  class MockFileReader {
    readAsDataURL() {
      this.result = "data:image/jpeg;base64,/9j/test";
      this.onload();
    }
  }

  const chrome = {
    tabs: {
      onUpdated: event("updated"),
      onRemoved: event("removed"),
      onActivated: event("activated"),
      get: async id => {
        if (id !== 7) throw new Error("not found");
        return currentTab;
      },
      captureVisibleTab: async (windowId, opts) => {
        captureCalls.push({ windowId, opts: { ...opts } });
        if (onCaptureHook) onCaptureHook();
        if (afterCaptureTab) currentTab = afterCaptureTab;
        return "data:image/jpeg;base64,/9j/raw";
      },
    },
    windows: {
      WINDOW_ID_NONE: -1,
      onFocusChanged: event("focus"),
    },
    runtime: {
      id: popup.id,
      getURL: p => "chrome-extension://extension/" + p,
      onMessage: event("message"),
      onInstalled: event("installed"),
      onStartup: event("startup"),
    },
    storage: { onChanged: event("storage") },
  };

  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../background.js"), "utf8"), {
    chrome,
    URL,
    URLSearchParams,
    OffscreenCanvas: MockOffscreenCanvas,
    FileReader: MockFileReader,
    fetch: async () => ({ blob: async () => ({}) }),
    createImageBitmap: async () => ({ width: 1200, height: 800, close() {} }),
    importScripts() {},
    APP_BASE: "https://holdmymail.app",
    isCheckableUrl: value => typeof value === "string" && value.startsWith("https://"),
  });

  const send = (message, sender) =>
    new Promise(resolve => {
      const handled = events.message(message, sender, value =>
        resolve(value && typeof value === "object" ? { ...value } : value),
      );
      if (!handled) resolve(undefined);
    });

  // Non-popup sender is ignored
  assert.equal(await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, page), undefined);
  assert.equal(captureCalls.length, 0);

  // Valid popup request captures and compresses the active tab
  assert.deepEqual(
    await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, popup),
    { ok: true, screenshot: "data:image/jpeg;base64,/9j/test" },
  );
  assert.deepEqual(captureCalls, [{ windowId: 3, opts: { format: "jpeg", quality: 80 } }]);

  // Loading tab before capture returns reason: "loading"
  currentTab = { id: 7, windowId: 3, url, status: "loading", active: true };
  assert.deepEqual(
    await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, popup),
    { ok: false, reason: "loading" },
  );

  // URL mismatch before capture returns reason: "url-mismatch"
  currentTab = { id: 7, windowId: 3, url: "https://example.org/different", status: "complete", active: true };
  assert.deepEqual(
    await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, popup),
    { ok: false, reason: "url-mismatch" },
  );

  // Inactive tab returns reason: "capture-failed"
  currentTab = { id: 7, windowId: 3, url, status: "complete", active: false };
  assert.deepEqual(
    await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, popup),
    { ok: false, reason: "capture-failed" },
  );

  // Navigation during capture returns reason: "url-mismatch"
  currentTab = { id: 7, windowId: 3, url, status: "complete", active: true };
  afterCaptureTab = { id: 7, windowId: 3, url: "https://example.org/other", status: "complete", active: true };
  assert.deepEqual(
    await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, popup),
    { ok: false, reason: "url-mismatch" },
  );

  // Window change during capture returns reason: "capture-failed"
  currentTab = { id: 7, windowId: 3, url, status: "complete", active: true };
  afterCaptureTab = { id: 7, windowId: 99, url, status: "complete", active: true };
  assert.deepEqual(
    await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, popup),
    { ok: false, reason: "capture-failed" },
  );

  // Tab activation race during capture returns reason: "capture-failed"
  currentTab = { id: 7, windowId: 3, url, status: "complete", active: true };
  afterCaptureTab = null;
  onCaptureHook = () => events.activated({ tabId: 99 });
  assert.deepEqual(
    await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, popup),
    { ok: false, reason: "capture-failed" },
  );
  onCaptureHook = null;

  // Oversized screenshot after compression returns reason: "too-large"
  currentTab = { id: 7, windowId: 3, url, status: "complete", active: true };
  blobSize = 900_000;
  assert.deepEqual(
    await send({ type: "CAPTURE_TAB_SCREENSHOT", tabId: 7, url }, popup),
    { ok: false, reason: "too-large" },
  );
});

test("collectPageImages handles data-src fallback, size filtering, dedup, and single Default badge", () => {
  const popupSource = fs.readFileSync(path.join(__dirname, "../popup.js"), "utf8");
  const start = popupSource.indexOf("function collectPageImages()");
  assert.notEqual(start, -1, "collectPageImages should exist in popup.js");
  const end = popupSource.indexOf("\nlinkUrl.addEventListener(", start);
  assert.notEqual(end, -1, "collectPageImages end marker should exist in popup.js");
  const fnSource = popupSource.slice(start, end);

  const ogImageMetas = [
    { getAttribute: () => "https://cdn.example.org/og-first.jpg" },
    { getAttribute: () => "https://cdn.example.org/og-winning.jpg" },
  ];
  const allMetas = [
    ...ogImageMetas,
    { getAttribute: () => "https://cdn.example.org/twitter-card.jpg" },
  ];

  function makeImg({ currentSrc = "", src = "", dataSrc, complete = true, naturalWidth = 0, naturalHeight = 0, rectWidth = 0, rectHeight = 0, alt = "", style = {} }) {
    return {
      currentSrc,
      getAttribute: attr => (attr === "src" ? src : null),
      dataset: dataSrc ? { src: dataSrc } : {},
      complete,
      naturalWidth,
      naturalHeight,
      getBoundingClientRect: () => ({ width: rectWidth, height: rectHeight }),
      alt,
      _style: { display: "block", visibility: "visible", opacity: "1", ...style },
    };
  }

  const imgs = [
    // data: placeholder src with valid data-src should fall back to data-src and use rect dimensions
    makeImg({
      currentSrc: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
      src: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
      dataSrc: "/lazy-hero.jpg",
      naturalWidth: 1,
      naturalHeight: 1,
      rectWidth: 400,
      rectHeight: 300,
      alt: "Lazy hero",
    }),
    // Too small (area < 4096) -> filtered out
    makeImg({
      currentSrc: "https://cdn.example.org/tiny.png",
      naturalWidth: 40,
      naturalHeight: 40,
    }),
    // Narrow strip (min dimension < 32) -> filtered out
    makeImg({
      currentSrc: "https://cdn.example.org/strip.png",
      naturalWidth: 500,
      naturalHeight: 20,
    }),
    // Duplicate URL: keeps larger area and non-empty alt
    makeImg({
      currentSrc: "https://cdn.example.org/dup.jpg",
      naturalWidth: 200,
      naturalHeight: 200,
      alt: "",
    }),
    makeImg({
      currentSrc: "https://cdn.example.org/dup.jpg",
      naturalWidth: 800,
      naturalHeight: 600,
      alt: "High-res duplicate",
    }),
    // Hidden element -> filtered out
    makeImg({
      currentSrc: "https://cdn.example.org/hidden.jpg",
      naturalWidth: 600,
      naturalHeight: 400,
      style: { display: "none" },
    }),
  ];

  const sandbox = {
    URL,
    location: { href: "https://example.org/post" },
    document: {
      baseURI: "https://example.org/post",
      querySelectorAll(selector) {
        if (selector === 'meta[property="og:image"], meta[name="og:image"]') return ogImageMetas;
        if (selector.includes('meta[name="twitter:image"]')) return allMetas;
        if (selector === "img") return imgs;
        return [];
      },
    },
    getComputedStyle: el => el._style,
  };

  const collectPageImages = vm.runInNewContext(`(${fnSource})`, sandbox);
  const results = collectPageImages().map(item => ({ ...item }));

  // Only the single winning og:image gets isDefault: true
  const defaults = results.filter(item => item.isDefault);
  assert.equal(defaults.length, 1);
  assert.equal(defaults[0].url, "https://cdn.example.org/og-winning.jpg");
  assert.equal(results[0].url, "https://cdn.example.org/og-winning.jpg");

  // twitter:image and earlier og:image are included but not marked default
  const twitter = results.find(item => item.url === "https://cdn.example.org/twitter-card.jpg");
  assert.ok(twitter);
  assert.equal(twitter.isDefault, false);
  const firstOg = results.find(item => item.url === "https://cdn.example.org/og-first.jpg");
  assert.ok(firstOg);
  assert.equal(firstOg.isDefault, false);

  // Lazy image fell back to data-src and used rect dimensions
  const lazy = results.find(item => item.url === "https://example.org/lazy-hero.jpg");
  assert.deepEqual(lazy, {
    url: "https://example.org/lazy-hero.jpg",
    alt: "Lazy hero",
    width: 400,
    height: 300,
    isDefault: false,
  });

  // Duplicate URL deduplicated with max dimensions and preserved alt
  const dups = results.filter(item => item.url === "https://cdn.example.org/dup.jpg");
  assert.equal(dups.length, 1);
  assert.deepEqual(dups[0], {
    url: "https://cdn.example.org/dup.jpg",
    alt: "High-res duplicate",
    width: 800,
    height: 600,
    isDefault: false,
  });

  // Small, narrow, and hidden images are excluded
  assert.equal(results.some(item => item.url.includes("tiny.png")), false);
  assert.equal(results.some(item => item.url.includes("strip.png")), false);
  assert.equal(results.some(item => item.url.includes("hidden.jpg")), false);
});
