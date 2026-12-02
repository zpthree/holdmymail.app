/**
 * Fast, string-based HTML preparation for sandboxed email/digest iframes.
 *
 * Avoids main-thread DOMParser + serialization overhead so large newsletters
 * can be parsed once by the browser's native HTML parser inside the iframe.
 */

const EAGER_IMAGE_COUNT = 2;

const BASE_HEAD_SNIPPET =
  '<meta charset="utf-8">' +
  '<meta name="hmm-rendered" content="1">' +
  '<meta name="referrer" content="no-referrer">' +
  '<meta http-equiv="Content-Security-Policy" content="script-src \'none\'; object-src \'none\'; base-uri \'none\';">' +
  '<base target="_blank">' +
  "<style data-hmm-base>" +
  "html{overflow:hidden!important;height:auto!important;min-height:0!important;}" +
  'body{margin:0!important;height:auto!important;min-height:0!important;font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}' +
  "</style>";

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

/**
 * Make external `<link rel="stylesheet">` tags non-render-blocking so the iframe
 * paints text and layout immediately without stalling on third-party font/CSS hosts.
 * EmailFrame promotes them back to their target media on the next animation frame.
 */
function deferExternalStylesheets(html: string): string {
  if (!/<link\b/i.test(html)) return html;

  return html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel\s*=\s*(?:"[^"]*\bstylesheet\b[^"]*"|'[^']*\bstylesheet\b[^']*'|stylesheet\b)/i.test(tag)) {
      return tag;
    }
    if (/data-hmm-deferred-css/i.test(tag)) {
      return tag;
    }

    const mediaMatch = tag.match(/\bmedia\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const originalMedia = mediaMatch
      ? (mediaMatch[1] ?? mediaMatch[2] ?? mediaMatch[3] ?? "all")
      : "all";

    let updated = mediaMatch
      ? tag.replace(/\bmedia\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, 'media="print"')
      : tag.replace(/\s*(\/?>)$/, (_, end) => ` media="print" ${end}`.replace(" >", ">"));

    const safeMedia = originalMedia.replace(/"/g, "&quot;");
    updated = updated.replace(
      /\s*(\/?>)$/,
      (_, end) =>
        ` data-hmm-deferred-css="1" data-hmm-media="${safeMedia}"${end === "/>" ? " />" : ">"}`,
    );
    return updated;
  });
}

/**
 * Optimize `<img>` elements so below-the-fold images lazy-load and all images
 * decode asynchronously off the critical paint path.
 */
function optimizeImages(html: string): string {
  if (!/<img\b/i.test(html)) return html;

  let imgIndex = 0;
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const idx = imgIndex++;
    let extras = "";

    if (!/\bdecoding\s*=/i.test(tag)) {
      extras += ' decoding="async"';
    }
    if (!/\breferrerpolicy\s*=/i.test(tag)) {
      extras += ' referrerpolicy="no-referrer"';
    }
    if (idx >= EAGER_IMAGE_COUNT && !/\bloading\s*=/i.test(tag)) {
      extras += ' loading="lazy"';
    }

    if (!extras) return tag;
    return tag.replace(/\s*(\/?>)$/, (_, end) =>
      `${extras}${end === "/>" ? " />" : ">"}`,
    );
  });
}

/**
 * Defense-in-depth removal of dangerous tags for legacy emails stored before
 * stricter ingestion sanitization.
 */
function stripDangerousTags(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<(?:object|embed|iframe|applet)\b[\s\S]*?<\/(?:object|embed|iframe|applet)\s*>/gi, "")
    .replace(/<(?:base|embed)\b[^>]*\/?>/gi, "")
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*\/?>/gi, "");
}

function injectHeadSnippet(html: string): string {
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (match) => `${match}${BASE_HEAD_SNIPPET}`);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(
      /<html\b[^>]*>/i,
      (match) => `${match}<head>${BASE_HEAD_SNIPPET}</head>`,
    );
  }
  return `<!doctype html><html><head>${BASE_HEAD_SNIPPET}</head><body>${html}</body></html>`;
}

// Some browsers still expose the device preference inside about:blank frames.
// Resolve sender media queries for the selected reader theme, including deferred CSS.
function resolveEmailStyles(html: string, theme: "light" | "dark"): string {
  const useReaderScheme = (css: string) =>
    css.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi,
      (_, scheme: string) => scheme.toLowerCase() === theme
        ? "(min-width: 0px)"
        : "(width < 0px)");

  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>|<link\b[^>]*>/gi, (tag) => {
    if (/^<style\b/i.test(tag)) return useReaderScheme(tag);
    return tag.replace(/\smedia\s*=\s*(?:"[^"]*"|'[^']*')/gi, useReaderScheme);
  });
}

export function prepareEmailHtml(rawHtml: string, theme: "light" | "dark" = "light"): string {
  if (!rawHtml) return "";

  let html = stripConditionalComments(rawHtml);
  html = stripDangerousTags(html);
  html = resolveEmailStyles(html, theme);
  html = deferExternalStylesheets(html);
  html = optimizeImages(html);
  html = injectHeadSnippet(html);

  return html;
}
