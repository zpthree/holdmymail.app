import { describe, expect, test } from "bun:test";
import { matchesTrustedProxy, parseTrustedProxies } from "./rateLimit";

describe("rateLimit trusted proxy matching", () => {
  test("matches exact IPs and IPv4 CIDR ranges", () => {
    const rules = parseTrustedProxies("172.16.0.0/12, 10.0.0.0/8, 127.0.0.1, ::1");

    expect(matchesTrustedProxy("172.18.0.5", rules)).toBe(true);
    expect(matchesTrustedProxy("172.31.255.254", rules)).toBe(true);
    expect(matchesTrustedProxy("172.32.0.1", rules)).toBe(false);
    expect(matchesTrustedProxy("10.244.1.9", rules)).toBe(true);
    expect(matchesTrustedProxy("127.0.0.1", rules)).toBe(true);
    expect(matchesTrustedProxy("::1", rules)).toBe(true);
    expect(matchesTrustedProxy("203.0.113.42", rules)).toBe(false);
  });

  test("ignores malformed CIDR entries safely", () => {
    const rules = parseTrustedProxies("not-an-ip/24, 10.0.0.0/99, 192.168.1.0/24");

    expect(matchesTrustedProxy("192.168.1.44", rules)).toBe(true);
    expect(matchesTrustedProxy("192.168.2.44", rules)).toBe(false);
  });
});
