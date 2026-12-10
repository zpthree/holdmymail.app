import { parseHTML } from "linkedom";
import { isLikelyTrackingUrl, stripTrackingParams } from "./tracking";

const NON_EDITORIAL_IMG_RE =
  /(?:logo|signature|avatar|icon|badge|button|spacer|pixel|arrow|divider|social|twitter|facebook|instagram|linkedin|footer|header-bg|gravatar|emoji|twemoji|1x1|playbutton)/i;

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

    if (isLikelyTrackingUrl(url, { strict: true })) {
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

    return stripTrackingParams(url).toString();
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
  const links: { url: string; title: string; source: string; date: string; followed: boolean; ogImage?: string; screenshot?: string }[] = [];
  const documents: { id: string; title: string; snippet: string; date: string }[] = [];

  let section: "notes" | "links" | "followed" | null = null;
  for (const anchor of document.querySelectorAll("td.tag, td > h2, td > a[href]")) {
    if (anchor.localName === "h2") {
      const heading = anchor.textContent.trim();
      if (heading === "Saved Notes" || heading === "Saved Documents") {
        section = "notes";
      } else if (heading === "From feeds you follow") {
        section = "followed";
      } else if (heading === "Saved Links") {
        section = "links";
      } else {
        section = null;
      }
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
    const docPath = href.match(/\/documents\/([\w-]+)$/);
    if (previous?.localName === "p" && inboxPath) {
      if (!group) {
        group = { tag, emails: [] };
        emailGroups.push(group);
      }
      group.emails.push({ id: inboxPath[1], subject: title, sender: previous.textContent.trim(), date: next?.textContent.trim() || "" });
    } else if (section === "notes" && docPath && !previous && !next?.matches("p.label")) {
      let snippet = "";
      let date = "";
      const p1 = next?.localName === "p" ? next : null;
      const p2 = p1?.nextElementSibling?.localName === "p" ? p1.nextElementSibling : null;
      if (p1?.matches("p.doc-snippet")) {
        snippet = p1.textContent.trim();
        date = p2?.textContent.trim() || "";
      } else if (p1?.matches("p.doc-date")) {
        date = p1.textContent.trim();
      } else if (p1 && p2) {
        snippet = p1.textContent.trim();
        date = p2.textContent.trim();
      } else if (p1) {
        snippet = p1.textContent.trim();
      }
      documents.push({ id: docPath[1], title: title || "Untitled note", snippet, date });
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
        links.push({ ogImage, url: url.href, title: title || href, source, date, followed: section === "followed" });
      } catch {
        // Ignore malformed URLs in archived content.
      }
    }
  }
  return { emailGroups, links, documents };
}
