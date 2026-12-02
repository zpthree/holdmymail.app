// Runs in Chrome's isolated world, once per top-level document.
(() => {
  if (globalThis.hmlPagePin) return;
  const delimiter = "|hml-pin=";
  let draft = null;
  let capture;
  let restoredPage;
  let removeRestoredMarker;
  let stopPicker;
  let hideMarker;

  function makePin(target, x, y) {
    const rect = target.getBoundingClientRect();
    const path = [];
    let node = target;
    while (node.parentElement && !(node.id && document.getElementById(node.id) === node)) {
      path.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
      node = node.parentElement;
    }
    return {
      id: node.id, path, tag: target.localName,
      dx: (x - rect.left) / (rect.width || 1), dy: (y - rect.top) / (rect.height || 1),
      x: Math.round(x + scrollX), y: Math.round(y + scrollY),
    };
  }

  function anchor(pin) {
    let node = pin.id ? document.getElementById(pin.id) : document.documentElement;
    for (const index of pin.path) node = node?.children[index];
    return node?.localName === pin.tag ? node : null;
  }

  const areaStyle = "box-sizing:border-box;border:2px solid #141414;border-radius:3px;background:#ffdf0038;box-shadow:inset 0 0 0 2px #ffdf00;pointer-events:none";

  function display(pin, jump) {
    const marker = document.createElement("div");
    marker.setAttribute("aria-label", pin.area ? "Marked area" : "Pinned spot");
    marker.setAttribute("role", "img");
    marker.style.cssText = "all:initial;position:fixed;z-index:2147483647;width:18px;height:18px;border:3px solid #141414;border-radius:50%;background:#FFDF00;box-shadow:0 0 0 2px #FFDF00,0 2px 6px #0006;transform:translate(-50%,-50%);pointer-events:none";
    if (pin.area) {
      marker.style.cssText += ";" + areaStyle;
      marker.style.width = pin.area.width + "px";
      marker.style.height = pin.area.height + "px";
    }
    const target = anchor(pin);
    function position(center) {
      const rect = target?.isConnected && target.getBoundingClientRect();
      const x = rect?.width ? rect.left + rect.width * pin.dx : pin.x - scrollX;
      const y = rect?.height ? rect.top + rect.height * pin.dy : pin.y - scrollY;
      marker.style.left = x + "px";
      marker.style.top = y + "px";
      if (center) window.scrollBy({left: x - innerWidth / 2, top: y - innerHeight / 2, behavior: "instant"});
    }
    const update = () => position(false);
    if (jump) target?.scrollIntoView({block:"center", inline:"center", behavior:"instant"});
    document.documentElement.append(marker);
    position(jump);
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    observer.observe(target || document.documentElement);
    return () => {
      marker.remove();
      observer.disconnect();
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }

  function clear() {
    stopPicker?.();
    hideMarker?.();
    hideMarker = undefined;
    draft = null;
    capture = null;
  }

  function start(fields) {
    if (fields.url !== location.href) return false;
    clear();
    draft = {...fields};
    const layer = document.createElement("div");
    layer.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;cursor:crosshair;touch-action:none;user-select:none";
    const hint = document.createElement("span");
    hint.style.cssText = "all:initial;position:absolute;top:12px;left:50%;transform:translateX(-50%);padding:8px 14px;border-radius:6px;background:#202020;color:white;font:600 14px system-ui;pointer-events:none";
    hint.textContent = "Click to pin · Drag to mark an area · Esc to cancel";
    layer.append(hint);
    document.documentElement.append(layer);
    function cancelPicker() {
      clear();
      chrome.runtime.sendMessage({ type: "CANCEL_PIN", attempt: fields.attempt }).catch(() => {});
    }
    function cancel(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancelPicker();
      }
    }
    stopPicker = () => {
      layer.remove();
      window.removeEventListener("keydown", cancel, true);
      stopPicker = undefined;
    };
    window.addEventListener("keydown", cancel, true);
    const preview = document.createElement("div");
    preview.style.cssText = "all:initial;position:absolute;display:none;" + areaStyle;
    layer.prepend(preview);
    let origin;
    function bounds(event) {
      const x = Math.max(0, Math.min(innerWidth - 1, event.clientX));
      const y = Math.max(0, Math.min(innerHeight - 1, event.clientY));
      return {
        left: Math.min(origin.x, x), top: Math.min(origin.y, y),
        width: Math.abs(x - origin.x), height: Math.abs(y - origin.y),
      };
    }
    function isDrag(box) {
      return Math.max(box.width, box.height) >= 5;
    }
    layer.addEventListener("pointerdown", event => {
      if (!event.isTrusted || !event.isPrimary || event.button !== 0 || origin) return;
      event.preventDefault();
      origin = {x: event.clientX, y: event.clientY, id: event.pointerId};
      layer.setPointerCapture(event.pointerId);
    });
    layer.addEventListener("pointermove", event => {
      if (origin?.id !== event.pointerId) return;
      const box = bounds(event);
      Object.assign(preview.style, {
        display: isDrag(box) ? "block" : "none",
        left: box.left + "px", top: box.top + "px",
        width: Math.max(4, box.width) + "px", height: Math.max(4, box.height) + "px",
      });
    });
    layer.addEventListener("pointercancel", event => {
      if (origin?.id === event.pointerId) cancelPicker();
    });
    layer.addEventListener("pointerup", event => {
      if (!event.isTrusted || origin?.id !== event.pointerId) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const box = bounds(event);
      const area = isDrag(box);
      const x = area ? box.left + box.width / 2 : origin.x;
      const y = area ? box.top + box.height / 2 : origin.y;
      stopPicker();
      if (location.href !== fields.url) return clear();
      const target = document.elementFromPoint(x, y);
      if (!target) return;
      const pin = makePin(target, x, y);
      if (area) pin.area = {width: Math.max(4, box.width), height: Math.max(4, box.height)};
      const url = new URL(fields.url);
      url.hash += delimiter + encodeURIComponent(JSON.stringify(pin));
      draft.pinnedUrl = url.href;
      hideMarker = display(pin, false);
      const placed = draft;
      capture = (async () => {
        // Let the crosshair disappear and the marker paint before taking the snapshot.
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        placed.screenshot = await chrome.runtime.sendMessage({type: "CAPTURE_PIN", attempt: fields.attempt}).catch(() => null);
      })();
      capture.then(async () => {
        if (draft !== placed || placed.claimed || location.href !== placed.url) return;
        const opened = await chrome.runtime.sendMessage({
          type: "RESUME_PIN_SAVE", attempt: fields.attempt,
          screen: {left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight},
        }).catch(() => false);
        if (!opened && draft === placed && !placed.claimed) {
          hint.textContent = "Marking added. Open Hold My Link to finish saving.";
          hint.style.position = "fixed";
          hint.style.zIndex = "2147483647";
          document.documentElement.append(hint);
          setTimeout(() => hint.remove(), 6000);
        }
      });
    });
    return true;
  }

  globalThis.hmlPagePin = {
    start, clear,
    async read() {
      if (draft?.url !== location.href) return null;
      const current = draft;
      current.claimed = true;
      if (stopPicker) {
        stopPicker();
        if (!current.pinnedUrl && current.attempt) {
          chrome.runtime.sendMessage({ type: "CANCEL_PIN", attempt: current.attempt }).catch(() => {});
        }
      }
      await capture;
      if (current.pinnedUrl && current.attempt) {
        chrome.runtime.sendMessage({ type: "CANCEL_PIN", attempt: current.attempt }).catch(() => {});
      }
      return draft === current ? current : null;
    },
  };

  function decodePin(rawUrl) {
    const page = new URL(rawUrl);
    const index = page.hash.lastIndexOf(delimiter);
    if (index < 0) return null;
    try {
      const rawJson = decodeURIComponent(page.hash.slice(index + delimiter.length));
      if (rawJson.length > 4096) return null;
      const pin = JSON.parse(rawJson);
      if (
        !pin ||
        typeof pin.id !== "string" ||
        pin.id.length > 256 ||
        typeof pin.tag !== "string" ||
        pin.tag.length > 64 ||
        !Array.isArray(pin.path) ||
        pin.path.length > 128 ||
        !pin.path.every((i) => Number.isSafeInteger(i) && i >= 0) ||
        ![pin.dx, pin.dy, pin.x, pin.y].every(Number.isFinite)
      ) {
        return null;
      }
      if (
        pin.area !== undefined &&
        (!pin.area ||
          ![pin.area.width, pin.area.height].every(
            (n) => Number.isFinite(n) && n > 0 && n <= 4096,
          ))
      ) {
        return null;
      }
      page.hash = page.hash.slice(0, index);
      return { pin, page: page.href };
    } catch {
      return null;
    }
  }

  function clearRestoredPin() {
    restoredPage = undefined;
    removeRestoredMarker?.();
    removeRestoredMarker = undefined;
  }

  function restoreFromUrl() {
    clearRestoredPin();
    const decoded = decodePin(location.href);
    if (!decoded) return;
    try {
      history.replaceState(history.state, "", decoded.page);
    } catch {
      // Ignore History API restrictions on opaque/sandboxed origins
    }
    restoredPage = decoded;
    const restore = () => {
      if (restoredPage === decoded && location.href === decoded.page) {
        removeRestoredMarker = display(decoded.pin, true);
      }
    };
    if (document.readyState === "complete") restore();
    else window.addEventListener("load", restore, {once:true});
  }

  window.addEventListener("hashchange", () => {
    clear();
    restoreFromUrl();
  });
  window.navigation?.addEventListener("currententrychange", () => {
    if (restoredPage && location.href !== restoredPage.page) clearRestoredPin();
  });
  window.addEventListener("pagehide", clearRestoredPin);
  restoreFromUrl();
})();
