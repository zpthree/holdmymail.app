import { getServerApiBaseUrl } from "$lib/api";
import type { RequestHandler } from "./$types";

const FORWARDED_REQUEST_HEADERS = [
  "content-type",
  "accept",
  "authorization",
  "mcp-protocol-version",
  "mcp-session-id",
  "last-event-id",
  "origin",
  "access-control-request-method",
  "access-control-request-headers",
];

const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "allow",
  "retry-after",
  "mcp-session-id",
  "www-authenticate",
  "cache-control",
  "access-control-allow-origin",
  "access-control-allow-methods",
  "access-control-allow-headers",
  "vary",
];

function jsonRpcError(status: number, code: number, message: string): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code, message },
      id: null,
    }),
    {
      status,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
    },
  );
}

const proxyMcp: RequestHandler = async ({ request, url, fetch }) => {
  const base = getServerApiBaseUrl();
  if (!base) {
    return jsonRpcError(503, -32000, "MCP backend is not configured.");
  }

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${base.replace(/\/+$/, "")}/mcp${url.search}`, {
      method: request.method,
      headers,
      body:
        request.method === "GET" ||
        request.method === "HEAD" ||
        request.method === "OPTIONS"
          ? undefined
          : request.body,
      duplex: "half",
      credentials: "omit",
      redirect: "error",
      signal: request.signal,
    } as RequestInit);
  } catch {
    return jsonRpcError(502, -32000, "Could not reach the Hold My Mail API.");
  }

  const responseHeaders = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
};

export {
  proxyMcp as GET,
  proxyMcp as POST,
  proxyMcp as DELETE,
  proxyMcp as OPTIONS,
  proxyMcp as fallback,
};
