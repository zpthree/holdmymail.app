import { env } from "$env/dynamic/private";
import type { RequestEvent } from "@sveltejs/kit";

export function clientAddress(event: RequestEvent): string {
  const peer = event.getClientAddress().replace(/^::ffff:/, "");
  const trustedPeers = (env.TRUSTED_PROXY_IPS || "").split(",").map(ip => ip.trim());
  const forwarded = event.request.headers.get("cf-connecting-ip") || "";
  return trustedPeers.includes(peer) && forwarded.length > 0 && forwarded.length <= 45 ? forwarded : peer;
}
