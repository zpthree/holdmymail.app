import { parseHTML } from "linkedom";
import { fetchPublicUrl } from "./fetchPublicUrl";

export function sourceFavicon(email: string, override?: string): string | null {
  try {
    if (override) {
      const url = new URL(override);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
      if (url.pathname === "/") url.pathname = "/favicon.ico";
      return url.href;
    }

    const domain = /^[^@]+@([\p{L}\p{N}.-]+)$/u.exec(email.trim())?.[1];
    return domain ? new URL("/favicon.ico", `https://${domain}`).href : null;
  } catch {
    return null;
  }
}

const MAX_ICON_BYTES = 512 * 1024;
const MAX_HTML_BYTES = 128 * 1024;
const ATTEMPT_TIMEOUT_MS = 5000;
export const FAVICON_DISCOVERY_BUDGET_MS = 15000;
const FAVICON_UA =
  "Mozilla/5.0 (compatible; HoldMyMail/1.0; +https://holdmymail.app)";
const IMAGE_ACCEPT =
  "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";
const HTML_ACCEPT =
  "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8";

const COMMON_CC_SLDS = new Set([
  "ac", "co", "com", "edu", "gov", "mil", "ne", "net", "or", "org",
]);

/**
 * Generate candidate hosts for favicon discovery, walking up mail/newsletter
 * subdomains (e.g. mail.news.example.com -> news.example.com -> example.com)
 * without stripping past a registrable domain.
 */
export function candidateFaviconHosts(hostname: string): string[] {
  const clean = hostname.toLowerCase().replace(/\.$/, "");
  if (!clean || !clean.includes(".")) return clean ? [clean] : [];

  const labels = clean.split(".");
  const tld = labels[labels.length - 1];
  const sld = labels[labels.length - 2];
  const minLabels = tld.length === 2 && COMMON_CC_SLDS.has(sld) ? 3 : 2;

  const hosts: string[] = [clean];
  for (let start = 1; labels.length - start >= minLabels; start++) {
    hosts.push(labels.slice(start).join("."));
  }

  const apex = hosts[hosts.length - 1];
  if (apex && !apex.startsWith("www.")) {
    const wwwApex = `www.${apex}`;
    if (!hosts.includes(wwwApex)) hosts.push(wwwApex);
  }

  return hosts;
}

async function readLimitedBytes(
  res: Response,
  maxBytes: number,
): Promise<Buffer | null> {
  const reader = res.body?.getReader();
  if (!reader) return null;
  try {
    if (!res.ok) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) return null;
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function fetchImageDataUrl(
  url: string,
  timeoutMs: number,
): Promise<{ image: string; url: string } | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const result = await fetchPublicUrl(parsed, IMAGE_ACCEPT, FAVICON_UA, timeoutMs).catch(() => null);
  if (!result) return null;
  const bytes = await readLimitedBytes(result.res, MAX_ICON_BYTES);
  if (!bytes || bytes.length === 0) return null;
  const type = faviconType(bytes);
  return type
    ? { image: `data:${type};base64,${bytes.toString("base64")}`, url: result.url.href }
    : null;
}

export function extractIconLinksFromHtml(html: string, baseUrl: URL): string[] {
  const { document } = parseHTML(html);
  const scored: { url: string; priority: number }[] = [];
  const seen = new Set<string>();

  for (const link of document.querySelectorAll("link[rel][href]")) {
    const rel = (link.getAttribute("rel") || "").toLowerCase().trim();
    const tokens = rel.split(/\s+/);
    let priority = 0;
    if (tokens.includes("icon")) {
      priority = 1;
    } else if (
      tokens.includes("apple-touch-icon") ||
      tokens.includes("apple-touch-icon-precomposed")
    ) {
      priority = 2;
    } else if (tokens.includes("mask-icon")) {
      priority = 3;
    } else {
      continue;
    }

    const href = (link.getAttribute("href") || "").trim();
    if (!href) continue;
    try {
      const resolved = new URL(href, baseUrl);
      if (!["http:", "https:"].includes(resolved.protocol)) continue;
      if (resolved.username || resolved.password) continue;
      const hrefStr = resolved.href;
      if (seen.has(hrefStr)) continue;
      seen.add(hrefStr);
      scored.push({ url: hrefStr, priority });
    } catch {
      // Ignore malformed hrefs.
    }
  }

  scored.sort((a, b) => a.priority - b.priority);
  return scored.map((entry) => entry.url);
}

