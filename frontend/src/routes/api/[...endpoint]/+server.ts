import { error } from "@sveltejs/kit";
import { INTERNAL_API_URL, PUBLIC_API_URL } from "$lib/api";
import { AUTH_TOKEN_COOKIE, AUTH_USER_ID_COOKIE } from "$lib/auth-cookies";
import type { RequestHandler } from "./$types";

function matchesOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (origin === url.origin) return true;
  if (import.meta.env.DEV) {
    const rawProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const proto =
      rawProto === "http" || rawProto === "https" ? `${rawProto}:` : null;
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    const host = forwardedHost || request.headers.get("host");
    if (host && (forwardedHost || proto)) {
      const scheme = proto || url.protocol;
      if (origin === `${scheme}//${host}`) {
        return true;
      }
    }
  }
  return false;
}

const proxy: RequestHandler = async ({ request, url, cookies, fetch }) => {
  const session = cookies.get(AUTH_TOKEN_COOKIE) ?? cookies.get("hmm_token");
  const userId = cookies.get(AUTH_USER_ID_COOKIE);
  if (!session || !userId || request.headers.get("x-session-user") !== userId) error(401);
  if (!matchesOrigin(request, url)) error(403);

  const path = url.pathname.slice("/api".length);
  if (!/^\/[a-zA-Z0-9/_-]+$/.test(path)) error(404);
  const account = /^\/auth\/(?:[a-f0-9]{24}|users|logout)$/i.test(path);
  const adminMail = path === "/mail/replay" || path === "/mail/deliver-digests";
  if (!account && !adminMail && !/^\/(billing|public|sender|email|tag|digest|link)(\/|$)/.test(path)) error(404);
  const base = INTERNAL_API_URL || PUBLIC_API_URL || (import.meta.env.DEV ? "http://localhost:3000" : "");
  if (!base) error(503);
  const logout = request.method === "POST" && path === "/auth/logout";
  const headers = { "content-type": "application/json", "cache-control": "private, no-store" };
  if (logout) {
    cookies.delete(AUTH_TOKEN_COOKIE, { path: "/" });
    cookies.delete("hmm_token", { path: "/" });
  }
  let upstream: Response;
  try {
    upstream = await fetch(base.replace(/\/+$/, "") + path + url.search, {
      method: request.method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}` },
      body: request.body,
      duplex: "half",
      credentials: "omit",
      redirect: "error",
      signal: request.signal,
    } as RequestInit);
  } catch {
    if (logout) {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }
    error(502, "API unavailable");
  }
  if (upstream.status !== 204 && !upstream.headers.get("content-type")?.includes("application/json")) {
    await upstream.body?.cancel();
    if (logout) {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }
    error(502, "API unavailable");
  }
  return new Response(upstream.body, { status: upstream.status, headers });
};

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
