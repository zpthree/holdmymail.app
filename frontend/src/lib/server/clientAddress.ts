import { env } from "$env/dynamic/private";
import type { RequestEvent } from "@sveltejs/kit";

function parseIpv4(ip: string): number | null {
  if (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(ip)) return null;
  const parts = ip.split(".").map(Number);
  if (parts.some((n) => n < 0 || n > 255)) return null;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function isValidIpv6(ip: string): boolean {
  if (!ip.includes(":") || !/^[0-9a-fA-F:.]+$/.test(ip)) return false;
  const halves = ip.split("::");
  if (halves.length > 2) return false;

  const parseGroups = (part: string, allowIpv4Tail: boolean): number | null => {
    if (!part) return 0;
    const segments = part.split(":");
    let count = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (allowIpv4Tail && i === segments.length - 1 && seg.includes(".")) {
        if (parseIpv4(seg) === null) return null;
        count += 2;
      } else if (/^[0-9a-fA-F]{1,4}$/.test(seg)) {
        count += 1;
      } else {
        return null;
      }
    }
    return count;
  };

  if (halves.length === 1) {
    return parseGroups(halves[0], true) === 8;
  }
  const left = parseGroups(halves[0], false);
  const right = parseGroups(halves[1], true);
  return left !== null && right !== null && left + right < 8;
}

function isValidIp(ip: string): boolean {
  return parseIpv4(ip) !== null || isValidIpv6(ip);
}

function isTrustedPeer(peer: string, rawList: string): boolean {
  for (const entry of rawList.split(",").map((s) => s.trim()).filter(Boolean)) {
    const slash = entry.indexOf("/");
    if (slash > 0) {
      const base = parseIpv4(entry.slice(0, slash));
      const peerNum = parseIpv4(peer);
      const bits = Number(entry.slice(slash + 1));
      if (base !== null && peerNum !== null && Number.isInteger(bits) && bits >= 0 && bits <= 32) {
        const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
        if (((peerNum & mask) >>> 0) === ((base & mask) >>> 0)) return true;
      }
    } else if (entry === peer) {
      return true;
    }
  }
  return false;
}

export function clientAddress(event: RequestEvent): string {
  const peer = event.getClientAddress().replace(/^::ffff:/, "");
  const forwarded = event.request.headers.get("cf-connecting-ip")?.trim() || "";
  return isTrustedPeer(peer, env.TRUSTED_PROXY_IPS || "") && isValidIp(forwarded)
    ? forwarded
    : peer;
}
