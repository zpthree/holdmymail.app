import { building } from "$app/environment";
import { clientAddress } from "$lib/server/clientAddress";
import type { Handle, HandleFetch } from "@sveltejs/kit";
import { INTERNAL_API_URL, PUBLIC_API_URL } from "$lib/api";

export const handle: Handle = async ({ event, resolve }) => {
  const hadAuthCookie = Boolean(event.cookies.get("hmm_session") || event.cookies.get("hmm_token"));
  const response = await resolve(event, { filterSerializedResponseHeaders: name => name === "content-type" });
  if (
    hadAuthCookie ||
    event.cookies.get("hmm_session") ||
    event.cookies.get("hmm_token") ||
    event.url.pathname === "/auth/logout"
  ) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
};

// Load functions call the API by its public URL (so SSR responses can be
// reused on hydration); on the server, route those calls over the internal network.
export const handleFetch: HandleFetch = ({ event, request, fetch }) => {
  if (INTERNAL_API_URL && PUBLIC_API_URL) {
    try {
      const publicUrl = new URL(PUBLIC_API_URL);
      const reqUrl = new URL(request.url);
      const basePath = publicUrl.pathname.replace(/\/+$/, "");
      if (
        reqUrl.origin === publicUrl.origin &&
        (basePath === "" ||
          reqUrl.pathname === basePath ||
          reqUrl.pathname.startsWith(`${basePath}/`))
      ) {
        const suffix = `${reqUrl.pathname.slice(basePath.length)}${reqUrl.search}`;
        const internalBase = INTERNAL_API_URL.replace(/\/+$/, "");
        request = new Request(`${internalBase}${suffix}`, request);
      }
    } catch {
      // Ignore malformed URLs and pass request through unchanged
    }
  }
  const backend = INTERNAL_API_URL || PUBLIC_API_URL || (import.meta.env.DEV ? "http://localhost:3000" : "");
  if (!building) {
    try {
      const reqUrl = new URL(request.url);
      if (!event.isSubRequest && reqUrl.origin === event.url.origin && reqUrl.pathname.startsWith("/api/")) {
        request.headers.set("CF-Connecting-IP", clientAddress(event));
      } else if (backend) {
        const backendUrl = new URL(backend);
        if (reqUrl.origin === backendUrl.origin && reqUrl.origin !== event.url.origin) {
          request.headers.set("CF-Connecting-IP", clientAddress(event));
        }
      }
    } catch {
      // Ignore malformed URLs and pass request through unchanged
    }
  }
  return fetch(request);
};
