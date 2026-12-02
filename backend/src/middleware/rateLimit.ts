import { createMiddleware } from "hono/factory";
import { getConnInfo } from "hono/bun";
import { isIP } from "node:net";

const trustedPeers = new Set((process.env.TRUSTED_PROXY_IPS || "").split(",").map(ip => ip.trim()));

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
    const forwarded = c.req.header("CF-Connecting-IP") || "";
    const ip = trustedPeers.has(peer) && isIP(forwarded) ? forwarded : peer;
    const count = counts.get(ip) || 0;
    if (count >= max || (!count && counts.size >= 100_000)) {
      c.header("Retry-After", String(60 - Math.floor(Date.now() / 1000) % 60));
      return c.json({ error: "Too many requests" }, 429);
    }
    counts.set(ip, count + 1);
    await next();
  });
}
