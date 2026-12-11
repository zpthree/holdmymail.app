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
const linkAffiliate = document.getElementById("link-affiliate");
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
const screenshotBtn = document.getElementById("screenshot-btn");
const pinHint = document.getElementById("pin-hint");
const pinPreview = document.getElementById("pin-preview");
const imageField = document.getElementById("image-field");
const imagePickerToggle = document.getElementById("image-picker-toggle");
const imageClearBtn = document.getElementById("image-clear-btn");
const selectedImageCard = document.getElementById("selected-image-card");
const selectedImagePreview = document.getElementById("selected-image-preview");
const imagePicker = document.getElementById("image-picker");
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
let pageImages = [];
let selectedOgImage;
let imagePickerRendered = false;

function isValidScreenshotDataUrl(value) {
  return typeof value === "string" && value.startsWith("data:image/jpeg;base64,");
}

function renderPinState() {
  if (originalUrl !== undefined) {
    pinBtn.textContent = "Remove marking";
    screenshotBtn.classList.add("hidden");
    pinPreview.alt = "Screenshot of the marked page";
    if (pinScreenshot) {
      pinPreview.src = pinScreenshot;
      pinPreview.classList.remove("hidden");
      pinHint.textContent = "Marking and screenshot ready to save.";
    } else {
      pinPreview.removeAttribute("src");
      pinPreview.classList.add("hidden");
      pinHint.textContent = "Screenshot failed. Remove the marking and place it again.";
    }
    return;
  }

  screenshotBtn.classList.remove("hidden");
  pinBtn.textContent = "Add marking";
  if (pinScreenshot) {
    screenshotBtn.textContent = "Remove screenshot";
    pinPreview.alt = "Screenshot of the page";
    pinPreview.src = pinScreenshot;
    pinPreview.classList.remove("hidden");
    pinHint.textContent = "Screenshot ready to save.";
  } else {
    screenshotBtn.textContent = "Take screenshot";
    pinPreview.removeAttribute("src");
    pinPreview.classList.add("hidden");
    pinHint.textContent = pinHelp;
  }
}

function resetPin() {
  originalUrl = undefined;
  pinScreenshot = undefined;
  renderPinState();
}

function resetPageImages() {
  pageImages = [];
  selectedOgImage = undefined;
  imagePickerRendered = false;
  imagePicker.replaceChildren();
  imagePicker.classList.add("hidden");
  imagePickerToggle.setAttribute("aria-expanded", "false");
  selectedImagePreview.removeAttribute("src");
  selectedImageCard.classList.add("hidden");
  imageClearBtn.classList.add("hidden");
  imageField.classList.add("hidden");
}

function renderSelectedImage() {
  if (selectedOgImage) {
    selectedImagePreview.src = selectedOgImage;
    selectedImageCard.classList.remove("hidden");
    imageClearBtn.classList.remove("hidden");
  } else {
    selectedImagePreview.removeAttribute("src");
    selectedImageCard.classList.add("hidden");
    imageClearBtn.classList.add("hidden");
  }

  const isOpen = !imagePicker.classList.contains("hidden");
  imagePickerToggle.setAttribute("aria-expanded", String(isOpen));
  if (pageImages.length === 0) {
    imagePickerToggle.classList.add("hidden");
  } else {
    imagePickerToggle.classList.remove("hidden");
    imagePickerToggle.textContent = isOpen
      ? "Hide images"
      : selectedOgImage
        ? "Change image"
        : `Choose from page (${pageImages.length})`;
  }

  for (const btn of imagePicker.querySelectorAll(".image-option")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.url === selectedOgImage));
  }

  imageField.classList.toggle("hidden", pageImages.length === 0 && !selectedOgImage);
}