async function discoverIconsFromHomepage(
  origin: string,
  timeoutMs: number,
): Promise<string[]> {
  let parsed: URL;
  try {
    parsed = new URL("/", origin);
  } catch {
    return [];
  }
  const result = await fetchPublicUrl(parsed, HTML_ACCEPT, FAVICON_UA, timeoutMs).catch(() => null);
  if (!result) return [];
  const { res, url: finalUrl } = result;
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (
    !res.ok ||
    (contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml"))
  ) {
    await res.body?.cancel().catch(() => {});
    return [];
  }

  const reader = res.body?.getReader();
  if (!reader) return [];
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < MAX_HTML_BYTES) {
      const { value, done } = await reader.read();
      if (done) break;
      const remaining = MAX_HTML_BYTES - size;
      chunks.push(value.length > remaining ? value.subarray(0, remaining) : value);
      size += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const html = Buffer.concat(chunks).toString("utf8");
  const icons = extractIconLinksFromHtml(html, finalUrl);
  if (finalUrl.origin !== parsed.origin) {
    const redirectedFavicon = new URL("/favicon.ico", finalUrl.origin).href;
    if (!icons.includes(redirectedFavicon)) {
      icons.push(redirectedFavicon);
    }
  }
  return icons;
}

export async function downloadFavicon(
  url: string,
): Promise<{ image: string; url: string } | null> {
  const deadline = Date.now() + FAVICON_DISCOVERY_BUDGET_MS;
  const remainingTimeout = () =>
    Math.min(ATTEMPT_TIMEOUT_MS, Math.max(0, deadline - Date.now()));

  const triedImages = new Set<string>();
  const tryImage = async (
    candidateUrl: string,
  ): Promise<{ image: string; url: string } | null> => {
    if (triedImages.has(candidateUrl)) return null;
    const timeout = remainingTimeout();
    if (timeout < 500) return null;
    triedImages.add(candidateUrl);
    return fetchImageDataUrl(candidateUrl, timeout);
  };

  // 1. Always try the requested URL directly first.
  const direct = await tryImage(url);
  if (direct) return direct;

  let initial: URL;
  try {
    initial = new URL(url);
  } catch {
    return null;
  }

  // Only run domain/HTML discovery when fetching a default /favicon.ico URL.
  if (initial.pathname !== "/favicon.ico") return null;

  const hosts = candidateFaviconHosts(initial.hostname);
  for (const host of hosts) {
    if (remainingTimeout() < 500) break;
    const origin = `${initial.protocol}//${host}`;

    // Try /favicon.ico on fallback hosts (initial host was already tried above).
    const icoUrl = new URL("/favicon.ico", origin).href;
    const ico = await tryImage(icoUrl);
    if (ico) return ico;

    // Discover <link rel="icon"> / apple-touch-icon from the homepage HTML.
    const timeout = remainingTimeout();
    if (timeout < 500) break;
    const discovered = await discoverIconsFromHomepage(origin, timeout);
    for (const iconUrl of discovered.slice(0, 3)) {
      const icon = await tryImage(iconUrl);
      if (icon) return icon;
    }
  }

  return null;
}

export function faviconType(bytes: Buffer): string | null {
  const header = bytes.subarray(0, 12);
  if (header.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png";
  const icoMagic = header.subarray(0, 4).toString("hex");
  if (icoMagic === "00000100" || icoMagic === "00000200") return "image/x-icon";
  if (header.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (/^GIF8[79]a/.test(header.toString("ascii"))) return "image/gif";
  if (/^RIFF[\s\S]{4}WEBP/.test(header.toString("ascii"))) return "image/webp";
  if (header.subarray(0, 2).toString("ascii") === "BM") return "image/bmp";
  if (/^[\s\S]{4}ftyp(?:avif|avis)/.test(header.toString("ascii"))) return "image/avif";
  const headText = bytes
    .subarray(0, 1024)
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .replace(/^(?:\s|<!--[\s\S]*?-->|<\?xml[^>]*\?>|<!DOCTYPE[^>]*>)+/i, "");
  if (/^<svg[\s>]/i.test(headText)) return "image/svg+xml";
  return null;
}
