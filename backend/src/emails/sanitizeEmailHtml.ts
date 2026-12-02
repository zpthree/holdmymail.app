import { DOMParser as ServerDOMParser } from "linkedom";

const parser = new ServerDOMParser();

const REDIRECT_PARAM_KEYS = [
  "url",
  "u",
  "redirect",
  "redirect_url",
  "redirectUrl",
  "target",
  "dest",
  "destination",
  "r",
  "redir",
];

const TRACKING_PARAM_RE =
  /^(?:utm_|mc_(?:cid|eid)$|mkt_tok$|_hsenc$|_hsmi$|hsCtaTracking$|vero_(?:conv|id)$|pk_(?:campaign|kwd|source|medium|content)$|ga_(?:source|medium|campaign|content|term)$|fbclid$|gclid$|msclkid$|igshid$|rb_clickid$|wickedid$)/i;

const TRACKING_HOST_RE =
  /(?:^|\.)(?:eventtracking\.|tracking\.|trk\.|hubapi\.com$|mandrillapp\.com$|mailtrack\.)/i;

const TRACKING_PATH_RE = /\b(?:track|tracking|open|pixel|click)\b/i;

const HTTP_URL_RE = /^https?:\/\//i;
const DANGEROUS_PROTOCOL_RE = /^(?:javascript|vbscript|data):/i;
const STYLE_URL_HINT_RE = /url\s*\(|@import/i;
const STYLE_URL_RE = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
const STYLE_IMPORT_RE = /@import\s*(?:url\([^)]*\)|['"][^'"]*['"])[^;]*;?/gi;

const REMOVE_TAGS = new Set([
  "SCRIPT",
  "OBJECT",
  "EMBED",
  "IFRAME",
  "FRAME",
  "FRAMESET",
  "APPLET",
  "BASE",
  "SVG",
  "MATH",
]);

function isDangerousUrl(raw: string): boolean {
  // Strip ASCII control characters and whitespace that HTML5 URL parsing ignores
  const cleaned = raw.replace(/[\u0000-\u0020]+/g, "");
  return DANGEROUS_PROTOCOL_RE.test(cleaned);
}

const EAGER_IMAGE_COUNT = 2;

function isHttpUrl(value: string): boolean {
  return HTTP_URL_RE.test(value);
}

function isTrackingHost(hostname: string): boolean {
  return TRACKING_HOST_RE.test(hostname);
}

function stripTrackingParams(url: URL): URL {
  if (!url.search) return url;
  let mutated = false;
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM_RE.test(key)) {
      url.searchParams.delete(key);
      mutated = true;
    }
  }
  return mutated ? url : url;
}

function unwrapRedirect(url: URL): URL {
  if (!url.search) return url;
  for (const key of REDIRECT_PARAM_KEYS) {
    const candidate = url.searchParams.get(key);
    if (!candidate || !isHttpUrl(candidate)) continue;
    try {
      return new URL(candidate);
    } catch {
      continue;
    }
  }
  return url;
}

function isLikelyTrackingUrl(url: URL): boolean {
  if (isTrackingHost(url.hostname)) return true;
  return TRACKING_PATH_RE.test(url.pathname);
}

function sanitizeStyleUrls(style: string): string {
  if (!STYLE_URL_HINT_RE.test(style)) return style;

  return style
    .replace(STYLE_IMPORT_RE, "")
    .replace(STYLE_URL_RE, (fullMatch, quote, rawUrl) => {
      const normalized = String(rawUrl || "").trim().replace(/^\/\//, "https://");
      if (!normalized) return fullMatch;
      if (isDangerousUrl(normalized)) return "none";
      if (!isHttpUrl(normalized)) return fullMatch;

      try {
        const parsed = new URL(normalized);
        if (isLikelyTrackingUrl(parsed)) {
          return "none";
        }

        const cleaned = stripTrackingParams(parsed).toString();
        const q = quote || "";
        return `url(${q}${cleaned}${q})`;
      } catch {
        return fullMatch;
      }
    });
}

function cleanSrcset(srcset: string): string {
  return srcset
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((entry) => {
      const [rawUrl, descriptor] = entry.split(/\s+/, 2);
      if (!rawUrl || isDangerousUrl(rawUrl)) return "";
      try {
        const parsed = new URL(rawUrl.replace(/^\/\//, "https://"));
        if (isLikelyTrackingUrl(parsed)) return "";
        const cleanedUrl = stripTrackingParams(parsed).toString();
        return descriptor ? `${cleanedUrl} ${descriptor}` : cleanedUrl;
      } catch {
        return entry;
      }
    })
    .filter(Boolean)
    .join(", ");
}

/**
 * Strip Outlook/MSO conditional comments while preserving content wrapped in
 * downlevel-revealed conditionals (`<!--[if !mso]><!-->content<!--<![endif]-->`).
 */
export function stripConditionalComments(html: string): string {
  if (!html.includes("<!--")) return html;
  return html
    .replace(/<!--\[if[^\]]*\]><!--\s*-->/gi, "")
    .replace(/<!--\[if[^\]]*\]><!-->/gi, "")
    .replace(/<!--<!\[endif\]-->/gi, "")
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, "");
}

