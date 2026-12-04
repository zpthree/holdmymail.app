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
