/** @file popup.js – Hold My Link Chrome Extension */

// ── DOM refs ──
const loginView = document.getElementById("login-view");
const saveView = document.getElementById("save-view");
const loginBtn = document.getElementById("login-btn");
const loginError = document.getElementById("login-error");
const logoutBtn = document.getElementById("logout-btn");
const saveForm = document.getElementById("save-form");
const saveBtn = document.getElementById("save-btn");
const statusBanner = document.getElementById("status-banner");
const linkUrl = document.getElementById("link-url");
const linkTitle = document.getElementById("link-title");
const linkDescription = document.getElementById("link-description");
const linkTags = document.getElementById("link-tags");

const tagOptions = document.getElementById("tag-options");
const tagUsage = new Map();

function countTags(names) {
  const unique = new Map();
  for (const name of names) {
    const trimmed = name?.trim();
    if (trimmed) unique.set(trimmed.toLowerCase(), trimmed);
  }
  for (const [key, name] of unique) {
    const entry = tagUsage.get(key) ?? { name, count: 0 };
    entry.count++;
    tagUsage.set(key, entry);
  }
}

function renderTagOptions() {
  const value = linkTags.value;
  const caret = linkTags.selectionStart ?? value.length;
  const start = value.slice(0, caret).lastIndexOf(",") + 1;
  const comma = value.indexOf(",", caret);
  const end = comma < 0 ? value.length : comma;
  const prefix = value.slice(start, end).trim().toLowerCase();
  const otherTags = new Set((value.slice(0, start) + value.slice(end))
    .toLowerCase().split(",").map(tag => tag.trim()));
  const matches = [...tagUsage.entries()]
    .filter(([key]) => key.startsWith(prefix) && !otherTags.has(key))
    .sort(([, a], [, b]) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 4);

  tagOptions.replaceChildren();
  if (!matches.length) return;
  const label = document.createElement("span");
  label.className = "hint";
  label.textContent = prefix ? "Matching tags" : "Frequently used";
  tagOptions.append(label);
  for (const [, { name }] of matches) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.addEventListener("click", () => {
      const before = value.slice(0, start) + (start ? " " : "");
      const after = comma < 0 ? ", " : value.slice(end);
      linkTags.value = before + name + after;
      const next = before.length + name.length + (after.match(/^,\s*/)?.[0].length ?? 0);
      linkTags.focus();
      linkTags.setSelectionRange(next, next);
      renderTagOptions();
    });
    tagOptions.append(button);
  }
}

for (const event of ["input", "click", "keyup"]) {
  linkTags.addEventListener(event, renderTagOptions);
}
linkTags.addEventListener("keydown", event => {
  if (event.key === "ArrowDown" && tagOptions.querySelector("button")) {
    event.preventDefault();
    tagOptions.querySelector("button").focus();
  }
});

const savedStatus = document.getElementById("saved-status");
const savedUrls = new Set();
let lookupState = "loading";

function renderSavedStatus() {
  const url = linkUrl.value;
  if (!isCheckableUrl(url)) savedStatus.textContent = "";
  else if (savedUrls.has(normalizeUrl(url))) savedStatus.textContent = "Already saved";
  else if (lookupState === "ready") savedStatus.textContent = "Not saved yet";
  else if (lookupState === "loading") savedStatus.textContent = "Checking…";
  else savedStatus.textContent = "Couldn't check saved status";
}

const pinBtn = document.getElementById("pin-btn");
const pinHint = document.getElementById("pin-hint");
const pinPreview = document.getElementById("pin-preview");
if (new URLSearchParams(location.search).has("sourceTab")) {
  document.documentElement.classList.add("save-window");
}
const pinHelp = pinHint.textContent;
const feedVisibility = document.getElementById("feed-visibility");
let defaultFeedHidden = true;
let hideFromFeed = defaultFeedHidden;

function setFeedHidden(hidden) {
  hideFromFeed = hidden;
  feedVisibility.setAttribute("aria-pressed", String(!hidden));
  document.getElementById("feed-state").textContent = hidden ? "Hidden from public feed" : "Visible on public feed";
  feedVisibility.title = hidden ? "Show on public feed" : "Hide from public feed";
}

feedVisibility.addEventListener("click", () => setFeedHidden(!hideFromFeed));

let activeTabId;
let originalUrl;
let pinScreenshot;

function resetPin() {
  originalUrl = undefined;
  pinScreenshot = undefined;
  pinPreview.removeAttribute("src");
  pinPreview.classList.add("hidden");
  pinBtn.textContent = "Add marking";
  pinHint.textContent = pinHelp;
}

linkUrl.addEventListener("input", () => {
  if (originalUrl !== undefined) clearPagePin();
  resetPin();
  renderSavedStatus();
});

