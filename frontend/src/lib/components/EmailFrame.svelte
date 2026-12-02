<script lang="ts">
  import { prepareEmailHtml } from "$lib/emailHtml";

  import { adaptEmailColors } from "$lib/emailColors";
  import { page } from "$app/state";
  import { MediaQuery } from "svelte/reactivity";

  const deviceDark = new MediaQuery("(prefers-color-scheme: dark)");
  const theme = $derived(page.data.user?.theme ?? "system");
  const dark = $derived(theme === "dark" || (theme === "system" && deviceDark.current));

  let {
    html,
    title = "Email content",
    minHeight = "20rem",
    onLinkClick,
    onLinkHover,
  }: {
    html: string;
    title?: string;
    minHeight?: string;
    onLinkClick?: (
      anchor: HTMLAnchorElement,
      event: MouseEvent,
    ) => void | Promise<void>;
    onLinkHover?: (anchor: HTMLAnchorElement) => void;
  } = $props();

  let iframeEl = $state<HTMLIFrameElement | null>(null);
  let activeCleanup: (() => void) | null = null;
  let renderedPreparedHtml = "";
  let frameReloadAttempts = 0;

  function findAnchor(target: EventTarget | null): HTMLAnchorElement | null {
    const node = target as Node | null;
    if (!node) return null;
    const element =
      node.nodeType === 1 ? (node as Element) : (node.parentElement ?? null);
    return (element?.closest("a[href]") as HTMLAnchorElement | null) ?? null;
  }

  function measureContentHeight(doc: Document): number {
    const htmlRectHeight = doc.documentElement
      ? doc.documentElement.getBoundingClientRect().height
      : 0;
    const bodyScrollHeight = doc.body ? doc.body.scrollHeight : 0;
    const bodyOffsetHeight = doc.body ? doc.body.offsetHeight : 0;
    return Math.ceil(
      Math.max(htmlRectHeight, bodyScrollHeight, bodyOffsetHeight),
    );
  }

  function renderIntoFrame(iframe: HTMLIFrameElement, preparedHtml: string) {
    activeCleanup?.();
    activeCleanup = null;

    const doc = iframe.contentDocument;
    if (!doc) return;

    renderedPreparedHtml = preparedHtml;

    doc.open();
    doc.write(preparedHtml);
    doc.close();

    const useDark = dark;
    let restoreColors = useDark ? adaptEmailColors(doc) : undefined;

    let rafId: number | null = null;
    let promoteRafId: number | null = null;
    let lastHeight = -1;
    let rapidResizeCount = 0;
    let lastResizeTs = 0;
    let disposed = false;

    const applyHeight = () => {
      if (disposed) return;
      const currentDoc = iframe.contentDocument;
      if (!currentDoc || !currentDoc.body) return;
      const nextHeight = measureContentHeight(currentDoc) + 1;
      if (nextHeight > 1 && nextHeight !== lastHeight) {
        lastHeight = nextHeight;
        iframe.style.height = `${nextHeight}px`;
      }
    };

    const scheduleResize = () => {
      if (disposed || rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const now = performance.now();
        if (now - lastResizeTs < 50) {
          rapidResizeCount++;
        } else {
          rapidResizeCount = 0;
        }
        lastResizeTs = now;
        if (rapidResizeCount > 40) {
          resizeObserver?.disconnect();
          return;
        }
        applyHeight();
      });
    };

    // Paint the right height synchronously before any external resources load
    applyHeight();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && doc.body) {
      resizeObserver = new ResizeObserver(() => {
        scheduleResize();
      });
      if (doc.documentElement) {
        resizeObserver.observe(doc.documentElement);
      }
      resizeObserver.observe(doc.body);
    }

    // Catch image/stylesheet loads in capture phase without attaching per-element listeners
    const handleSubresourceLoad = (event: Event) => {
      if (useDark && (event.target as Element)?.tagName === "LINK") {
        restoreColors?.();
        restoreColors = adaptEmailColors(doc);
      }
      scheduleResize();
    };
    doc.addEventListener("load", handleSubresourceLoad, true);
    doc.addEventListener("error", handleSubresourceLoad, true);

    // Promote deferred external stylesheets on the next animation frame so they
    // never block first paint
    promoteRafId = requestAnimationFrame(() => {
      promoteRafId = null;
      if (disposed) return;
      const currentDoc = iframe.contentDocument;
      if (!currentDoc) return;
      const deferredLinks = currentDoc.querySelectorAll<HTMLLinkElement>(
        'link[data-hmm-deferred-css="1"]',
      );
      for (const link of deferredLinks) {
        link.media = link.dataset.hmmMedia || "all";
        link.removeAttribute("data-hmm-deferred-css");
      }
    });

    if (doc.fonts?.ready) {
      doc.fonts.ready.then(() => scheduleResize()).catch(() => {});
    }

    const handleClick = (clickEvent: MouseEvent) => {
      const anchor = findAnchor(clickEvent.target);
      if (!anchor) return;

      const rawHref = (anchor.getAttribute("href") || "").trim();
      if (!rawHref) return;

      if (rawHref.startsWith("#")) {
        const targetId = rawHref.slice(1);
        if (targetId) {
          const targetEl = doc.getElementById(targetId);
          if (targetEl) {
            clickEvent.preventDefault();
            targetEl.scrollIntoView({ behavior: "smooth" });
          }
        }
        return;
      }

      if (/^(?:mailto|tel):/i.test(rawHref)) {
        return;
      }

      if (onLinkClick) {
        onLinkClick(anchor, clickEvent);
        if (clickEvent.defaultPrevented) return;
      }

      clickEvent.preventDefault();
      try {
        const parsed = new URL(anchor.href);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          window.open(parsed.toString(), "_blank", "noopener,noreferrer");
        }
      } catch {
        // Ignore invalid or non-http(s) URLs
      }
    };

    doc.addEventListener("click", handleClick);

    let lastHoveredHref = "";
    const handleHover = (hoverEvent: Event) => {
      if (!onLinkHover) return;
      const anchor = findAnchor(hoverEvent.target);
      if (!anchor || !anchor.href || anchor.href === lastHoveredHref) return;
      lastHoveredHref = anchor.href;
      onLinkHover(anchor);
    };

    if (onLinkHover) {
      doc.addEventListener("pointerover", handleHover, { passive: true });
      doc.addEventListener("focusin", handleHover, { passive: true });
    }

    const handleKeydown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") {
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            code: "Escape",
            bubbles: true,
          }),
        );
      }
    };
    doc.addEventListener("keydown", handleKeydown);

    activeCleanup = () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (promoteRafId !== null) cancelAnimationFrame(promoteRafId);
      resizeObserver?.disconnect();
      doc.removeEventListener("load", handleSubresourceLoad, true);
      doc.removeEventListener("error", handleSubresourceLoad, true);
      doc.removeEventListener("click", handleClick);
      if (onLinkHover) {
        doc.removeEventListener("pointerover", handleHover);
        doc.removeEventListener("focusin", handleHover);
      }
      doc.removeEventListener("keydown", handleKeydown);
    };
  }

  function handleFrameLoad() {
    if (!iframeEl || !renderedPreparedHtml) return;
    const doc = iframeEl.contentDocument;
    if (!doc) return;

    // Guard against Firefox's async initial about:blank load wiping our synchronous write
    if (!doc.querySelector('meta[name="hmm-rendered"]')) {
      if (frameReloadAttempts >= 1) return;
      frameReloadAttempts++;
      renderIntoFrame(iframeEl, renderedPreparedHtml);
      return;
    }

    const nextHeight = measureContentHeight(doc) + 1;
    if (nextHeight > 1) {
      iframeEl.style.height = `${nextHeight}px`;
    }
  }

  $effect(() => {
    const iframe = iframeEl;
    const raw = html;
    if (!iframe) return;
    frameReloadAttempts = 0;

    if (!raw) {
      activeCleanup?.();
      activeCleanup = null;
      renderedPreparedHtml = "";
      const doc = iframe.contentDocument;
      if (doc) {
        doc.open();
        doc.write("");
        doc.close();
      }
      return;
    }

    const prepared = prepareEmailHtml(raw, dark ? "dark" : "light");
    renderIntoFrame(iframe, prepared);

    return () => {
      activeCleanup?.();
      activeCleanup = null;
    };
  });
</script>

<iframe
  bind:this={iframeEl}
  class="email-frame"
  style:color-scheme={dark ? "dark" : "light"}
  style:min-height={minHeight}
  sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
  {title}
  onload={handleFrameLoad}
></iframe>

<style>
  .email-frame {
    display: block;
    border: none;
    width: 100%;
    overflow: hidden;
    background: var(--surface);
  }
</style>