function renderImagePickerGrid() {
  imagePicker.replaceChildren();
  for (const [index, item] of pageImages.entries()) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "image-option";
    btn.dataset.url = item.url;
    btn.setAttribute("aria-pressed", String(item.url === selectedOgImage));
    btn.title = item.alt || item.url;

    const img = document.createElement("img");
    img.src = item.url;
    img.alt = item.alt || `Page image ${index + 1}`;
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => {
      btn.remove();
      pageImages = pageImages.filter((entry) => entry.url !== item.url);
      if (selectedOgImage === item.url) selectedOgImage = undefined;
      if (pageImages.length === 0) imagePicker.classList.add("hidden");
      renderSelectedImage();
    });
    btn.append(img);

    if (item.isDefault) {
      const badge = document.createElement("span");
      badge.className = "image-option-badge";
      badge.textContent = "Default";
      btn.append(badge);
    }

    btn.addEventListener("click", () => {
      selectedOgImage = selectedOgImage === item.url ? undefined : item.url;
      imagePicker.classList.add("hidden");
      renderSelectedImage();
      imagePickerToggle.focus();
    });
    imagePicker.append(btn);
  }
  imagePickerRendered = true;
}

selectedImagePreview.addEventListener("error", () => {
  if (!selectedOgImage) return;
  selectedOgImage = undefined;
  renderSelectedImage();
});

imagePickerToggle.addEventListener("click", () => {
  if (imagePicker.classList.contains("hidden")) {
    if (!imagePickerRendered) renderImagePickerGrid();
    imagePicker.classList.remove("hidden");
  } else {
    imagePicker.classList.add("hidden");
  }
  renderSelectedImage();
});

imageClearBtn.addEventListener("click", () => {
  selectedOgImage = undefined;
  renderSelectedImage();
});

function collectPageImages() {
  const candidates = new Map();
  const baseUri = document.baseURI || location.href;

  function normalizeImageUrl(raw) {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed, baseUri);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      if (parsed.username || parsed.password) return null;
      const href = parsed.href;
      return href.length <= 2048 ? href : null;
    } catch {
      return null;
    }
  }

  let defaultImageUrl = null;
  for (const meta of document.querySelectorAll(
    'meta[property="og:image"], meta[name="og:image"]',
  )) {
    const url = normalizeImageUrl(meta.getAttribute("content"));
    if (url) defaultImageUrl = url;
  }

  for (const meta of document.querySelectorAll(
    'meta[property="og:image"], meta[name="og:image"], meta[property="og:image:url"], meta[name="twitter:image"], meta[property="twitter:image"]',
  )) {
    const url = normalizeImageUrl(meta.getAttribute("content"));
    if (url && !candidates.has(url)) {
      candidates.set(url, {
        url,
        alt: "",
        width: 0,
        height: 0,
        area: 0,
        isMeta: true,
        isDefault: url === defaultImageUrl,
      });
    }
  }

  for (const img of document.querySelectorAll("img")) {
    const loadedUrl =
      normalizeImageUrl(img.currentSrc) || normalizeImageUrl(img.getAttribute("src"));
    if (loadedUrl && img.complete && img.naturalWidth === 0) continue;
    const url = loadedUrl || normalizeImageUrl(img.dataset?.src);
    if (!url) continue;

    const rect = img.getBoundingClientRect();
    const width = Math.round(loadedUrl ? img.naturalWidth || rect.width || 0 : rect.width || 0);
    const height = Math.round(loadedUrl ? img.naturalHeight || rect.height || 0 : rect.height || 0);
    if (Math.min(width, height) < 32 || width * height < 4096) {
      continue;
    }

    const style = getComputedStyle(img);
    if (style.display === "none" || style.visibility === "hidden" || Number.parseFloat(style.opacity) === 0) {
      continue;
    }

    const area = width * height;
    const alt = (img.alt || "").trim().slice(0, 120);
    const existing = candidates.get(url);
    if (existing) {
      if (area > existing.area) {
        existing.width = width;
        existing.height = height;
        existing.area = area;
      }
      if (!existing.alt && alt) existing.alt = alt;
    } else {
      candidates.set(url, { url, alt, width, height, area, isMeta: false, isDefault: false });
    }
  }

  return [...candidates.values()]
    .sort(
      (a, b) =>
        Number(b.isDefault) - Number(a.isDefault) ||
        Number(b.isMeta) - Number(a.isMeta) ||
        b.area - a.area,
    )
    .slice(0, 24)
    .map(({ url, alt, width, height, isDefault }) => ({ url, alt, width, height, isDefault }));
}