function runInTab(func, args = []) {
  return chrome.scripting.executeScript({ target: {tabId: activeTabId}, func, args });
}

function clearPagePin({ ignoreError = true } = {}) {
  if (activeTabId == null) return Promise.resolve();
  const promise = runInTab(() => globalThis.hmlPagePin?.clear());
  return ignoreError ? promise.catch(() => {}) : promise;
}

async function handleAuthError(err) {
  if (!isAuthError(err)) return false;
  await clearAuth();
  showLogin();
  return true;
}

pinBtn.addEventListener("click", async () => {
  pinBtn.disabled = true;
  const attempt = crypto.randomUUID();
  let pickerStarted = false;
  try {
    if (originalUrl !== undefined) {
      await clearPagePin({ ignoreError: false });
      linkUrl.value = originalUrl;
      resetPin();
      renderSavedStatus();
      return;
    }
    const url = linkUrl.value.trim();
    if (!isCheckableUrl(url)) throw new Error();
    const started = await chrome.runtime.sendMessage({
      type: "START_PIN_SESSION",
      attempt, url,
      tabId: activeTabId,
    });
    if (!started) throw new Error("Page changed");
    await chrome.scripting.executeScript({target: {tabId: activeTabId}, files: ["page-pin.js"]});
    const [frame] = await runInTab(fields => globalThis.hmlPagePin.start(fields), [{
      attempt, url, title: linkTitle.value, description: linkDescription.value, tags: linkTags.value, hidden: hideFromFeed,
    }]);
    if (!frame?.result) {
      pinHint.textContent = "Use the current page’s URL to add a marking.";
      return;
    }
    pickerStarted = true;
    window.close();
  } catch {
    pinHint.textContent = "Chrome couldn’t start marking on this page.";
  } finally {
    if (!pickerStarted) await chrome.runtime.sendMessage({ type: "CANCEL_PIN", tabId: activeTabId, attempt }).catch(() => {});
    pinBtn.disabled = false;
  }
});

// ── View toggling ──

let authViewSeq = 0;

function showLogin() {
  authViewSeq++;
  loginView.classList.remove("hidden");
  saveView.classList.add("hidden");
  loginError.textContent = "";
  savedUrls.clear();
  tagUsage.clear();
  lookupState = "loading";
  resetPin();
}

async function showSave({ token, userId }) {
  const seq = ++authViewSeq;
  loginView.classList.add("hidden");
  try {
    const user = await apiRequest(`/auth/${encodeURIComponent(userId)}`, { token });
    if (seq !== authViewSeq) return;
    defaultFeedHidden = user.newLinksPublic === false;
  } catch (err) {
    if (seq !== authViewSeq) return;
    if (await handleAuthError(err)) return;
    defaultFeedHidden = true;
  }
  setFeedHidden(defaultFeedHidden);
  hideBanner();
  const cached = await getSavedUrlsCache().catch(() => ({ urls: [], syncedAt: 0 }));
  if (seq !== authViewSeq) return;
  savedUrls.clear();
  for (const url of cached.urls) savedUrls.add(url);
  await prefillFromActiveTab();
  if (seq !== authViewSeq) return;
  saveView.classList.remove("hidden");
  renderSavedStatus();
  try {
    const links = await apiRequest("/link", { token });
    if (seq !== authViewSeq) return;
    savedUrls.clear();
    tagUsage.clear();
    const urls = [];
    for (const link of links) {
      if (link.url) {
        savedUrls.add(normalizeUrl(link.url));
        urls.push(link.url);
      }
      countTags((link.tags ?? []).map(tag => typeof tag === "string" ? tag : tag.name));
    }
    await setSavedUrlsCache(urls).catch(() => {});
    if (seq !== authViewSeq) return;
    renderTagOptions();
    lookupState = "ready";
  } catch (err) {
    if (seq !== authViewSeq) return;
    if (await handleAuthError(err)) return;
    try {
      const urls = await fetchSavedUrls(token);
      if (seq !== authViewSeq) return;
      savedUrls.clear();
      for (const url of urls) savedUrls.add(normalizeUrl(url));
      await setSavedUrlsCache(urls).catch(() => {});
      if (seq !== authViewSeq) return;
      lookupState = "ready";
    } catch (fallbackErr) {
      if (seq !== authViewSeq) return;
      if (await handleAuthError(fallbackErr)) return;
      lookupState = "failed";
    }
  }
  if (seq !== authViewSeq) return;
  renderSavedStatus();
}

function showBanner(message, type = "success") {
  statusBanner.textContent = message;
  statusBanner.className = `banner ${type}`;
  statusBanner.classList.remove("hidden");
}

function hideBanner() {
  statusBanner.classList.add("hidden");
  statusBanner.className = "banner hidden";
}

