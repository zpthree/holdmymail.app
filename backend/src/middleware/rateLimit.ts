import { createMiddleware } from "hono/factory";
import { getConnInfo } from "hono/bun";
import { isIP } from "node:net";

interface CidrRule {
  network: number;
  mask: number;
}

function parseIpv4(ip: string): number | null {
  if (isIP(ip) !== 4) return null;
  const parts = ip.split(".").map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

export function parseTrustedProxies(raw: string): { exact: Set<string>; cidrs: CidrRule[] } {
  const exact = new Set<string>();
  const cidrs: CidrRule[] = [];
  for (const entry of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const slash = entry.indexOf("/");
    if (slash > 0) {
      const base = parseIpv4(entry.slice(0, slash));
      const bits = Number(entry.slice(slash + 1));
      if (base !== null && Number.isInteger(bits) && bits >= 0 && bits <= 32) {
        const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
        cidrs.push({ network: (base & mask) >>> 0, mask });
      }
    } else {
      exact.add(entry);
    }
  }
  return { exact, cidrs };
}

const trusted = parseTrustedProxies(process.env.TRUSTED_PROXY_IPS || "");

export function matchesTrustedProxy(
  peer: string,
  rules: { exact: Set<string>; cidrs: CidrRule[] } = trusted
): boolean {
  if (rules.exact.has(peer)) return true;
  if (rules.cidrs.length === 0) return false;
  const ipNum = parseIpv4(peer);
  if (ipNum === null) return false;
  return rules.cidrs.some((rule) => ((ipNum & rule.mask) >>> 0) === rule.network);
}

// Use a bounded, per-process minute window. Only a configured ingress may assert client IP.
export function rateLimit(max: number) {
  let window = -1;
  const counts = new Map<string, number>();
  return createMiddleware(async (c, next) => {
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== window) {
      counts.clear();
      window = minute;
    }
    const peer = getConnInfo(c).remote.address?.replace(/^::ffff:/, "") || "unknown";
    const forwarded = c.req.header("CF-Connecting-IP")?.trim() || "";
    const ip = matchesTrustedProxy(peer) && isIP(forwarded) ? forwarded : peer;
    const count = counts.get(ip) || 0;
    if (count >= max || (!count && counts.size >= 100_000)) {
      c.header("Retry-After", String(60 - Math.floor(Date.now() / 1000) % 60));
      return c.json({ error: "Too many requests" }, 429);
    }
    counts.set(ip, count + 1);
    await next();
  });
}