linkUrl.addEventListener("input", () => {
  if (originalUrl !== undefined) clearPagePin();
  resetPin();
  resetPageImages();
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
  screenshotBtn.disabled = true;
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
      attempt,
      url,
      title: linkTitle.value,
      description: linkDescription.value,
      tags: linkTags.value,
      hidden: hideFromFeed,
      affiliate: linkAffiliate.checked,
      ogImage: selectedOgImage,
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
    screenshotBtn.disabled = false;
  }
});

screenshotBtn.addEventListener("click", async () => {
  if (originalUrl === undefined && pinScreenshot) {
    pinScreenshot = undefined;
    renderPinState();
    return;
  }
  const seq = authViewSeq;
  const url = linkUrl.value.trim();
  screenshotBtn.disabled = true;
  pinBtn.disabled = true;
  try {
    if (!isCheckableUrl(url) || activeTabId == null) {
      pinHint.textContent = "Use the current page’s URL to take a screenshot.";
      return;
    }
    const captured = await chrome.runtime.sendMessage({
      type: "CAPTURE_TAB_SCREENSHOT",
      tabId: activeTabId,
      url,
    });
    if (seq !== authViewSeq || linkUrl.value.trim() !== url || originalUrl !== undefined) {
      return;
    }
    if (!captured?.ok || !isValidScreenshotDataUrl(captured.screenshot)) {
      const messages = {
        "url-mismatch": "Use the current page’s URL to take a screenshot.",
        loading: "Wait for the page to finish loading before taking a screenshot.",
        "too-large": "This screenshot is too large to save.",
        "capture-failed": "Chrome couldn’t take a screenshot on this page.",
      };
      pinHint.textContent =
        messages[captured?.reason] || "Chrome couldn’t take a screenshot on this page.";
      return;
    }
    pinScreenshot = captured.screenshot;
    renderPinState();
  } catch {
    if (seq !== authViewSeq || linkUrl.value.trim() !== url || originalUrl !== undefined) {
      return;
    }
    pinHint.textContent = "Chrome couldn’t take a screenshot on this page.";
  } finally {
    screenshotBtn.disabled = false;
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
  resetPageImages();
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
      resetPageImages();
      if (draft) {
        linkTitle.value = draft.title;
        linkDescription.value = draft.description;
        linkTags.value = draft.tags;
        linkAffiliate.checked = Boolean(draft.affiliate);
        if (typeof draft.hidden === "boolean") setFeedHidden(draft.hidden);
        if (typeof draft.ogImage === "string" && isCheckableUrl(draft.ogImage)) {
          selectedOgImage = draft.ogImage;
        }
        if (draft.pinnedUrl) {
          originalUrl = draft.url;
          pinScreenshot = isValidScreenshotDataUrl(draft.screenshot)
            ? draft.screenshot
            : undefined;
          linkUrl.value = draft.pinnedUrl;
          renderPinState();
        }
      }
      try {
        const [imgFrame] = await runInTab(collectPageImages);
        if (Array.isArray(imgFrame?.result)) {
          pageImages = imgFrame.result;
        }
      } catch {
        // Ignore image discovery errors on restricted pages
      }
      renderSelectedImage();
    }
  } catch {
    if (sourceTab) {
      saveBtn.disabled = true;
      pinBtn.disabled = true;
      screenshotBtn.disabled = true;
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
  linkAffiliate.disabled = true;
  pinBtn.disabled = true;
  screenshotBtn.disabled = true;
  imagePickerToggle.disabled = true;
  imageClearBtn.disabled = true;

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
        affiliate: linkAffiliate.checked || undefined,
        screenshot: pinScreenshot || undefined,
        ogImage: selectedOgImage || undefined,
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
    linkAffiliate.disabled = false;
    pinBtn.disabled = false;
    screenshotBtn.disabled = false;
    imagePickerToggle.disabled = false;
    imageClearBtn.disabled = false;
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