// ── Prefill URL & title from the active tab ──

async function prefillFromActiveTab() {
  const sourceTab = new URLSearchParams(location.search).get("sourceTab");
  try {
    const tab = sourceTab
      ? await chrome.tabs.get(Number(sourceTab))
      : (await chrome.tabs.query({active: true, currentWindow: true}))[0];
    if (tab) {
      activeTabId = tab.id;
      linkUrl.value = tab.url || "";
      linkTitle.value = tab.title || "";
      if (!isCheckableUrl(tab.url)) {
        if (sourceTab) throw new Error("Source page changed");
        return;
      }
      const [frame] = await runInTab(() => globalThis.hmlPagePin?.read() ?? null);
      const draft = frame?.result;
      if (sourceTab && !draft?.pinnedUrl) throw new Error("Pin draft unavailable");
      if (draft) {
        linkTitle.value = draft.title;
        linkDescription.value = draft.description;
        linkTags.value = draft.tags;
        if (typeof draft.hidden === "boolean") setFeedHidden(draft.hidden);
        if (draft.pinnedUrl) {
          originalUrl = draft.url;
          pinScreenshot =
            typeof draft.screenshot === "string" &&
            draft.screenshot.startsWith("data:image/jpeg;base64,")
              ? draft.screenshot
              : undefined;
          if (pinScreenshot) {
            pinPreview.src = pinScreenshot;
            pinPreview.classList.remove("hidden");
          }
          linkUrl.value = draft.pinnedUrl;
          pinBtn.textContent = "Remove marking";
          pinHint.textContent = pinScreenshot ? "Marking and screenshot ready to save." : "Screenshot failed. Remove the marking and place it again.";
        }
      }
    }
  } catch {
    if (sourceTab) {
      saveBtn.disabled = true;
      pinBtn.disabled = true;
      showBanner("The marked page changed or closed. Add a new marking to continue.", "error");
    }
  }
}

// ── Login via new tab ──

loginBtn.addEventListener("click", async () => {
  loginBtn.disabled = true;
  const opened = await chrome.runtime.sendMessage({ type: "START_SIGN_IN" }).catch(() => false);
  if (opened) window.close();
  else {
    loginError.textContent = "Couldn’t open sign-in. Try again.";
    loginBtn.disabled = false;
  }
});

// ── Logout ──

logoutBtn.addEventListener("click", async () => {
  // Revoke the extension's independent server token (the web app uses its own token)
  const auth = await getAuth();
  if (auth?.token) {
    await apiRequest("/auth/logout", { method: "POST", token: auth.token }).catch(() => {});
  }
  await clearPagePin();
  await clearAuth();
  showLogin();
});

// ── Save link ──

saveForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideBanner();
  saveBtn.disabled = true;
  saveBtn.textContent = "Saving…";
  feedVisibility.disabled = true;

  try {
    const auth = await getAuth();
    if (!auth) {
      showLogin();
      return;
    }

    const tags = linkTags.value
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const url = linkUrl.value.trim();
    if (!isCheckableUrl(url)) throw new Error("Enter an HTTP or HTTPS page URL.");
    if (originalUrl && !pinScreenshot) throw new Error("Add the marking again to capture its screenshot.");
    const savePath = hideFromFeed ? "/link/hidden" : originalUrl ? "/link/pinned" : "/link";
    const saved = await apiRequest(savePath, {
      method: "POST",
      token: auth.token,
      body: {
        url,
        hidden: hideFromFeed,
        screenshot: originalUrl ? pinScreenshot : undefined,
        title: linkTitle.value.trim() || undefined,
        description: linkDescription.value.trim() || undefined,
        tags,
      },
    });
    if (!saved?._id) {
      throw new Error("The server didn’t confirm the save. Check your saved links before retrying.");
    }
    await clearPagePin();
    await chrome.runtime
      .sendMessage({
        type: "LINK_STATUS_CHANGED",
        tabId: activeTabId,
        url,
        saved: true,
      })
      .catch(() => {});
    window.close();
  } catch (err) {
    if (await handleAuthError(err)) return;
    if (hideFromFeed && err.status === 404) {
      showBanner("This server does not support saving hidden links yet. Your draft is still open.", "error");
    } else if (originalUrl && err.status === 404) {
      showBanner("Pinned saves are unavailable on this server (HTTP 404). Your marking and screenshot are still in this draft.", "error");
    } else {
      showBanner(err.message || "Failed to save — check your connection", "error");
    }
  } finally {
    feedVisibility.disabled = false;
    saveBtn.disabled = false;
    saveBtn.textContent = "Save Link";
  }
});

// ── Init ──

(async () => {
  const auth = await getAuth();
  if (auth) {
    await showSave(auth);
  } else {
    showLogin();
  }
})();
