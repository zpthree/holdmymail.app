import { describe, expect, test } from "bun:test";
import { canonicalIpKey, matchesTrustedProxy, parseTrustedProxies } from "./rateLimit";

describe("rateLimit trusted proxy matching", () => {
  test("matches exact IPs, canonical IPv6, IPv4-mapped IPv6, and IPv4/IPv6 CIDR ranges", () => {
    const rules = parseTrustedProxies(
      "172.16.0.0/12, 10.0.0.0/8, 127.0.0.1, ::1, fd00::/8, ::ffff:192.168.0.0/112"
    );

    expect(matchesTrustedProxy("172.18.0.5", rules)).toBe(true);
    expect(matchesTrustedProxy("::FFFF:172.18.0.5", rules)).toBe(true);
    expect(matchesTrustedProxy("::ffff:7f00:1", rules)).toBe(true);
    expect(matchesTrustedProxy("192.168.42.9", rules)).toBe(true);
    expect(matchesTrustedProxy("::ffff:192.168.42.9", rules)).toBe(true);
    expect(matchesTrustedProxy("172.31.255.254", rules)).toBe(true);
    expect(matchesTrustedProxy("172.32.0.1", rules)).toBe(false);
    expect(matchesTrustedProxy("10.244.1.9", rules)).toBe(true);
    expect(matchesTrustedProxy("127.0.0.1", rules)).toBe(true);
    expect(matchesTrustedProxy("::1", rules)).toBe(true);
    expect(matchesTrustedProxy("0:0:0:0:0:0:0:1", rules)).toBe(true);
    expect(matchesTrustedProxy("fd12:3456::1", rules)).toBe(true);
    expect(matchesTrustedProxy("fe80::1", rules)).toBe(false);
    expect(matchesTrustedProxy("203.0.113.42", rules)).toBe(false);

    expect(canonicalIpKey("127.0.0.1")).toBe(canonicalIpKey("::ffff:7f00:1"));
    expect(canonicalIpKey("::1")).toBe(canonicalIpKey("0:0:0:0:0:0:0:1"));
    expect(canonicalIpKey("fe80::1%eth0")).toBeNull();
  });

  test("rejects malformed CIDR entries including empty prefix lengths", () => {
    const rules = parseTrustedProxies(
      "10.0.0.0/, 10.0.0.0/1e1, 10.0.0.0/0x10, 10.0.0.0/+8, not-an-ip/24, 10.0.0.0/99, 192.168.1.0/24"
    );

    expect(matchesTrustedProxy("192.168.1.44", rules)).toBe(true);
    expect(matchesTrustedProxy("192.168.2.44", rules)).toBe(false);
    expect(matchesTrustedProxy("203.0.113.10", rules)).toBe(false);
  });
});
