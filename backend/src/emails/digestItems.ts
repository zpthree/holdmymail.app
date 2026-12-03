import { parseHTML } from "linkedom";

const TRACKING_HOST_RE =
  /(?:^|\.)(?:eventtracking\.|tracking\.|trk\.|open\.|hubapi\.com$|mandrillapp\.com$|mailtrack\.|list-manage\.com$|buttondown-\d+\.com$)/i;
const TRACKING_PATH_RE =
  /(?:\b(?:track|tracking|open|pixel|click|beacon|unsubscribe)\b|^\/o\/[a-z0-9_-]{12,})/i;
const NON_EDITORIAL_IMG_RE =
  /(?:logo|signature|avatar|icon|badge|button|spacer|pixel|arrow|divider|social|twitter|facebook|instagram|linkedin|footer|header-bg|gravatar|emoji|twemoji|1x1|playbutton)/i;
const TRACKING_PARAM_RE =
  /^(?:utm_|mc_(?:cid|eid)$|mkt_tok$|_hsenc$|_hsmi$|hsCtaTracking$|fbclid$|gclid$|msclkid$)/i;

/**
 * Pick the first editorial hero image from an email's HTML body, filtering out
 * tracking pixels, logos, signatures, icons, and tiny decorative assets.
 */
export function extractEmailPreviewImage(html?: string): string | undefined {
  if (!html) return undefined;
  const { document } = parseHTML(html);

  for (const img of document.querySelectorAll("img[src]")) {
    const raw = (img.getAttribute("src") || "").trim().replace(/^\/\//, "https://");
    if (!/^https?:\/\//i.test(raw)) continue;

    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }

    if (TRACKING_HOST_RE.test(url.hostname) || TRACKING_PATH_RE.test(url.pathname)) {
      continue;
    }

    if (/\.(?:svg|ico)(?:$|\?)/i.test(url.pathname)) continue;

    const style = img.getAttribute("style") || "";
    if (/display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\D|$)/i.test(style)) {
      continue;
    }

    const wAttr = parseInt(img.getAttribute("width") || "", 10);
    const hAttr = parseInt(img.getAttribute("height") || "", 10);
    if ((wAttr > 0 && wAttr < 240) || (hAttr > 0 && hAttr < 120)) continue;

    const wStyle = style.match(/(?:^|;)\s*(?:max-)?width\s*:\s*(\d+)px/i);
    if (wStyle && parseInt(wStyle[1], 10) < 240) continue;
    const hStyle = style.match(/(?:^|;)\s*(?:max-)?height\s*:\s*(\d+)px/i);
    if (hStyle && parseInt(hStyle[1], 10) < 120) continue;

    if (/\.gif(?:$|\?)/i.test(url.pathname) && !(wAttr >= 320)) continue;

    const alt = img.getAttribute("alt") || "";
    const cls = img.getAttribute("class") || "";
    if (
      NON_EDITORIAL_IMG_RE.test(url.pathname) ||
      NON_EDITORIAL_IMG_RE.test(alt) ||
      NON_EDITORIAL_IMG_RE.test(cls)
    ) {
      continue;
    }

    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAM_RE.test(key)) url.searchParams.delete(key);
    }

    return url.toString();
  }

  return undefined;
}

/**
 * Build a short newspaper-style deck/excerpt from an email's text or HTML body.
 */
export function extractEmailExcerpt(textBody?: string, htmlBody?: string): string | undefined {
  let raw = (textBody || "").trim();
  if (!raw && htmlBody) {
    const { document } = parseHTML(htmlBody);
    for (const el of document.querySelectorAll("style, script, head, title")) {
      el.remove();
    }
    raw = document.body?.textContent || "";
  }
  if (!raw) return undefined;

  let cleaned = raw
    .replace(/[\u034f\u00ad\u200b-\u200f\u202a-\u202e\ufeff]+/g, " ")
    .replace(/\(\s*https?:\/\/[^\s)]+\s*\)/gi, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Strip common leading newsletter preheader/chrome phrases
  const leadingBoilerplate = [
    /^(?:view\s+(?:this\s+email\s+)?in\s+(?:your\s+)?browser|read\s+(?:this\s+)?online|open\s+in\s+browser|can['’]t\s+see\s+(?:this\s+email|images)\??)\s*[|·•—–-]*\s*/i,
    /^(?:hey|hi|hello)\s+[a-z][a-z\s.'-]{0,20}[,!]+\s*/i,
  ];
  for (let pass = 0; pass < 2; pass++) {
    for (const re of leadingBoilerplate) {
      const next = cleaned.replace(re, "").trim();
      if (next.length >= 25) cleaned = next;
    }
  }

  if (cleaned.length < 25) return undefined;
  const maxLen = 170;
  if (cleaned.length <= maxLen) return cleaned;

  const sliced = cleaned.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,;:\s-]+$/, "")}…`;
}

// Archived digests store the subjects and saved links as they appeared at delivery.
export function readDigestItems(html: string) {
  const { document } = parseHTML(html);
  type EmailItem = { id: string; subject: string; sender: string; date: string };
  const emailGroups: { tag: string | null; emails: EmailItem[] }[] = [];
  let group: (typeof emailGroups)[number] | undefined;
  let tag: string | null = null;
  const links: { url: string; title: string; source: string; date: string; followed: boolean; ogImage?: string }[] = [];

  let followed = false;
  for (const anchor of document.querySelectorAll("td.tag, td > h2, td > a[href]")) {
    if (anchor.localName === "h2") {
      followed = anchor.textContent.trim() === "From feeds you follow";
      continue;
    }
    if (anchor.localName === "td") {
      tag = anchor.textContent.trim();
      group = undefined;
      continue;
    }
    const href = anchor.getAttribute("href")!;
    const title = anchor.textContent.trim();
    const previous = anchor.previousElementSibling;
    const next = anchor.nextElementSibling;
    const inboxPath = href.match(/\/inbox\/([\w-]+)$/);
    if (previous?.localName === "p" && inboxPath) {
      if (!group) {
        group = { tag, emails: [] };
        emailGroups.push(group);
      }
      group.emails.push({ id: inboxPath[1], subject: title, sender: previous.textContent.trim(), date: next?.textContent.trim() || "" });
    } else if (next?.matches("p.label") && /^https?:\/\//i.test(href)) {
      try {
        const url = new URL(href);
        const label = next.textContent.trim();
        const hasSource = !href.startsWith(label.replace(/…$/, ""));
        const source = hasSource ? label : url.hostname;
        const urlLabel = hasSource ? next.nextElementSibling : next;
        const date = urlLabel?.nextElementSibling?.textContent.trim() || "";
        const image = anchor.getAttribute("data-og-image");
        const ogImage = image && /^https?:\/\//i.test(image) ? image : undefined;
        links.push({ ogImage, url: url.href, title: title || href, source, date, followed });
      } catch {
        // Ignore malformed URLs in archived content.
      }
    }
  }
  return { emailGroups, links };
}
