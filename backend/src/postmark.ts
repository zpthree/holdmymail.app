const POSTMARK_API = "https://api.postmarkapp.com";

export interface PostmarkEmailPayload {
  From: string;
  To: string;
  Subject: string;
  HtmlBody?: string;
  TextBody?: string;
  MessageStream?: string;
  Metadata?: Record<string, string>;
}

export function getPostmarkToken(): string | undefined {
  return process.env.POSTMARK_SERVER_TOKEN?.trim() || undefined;
}

export function requirePostmarkToken(
  message = "POSTMARK_SERVER_TOKEN environment variable is required",
): string {
  const token = getPostmarkToken();
  if (!token) {
    throw new Error(message);
  }
  return token;
}

export async function sendPostmarkEmail(
  payload: PostmarkEmailPayload,
  options: { token?: string; timeoutMs?: number } = {},
): Promise<Response> {
  const token = options.token ?? requirePostmarkToken();
  return fetch(`${POSTMARK_API}/email`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Postmark-Server-Token": token,
    },
    signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    body: JSON.stringify({
      MessageStream: "outbound",
      ...payload,
    }),
  });
}

export async function postmarkGetJson<T>(
  path: string,
  options: { token?: string; timeoutMs?: number } = {},
): Promise<T> {
  const token = options.token ?? requirePostmarkToken();
  const res = await fetch(`${POSTMARK_API}${path}`, {
    headers: {
      Accept: "application/json",
      "X-Postmark-Server-Token": token,
    },
    signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Postmark ${path} failed (${res.status}): ${body}`);
  }
  return res.json() as Promise<T>;
}
