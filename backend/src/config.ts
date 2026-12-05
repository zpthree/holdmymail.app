export function getFrontendUrl(fallback = "http://localhost:5173"): string {
  return (process.env.FRONTEND_URL || fallback).replace(/\/+$/, "");
}

export function frontendUrl(path = ""): string {
  return `${getFrontendUrl()}${path}`;
}

export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function sanitizeTimeZone(tz: string | undefined): string | undefined;
export function sanitizeTimeZone(tz: string | undefined, fallback: string): string;
export function sanitizeTimeZone(
  tz: string | undefined,
  fallback?: string,
): string | undefined {
  if (tz && isValidTimeZone(tz)) return tz;
  return fallback;
}

export const CONTROL_OR_FORMAT_RE = /[\p{Cc}\p{Cf}]/u;
export const CONTROL_OR_FORMAT_GLOBAL_RE = /[\p{Cc}\p{Cf}]/gu;

export function sanitizeDisplayName(name?: string | null): string | undefined {
  if (typeof name !== "string") return undefined;
  const cleaned = name
    .replace(CONTROL_OR_FORMAT_GLOBAL_RE, "")
    .trim()
    .replace(/\s+/g, " ");
  return cleaned || undefined;
}
