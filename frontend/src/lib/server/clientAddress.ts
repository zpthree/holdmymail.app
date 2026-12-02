import { env } from "$env/dynamic/private";
import type { RequestEvent } from "@sveltejs/kit";

const IPV4_MAPPED_PREFIX = 0xffffn << 32n;
const IPV4_MAPPED_MASK = ~0xffffffffn & ((1n << 128n) - 1n);

function parseIpv4(ip: string): number | null {
  if (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(ip)) return null;
  const parts = ip.split(".").map(Number);
  if (parts.some((n) => n < 0 || n > 255)) return null;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function parseIpv6(ip: string): bigint | null {
  if (!ip.includes(":") || !/^[0-9a-fA-F:.]+$/.test(ip)) return null;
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

function isValidIp(ip: string): boolean {
  return parseIpv4(ip) !== null || parseIpv6(ip) !== null;
}

function isTrustedPeer(peer: string, rawList: string): boolean {
  const parsedPeer = parseCanonicalIp(peer);
  if (!parsedPeer) return false;

  for (const entry of rawList.split(",").map((s) => s.trim()).filter(Boolean)) {
    const slash = entry.indexOf("/");
    if (slash !== -1) {
      const addr = entry.slice(0, slash);
      const rawBits = entry.slice(slash + 1);
      if (parsedPeer.kind === 4) {
        const base = parseIpv4(addr);
        if (base !== null) {
          const bits = parsePrefixBits(rawBits, 32);
          if (bits !== null) {
            const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
            if (((parsedPeer.value & mask) >>> 0) === ((base & mask) >>> 0)) return true;
          }
        } else {
          const base6 = parseIpv6(addr);
          const bits = parsePrefixBits(rawBits, 128);
          if (base6 !== null && bits !== null && bits >= 96 && (base6 & IPV4_MAPPED_MASK) === IPV4_MAPPED_PREFIX) {
            const v4Bits = bits - 96;
            const mask = v4Bits === 0 ? 0 : (~0 << (32 - v4Bits)) >>> 0;
            const v4Base = Number(base6 & 0xffffffffn) >>> 0;
            if (((parsedPeer.value & mask) >>> 0) === ((v4Base & mask) >>> 0)) return true;
          }
        }
      } else {
        const base = parseIpv6(addr);
        const bits = parsePrefixBits(rawBits, 128);
        if (base !== null && bits !== null) {
          const mask = bits === 0 ? 0n : (((1n << BigInt(bits)) - 1n) << BigInt(128 - bits));
          if ((parsedPeer.value & mask) === (base & mask)) return true;
        }
      }
    } else {
      const parsedEntry = parseCanonicalIp(entry);
      if (parsedEntry && parsedEntry.kind === parsedPeer.kind && parsedEntry.value === parsedPeer.value) {
        return true;
      }
    }
  }
  return false;
}

export function clientAddress(event: RequestEvent): string {
  const rawPeer = event.getClientAddress().trim();
  const forwarded = event.request.headers.get("cf-connecting-ip")?.trim() || "";
  if (isTrustedPeer(rawPeer, env.TRUSTED_PROXY_IPS || "") && isValidIp(forwarded)) {
    return forwarded;
  }
  const parsedPeer = parseCanonicalIp(rawPeer);
  if (parsedPeer?.kind === 4) {
    const v = parsedPeer.value;
    return `${(v >>> 24) & 255}.${(v >>> 16) & 255}.${(v >>> 8) & 255}.${v & 255}`;
  }
  return rawPeer;
}
