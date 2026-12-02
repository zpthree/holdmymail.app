import { createMiddleware } from "hono/factory";
import { getConnInfo } from "hono/bun";
import { isIP } from "node:net";

interface Ipv4CidrRule {
  network: number;
  mask: number;
}

interface Ipv6CidrRule {
  network: bigint;
  mask: bigint;
}

export interface TrustedProxyRules {
  ipv4Exact: Set<number>;
  ipv4Cidrs: Ipv4CidrRule[];
  ipv6Exact: Set<bigint>;
  ipv6Cidrs: Ipv6CidrRule[];
}

const IPV4_MAPPED_PREFIX = 0xffffn << 32n;
const IPV4_MAPPED_MASK = ~0xffffffffn & ((1n << 128n) - 1n);

function parseIpv4(ip: string): number | null {
  if (isIP(ip) !== 4) return null;
  const parts = ip.split(".").map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function parseIpv6(ip: string): bigint | null {
  if (isIP(ip) !== 6) return null;
  const halves = ip.split("::");
  if (halves.length > 2) return null;

  const parseGroups = (part: string, allowIpv4Tail: boolean): number[] | null => {
    if (!part) return [];
    const segments = part.split(":");
    const groups: number[] = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (allowIpv4Tail && i === segments.length - 1 && seg.includes(".")) {
        const v4 = parseIpv4(seg);
        if (v4 === null) return null;
        groups.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
      } else if (/^[0-9a-fA-F]{1,4}$/.test(seg)) {
        groups.push(parseInt(seg, 16));
      } else {
        return null;
      }
    }
    return groups;
  };

  let groups: number[];
  if (halves.length === 1) {
    const parsed = parseGroups(halves[0], true);
    if (!parsed || parsed.length !== 8) return null;
    groups = parsed;
  } else {
    const left = parseGroups(halves[0], false);
    const right = parseGroups(halves[1], true);
    if (!left || !right || left.length + right.length >= 8) return null;
    const zeros = new Array<number>(8 - left.length - right.length).fill(0);
    groups = [...left, ...zeros, ...right];
  }

  let value = 0n;
  for (const g of groups) {
    value = (value << 16n) | BigInt(g);
  }
  return value;
}

function parseCanonicalIp(ip: string): { kind: 4; value: number } | { kind: 6; value: bigint } | null {
  const v4 = parseIpv4(ip);
  if (v4 !== null) return { kind: 4, value: v4 };
  const v6 = parseIpv6(ip);
  if (v6 === null) return null;
  if ((v6 & IPV4_MAPPED_MASK) === IPV4_MAPPED_PREFIX) {
    return { kind: 4, value: Number(v6 & 0xffffffffn) >>> 0 };
  }
  return { kind: 6, value: v6 };
}

function parsePrefixBits(raw: string, max: number): number | null {
  if (!/^(?:0|[1-9]\d*)$/.test(raw)) return null;
  const bits = Number(raw);
  return bits >= 0 && bits <= max ? bits : null;
}

export function parseTrustedProxies(raw: string): TrustedProxyRules {
  const ipv4Exact = new Set<number>();
  const ipv4Cidrs: Ipv4CidrRule[] = [];
  const ipv6Exact = new Set<bigint>();
  const ipv6Cidrs: Ipv6CidrRule[] = [];

  for (const entry of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const slash = entry.indexOf("/");
    if (slash !== -1) {
      const addr = entry.slice(0, slash);
      const rawBits = entry.slice(slash + 1);
      const v4 = parseIpv4(addr);
      if (v4 !== null) {
        const bits = parsePrefixBits(rawBits, 32);
        if (bits !== null) {
          const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
          ipv4Cidrs.push({ network: (v4 & mask) >>> 0, mask });
        }
        continue;
      }
      const v6 = parseIpv6(addr);
      if (v6 !== null) {
        const bits = parsePrefixBits(rawBits, 128);
        if (bits !== null) {
          if (bits >= 96 && (v6 & IPV4_MAPPED_MASK) === IPV4_MAPPED_PREFIX) {
            const v4Bits = bits - 96;
            const v4Mask = v4Bits === 0 ? 0 : (~0 << (32 - v4Bits)) >>> 0;
            const v4Base = Number(v6 & 0xffffffffn) >>> 0;
            ipv4Cidrs.push({ network: (v4Base & v4Mask) >>> 0, mask: v4Mask });
          } else {
            const mask = bits === 0 ? 0n : (((1n << BigInt(bits)) - 1n) << BigInt(128 - bits));
            ipv6Cidrs.push({ network: v6 & mask, mask });
          }
        }
      }
    } else {
      const parsed = parseCanonicalIp(entry);
      if (!parsed) continue;
      if (parsed.kind === 4) {
        ipv4Exact.add(parsed.value);
      } else {
        ipv6Exact.add(parsed.value);
      }
    }
  }
  return { ipv4Exact, ipv4Cidrs, ipv6Exact, ipv6Cidrs };
}

const trusted = parseTrustedProxies(process.env.TRUSTED_PROXY_IPS || "");

export function matchesTrustedProxy(peer: string, rules: TrustedProxyRules = trusted): boolean {
  const parsed = parseCanonicalIp(peer);
  if (!parsed) return false;
  if (parsed.kind === 4) {
    if (rules.ipv4Exact.has(parsed.value)) return true;
    return rules.ipv4Cidrs.some((rule) => ((parsed.value & rule.mask) >>> 0) === rule.network);
  }
  if (rules.ipv6Exact.has(parsed.value)) return true;
  return rules.ipv6Cidrs.some((rule) => (parsed.value & rule.mask) === rule.network);
}

export function canonicalIpKey(ip: string): string | null {
  const parsed = parseCanonicalIp(ip);
  if (!parsed) return null;
  return parsed.kind === 4 ? `4:${parsed.value}` : `6:${parsed.value.toString(16)}`;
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
    const rawPeer = getConnInfo(c).remote.address?.trim() || "";
    const forwarded = c.req.header("CF-Connecting-IP")?.trim() || "";
    const forwardedKey = matchesTrustedProxy(rawPeer) ? canonicalIpKey(forwarded) : null;
    const ip = forwardedKey ?? canonicalIpKey(rawPeer) ?? (rawPeer || "unknown");
    const count = counts.get(ip) || 0;
    if (count >= max || (!count && counts.size >= 100_000)) {
      c.header("Retry-After", String(60 - Math.floor(Date.now() / 1000) % 60));
      return c.json({ error: "Too many requests" }, 429);
    }
    counts.set(ip, count + 1);
    await next();
  });
}
