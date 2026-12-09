import { error } from "@sveltejs/kit";
import { getServerApiBaseUrl } from "$lib/api";
import {
  AUTH_TOKEN_COOKIE,
  AUTH_USER_ID_COOKIE,
  LEGACY_AUTH_TOKEN_COOKIE,
} from "$lib/auth-cookies";
import { clearAllAuthCookies } from "$lib/server/authCookies";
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
  const session =
    cookies.get(AUTH_TOKEN_COOKIE) ?? cookies.get(LEGACY_AUTH_TOKEN_COOKIE);
  const userId = cookies.get(AUTH_USER_ID_COOKIE);
  if (!session || !userId || request.headers.get("x-session-user") !== userId) error(401);
  if (!matchesOrigin(request, url)) error(403);

  const path = url.pathname.slice("/api".length);
  if (!/^\/[a-zA-Z0-9/_-]+$/.test(path)) error(404);
  const account = /^\/auth\/(?:[a-f0-9]{24}|users|logout)$/i.test(path);
  const adminMail = path === "/mail/replay" || path === "/mail/deliver-digests";
  if (!account && !adminMail && !/^\/(billing|public|sender|email|tag|digest|link|search|api-keys|document)(\/|$)/.test(path)) error(404);
  const base = getServerApiBaseUrl();
  if (!base) error(503);
  const logout = request.method === "POST" && path === "/auth/logout";
  const headers = { "content-type": "application/json", "cache-control": "private, no-store" };
  if (logout) {
    clearAllAuthCookies(cookies);
  }
  const traceRefresh = request.method === "POST" && /^\/sender\/[^/]+\/favicon$/.test(path);
  const ray = request.headers.get("cf-ray") ?? "";
  const rayId = /^[a-f0-9]{16,32}-[a-z]{3}$/i.test(ray) ? ray : undefined;
  const started = Date.now();
  if (traceRefresh) console.info("[favicon refresh] proxy received", { rayId });
  let upstream: Response;
  try {
    upstream = await fetch(base.replace(/\/+$/, "") + path + url.search, {
      method: request.method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session}`,
        ...(traceRefresh && rayId ? { "CF-Ray": rayId } : {}),
      },
      body: request.body,
      duplex: "half",
      credentials: "omit",
      redirect: "error",
      signal: request.signal,
    } as RequestInit);
    if (traceRefresh) console.info("[favicon refresh] API headers received", {
      rayId, status: upstream.status, elapsedMs: Date.now() - started,
    });
  } catch (cause) {
    // Log transport codes only. Request headers contain the session credential.
    const code = cause instanceof Error && cause.cause && typeof cause.cause === "object" && "code" in cause.cause
      ? cause.cause.code : undefined;
    console.error("[api proxy] Upstream request failed", request.method, path, code ?? "fetch error", rayId);
    if (logout) {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }
    return new Response(JSON.stringify({ error: "Could not reach the API." }), { status: 502, headers });
  }
  if (upstream.status !== 204 && !upstream.headers.get("content-type")?.includes("application/json")) {
    await upstream.body?.cancel();
    if (logout) {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }
    console.error("[api proxy] Unexpected upstream content type", request.method, path,
      upstream.status, upstream.headers.get("content-type"));
    const status = upstream.status >= 400 ? upstream.status : 502;
    const message = upstream.status === 404 ? "API endpoint or resource not found (404)." :
      `Unexpected API response (HTTP ${upstream.status}).`;
    return new Response(JSON.stringify({ error: message }), { status, headers });
  }
  return new Response(upstream.body, { status: upstream.status, headers });
};

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