function stripInlineEventHandlers(el: any): void {
  const attrs = el.attributes;
  if (!attrs || attrs.length === 0) return;

  const toRemove: string[] = [];
  for (let i = 0; i < attrs.length; i++) {
    const name = attrs[i]?.name;
    if (
      name &&
      name.length > 2 &&
      (name[0] === "o" || name[0] === "O") &&
      (name[1] === "n" || name[1] === "N")
    ) {
      toRemove.push(name);
    }
  }
  for (const name of toRemove) {
    el.removeAttribute(name);
  }
}

export function sanitizeEmailHtml(html: string): string {
  const preCleaned = stripConditionalComments(html);
  // Strip HTML comments before checking for an <html> root so a comment like
  // `<!-- <html> -->` cannot trick linkedom into using a dangerous tag as root.
  const withoutComments = preCleaned.replace(/<!--[\s\S]*?-->/g, "");
  const hasHtmlTag = /^\s*(?:<!doctype\s+html[^>]*>\s*)?<html(?:\s|>)/i.test(withoutComments);
  const parseInput = hasHtmlTag
    ? preCleaned
    : `<html><body>${preCleaned}</body></html>`;
  const doc = parser.parseFromString(parseInput, "text/html");
  const root = doc.documentElement;
  if (!root || REMOVE_TAGS.has(root.tagName || "")) return "";

  let keptImageCount = 0;
  const stack: any[] = [root];

  while (stack.length > 0) {
    const el = stack.pop();
    const tag: string = el.tagName || "";

    if (REMOVE_TAGS.has(tag)) {
      el.remove();
      continue;
    }

    if (
      tag === "META" &&
      (el.getAttribute("http-equiv") || "").toLowerCase() === "refresh"
    ) {
      el.remove();
      continue;
    }

    stripInlineEventHandlers(el);

    for (const dangerousAttr of ["xlink:href", "action", "formaction"]) {
      const val = el.getAttribute(dangerousAttr);
      if (val && isDangerousUrl(val)) {
        el.removeAttribute(dangerousAttr);
      }
    }

    const styleAttr = el.getAttribute("style");
    if (styleAttr && STYLE_URL_HINT_RE.test(styleAttr)) {
      el.setAttribute("style", sanitizeStyleUrls(styleAttr));
    }

    if (tag === "STYLE") {
      const content = el.textContent || "";
      if (STYLE_URL_HINT_RE.test(content)) {
        el.textContent = sanitizeStyleUrls(content);
      }
      continue;
    }

    if (tag === "A" || tag === "AREA") {
      const href = el.getAttribute("href");
      if (href) {
        const trimmed = href.trim();
        if (isDangerousUrl(trimmed)) {
          el.removeAttribute("href");
        } else if (
          !trimmed.startsWith("#") &&
          !/^(?:mailto|tel):/i.test(trimmed)
        ) {
          try {
            let parsed = new URL(trimmed, "https://email.local");
            if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
              el.removeAttribute("href");
            } else {
              parsed = unwrapRedirect(parsed);
              parsed = stripTrackingParams(parsed);
              el.setAttribute("href", parsed.toString());
              el.setAttribute("rel", "noopener noreferrer nofollow");
            }
          } catch {
            // leave invalid/relative links as-is
          }
        }
      }
    } else if (tag === "IMG") {
      const width = Number(el.getAttribute("width") || "0");
      const height = Number(el.getAttribute("height") || "0");
      const lowerStyle = (styleAttr || "").toLowerCase().replace(/\s+/g, "");
      const hiddenByStyle =
        lowerStyle.includes("display:none") ||
        lowerStyle.includes("visibility:hidden");

      if (
        (width > 0 && width <= 1 && height > 0 && height <= 1) ||
        hiddenByStyle
      ) {
        el.remove();
        continue;
      }

      const src = el.getAttribute("src")?.trim();
      if (src) {
        if (isDangerousUrl(src) && !/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i.test(src)) {
          el.remove();
          continue;
        }
        if (isHttpUrl(src) || src.trim().startsWith("//")) {
          try {
            const parsed = new URL(src.trim().replace(/^\/\//, "https://"));
            if (isLikelyTrackingUrl(parsed)) {
              el.remove();
              continue;
            }
            el.setAttribute("src", stripTrackingParams(parsed).toString());
          } catch {
            // ignore invalid src values
          }
        }
      }

      const srcset = el.getAttribute("srcset");
      if (srcset) {
        const cleaned = cleanSrcset(srcset);
        if (cleaned) el.setAttribute("srcset", cleaned);
        else el.removeAttribute("srcset");
      }

      if (!el.getAttribute("decoding")) {
        el.setAttribute("decoding", "async");
      }
      if (!el.getAttribute("referrerpolicy")) {
        el.setAttribute("referrerpolicy", "no-referrer");
      }
      if (keptImageCount >= EAGER_IMAGE_COUNT && !el.getAttribute("loading")) {
        el.setAttribute("loading", "lazy");
      }
      keptImageCount++;
      continue;
    } else if (tag === "SOURCE") {
      const srcset = el.getAttribute("srcset");
      if (srcset) {
        const cleaned = cleanSrcset(srcset);
        if (cleaned) el.setAttribute("srcset", cleaned);
        else el.removeAttribute("srcset");
      }
      continue;
    }

    // Push children in reverse order so traversal order is top-down document order
    // (important so EAGER_IMAGE_COUNT applies to the first top-of-email images).
    const children = el.children;
    if (children && children.length > 0) {
      for (let i = children.length - 1; i >= 0; i--) {
        stack.push(children[i]);
      }
    }
  }

  return root.outerHTML;
}
