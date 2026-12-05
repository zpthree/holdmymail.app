/**
 * Return a normalized http(s) URL string, or null for any non-http(s) or invalid URL.
 */
export function safeHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

/**
 * Return a JPEG data URL only if it matches the strict base64 JPEG prefix.
 */
export function safeScreenshotUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  return raw.startsWith("data:image/jpeg;base64,") ? raw : null;
}

/**
 * Validate a relative same-origin path (for ?next= and ?from= redirects/links).
 * Rejects protocol-relative URLs (`//...`), backslash paths (`/\...`), and control characters.
 */
export function safeRelativePath(
  candidate: string | null | undefined,
  fallback = "/",
): string {
  if (!candidate || typeof candidate !== "string") return fallback;
  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return fallback;
  }
  try {
    const resolved = new URL(trimmed, "https://local.invalid");
    if (resolved.origin !== "https://local.invalid" || resolved.pathname.startsWith("//")) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Return a clean display hostname (without leading "www."), falling back to the raw string.
 */
export function displayHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
