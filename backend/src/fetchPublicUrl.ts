import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export function parseHttpUrl(
  raw: unknown,
  options?: { rejectCredentials?: boolean },
): URL | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (options?.rejectCredentials && (parsed.username || parsed.password)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isHtmlContentType(res: Response): boolean {
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  return (
    !contentType ||
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml+xml")
  );
}

export async function readResponseBytes(
  res: Response,
  maxBytes: number,
  mode: "reject" | "truncate" = "reject",
): Promise<Buffer | null> {
  const reader = res.body?.getReader();
  if (!reader) return null;
  try {
    if (!res.ok) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      if (mode === "reject") {
        size += value.byteLength;
        if (size > maxBytes) return null;
        chunks.push(value);
      } else {
        const remaining = maxBytes - size;
        if (remaining <= 0) break;
        const slice =
          value.byteLength > remaining ? value.subarray(0, remaining) : value;
        chunks.push(slice);
        size += slice.byteLength;
        if (size >= maxBytes) break;
      }
    }
    return Buffer.concat(chunks);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function readResponseText(
  res: Response,
  maxBytes: number,
): Promise<string> {
  const bytes = await readResponseBytes(res, maxBytes, "truncate");
  return bytes ? new TextDecoder("utf-8", { fatal: false }).decode(bytes) : "";
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }
  const version = isIP(normalized);
  if (version === 4) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4) return true;
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && ((b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) return true;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    // Only ordinary global unicast addresses, excluding transition and reserved prefixes.
    return !/^[23][a-f0-9]{3}:/.test(normalized) ||
      /^(?:2001:(?:[0-1]?[a-f0-9]{1,2}|db8):|2001::|2002:|3fff:)/.test(normalized);
  }
  return true;
}

async function publicAddresses(url: URL): Promise<string[]> {
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || url.username || url.password || /(?:^|\.)(localhost|local|internal)$/.test(host)) return [];
  if (isIP(host)) return isPrivateOrReservedIp(host) ? [] : [host];
  let records: { address: string }[];
  try {
    records = await lookup(host, { all: true });
  } catch {
    return [];
  }
  if (!records.length || records.some(record => isPrivateOrReservedIp(record.address))) return [];
  const unique = [...new Set(records.map(record => record.address))];
  // Prefer IPv4 first so hosts without IPv6 routing don't stall on an unreachable AAAA record.
  return unique.sort((a, b) => (isIP(a) === 4 ? 0 : 1) - (isIP(b) === 4 ? 0 : 1));
}

async function fetchAtAddresses(
  current: URL,
  addresses: string[],
  accept: string,
  userAgent: string,
  signal: AbortSignal,
): Promise<Response | null> {
  const serverName = current.hostname.replace(/^\[|\]$/g, "");
  for (const address of addresses.slice(0, 3)) {
    const endpoint = new URL(current);
    endpoint.hostname = isIP(address) === 6 ? `[${address}]` : address;
    try {
      return await fetch(endpoint, {
        proxy: "",
        keepalive: false,
        tls: { serverName },
        headers: { Host: current.host, "User-Agent": userAgent, Accept: accept },
        redirect: "manual",
        signal,
      });
    } catch {
      if (signal.aborted) return null;
    }
  }
  return null;
}

export async function fetchPublicUrl(
  initial: URL,
  accept: string,
  userAgent: string,
  timeoutMs = 8000,
) {
  let current = initial;
  const signal = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop <= 5; hop++) {
    if (!["http:", "https:"].includes(current.protocol)) return null;
    const addresses = await publicAddresses(current);
    if (!addresses.length) return null;
    const res = await fetchAtAddresses(current, addresses, accept, userAgent, signal);
    if (!res) return null;
    if (res.status < 300 || res.status >= 400) return { res, url: current };
    await res.body?.cancel();
    const location = res.headers.get("location");
    if (!location) return null;
    current = new URL(location, current);
  }
  return null;
}
