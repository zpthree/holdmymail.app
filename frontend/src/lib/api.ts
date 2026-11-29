import { browser } from "$app/environment";

export const PUBLIC_API_URL = import.meta.env.VITE_API_URL || "";
export const INTERNAL_API_URL =
  (
    globalThis as typeof globalThis & {
      process?: { env?: Record<string, string | undefined> };
    }
  ).process?.env?.INTERNAL_API_URL || "";
const DEFAULT_DEV_API_URL = "http://localhost:3000";

interface ApiOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
}

export async function api<T>(
  endpoint: string,
  options: ApiOptions = {},
): Promise<T> {
  const baseUrl = browser
    ? PUBLIC_API_URL || (import.meta.env.DEV ? DEFAULT_DEV_API_URL : "")
    : INTERNAL_API_URL ||
      PUBLIC_API_URL ||
      (import.meta.env.DEV ? DEFAULT_DEV_API_URL : "");

  if (!baseUrl) {
    throw new Error(
      "Configure VITE_API_URL for browser requests and INTERNAL_API_URL for server-side requests.",
    );
  }

  const { method = "GET", body, token } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error || "Something went wrong");
  }

  return data;
}

/** Paginated response shape returned by list endpoints when ?limit= is used */
export interface PaginatedResponse<T> {
  items: T[];
  cursor: string;
  hasMore: boolean;
}

// Auth API
export const authApi = {
  register: (email: string, password: string, username: string) =>
    api<{ id: string; email: string; username: string }>("/auth/register", {
      method: "POST",
      body: { email, password, username },
    }),

  login: (email: string, password: string) =>
    api<{ token: string; userId: string }>("/auth/login", {
      method: "POST",
      body: { email, password },
    }),

  logout: (token: string) =>
    api<{ message: string }>("/auth/logout", {
      method: "POST",
      token,
    }),

  getUser: (id: string, token: string) =>
    api<{
      id: string;
      email: string;
      username: string;
      deliveryEmail: string;
      digestFrequency: string;
      digestDay: string;
      digestTime: string;
      timezone: string;
      linksPublic: boolean;
      createdAt: number;
      isAdmin: boolean;
    }>(`/auth/${id}`, { token }),

  updateUser: (
    id: string,
    data: {
      email?: string;
      password?: string;
      currentPassword?: string;
      deliveryEmail?: string;
      digestFrequency?: string;
      digestDay?: string;
      digestTime?: string;
      timezone?: string;
      linksPublic?: boolean;
    },
    token: string,
  ) =>
    api<{ id: string; email: string }>(`/auth/${id}`, {
      method: "PUT",
      body: data,
      token,
    }),

  deleteUser: (id: string, token: string) =>
    api<{ message: string }>(`/auth/${id}`, { method: "DELETE", token }),

  /** Mint a new independent token using an existing valid token */
  mintToken: (token: string) =>
    api<{ token: string; userId: string }>("/auth/token", {
      method: "POST",
      token,
    }),

  verifyEmail: (token: string) =>
    api<{ message: string }>("/auth/verify-email", {
      method: "POST",
      body: { token },
    }),

  resendVerification: (email: string) =>
    api<{ message: string }>("/auth/resend-verification", {
      method: "POST",
      body: { email },
    }),

  forgotPassword: (email: string) =>
    api<{ message: string }>("/auth/forgot-password", {
      method: "POST",
      body: { email },
    }),

  resetPassword: (token: string, password: string) =>
    api<{ message: string }>("/auth/reset-password", {
      method: "POST",
      body: { token, password },
    }),
};

// Email types
export interface Email {
  _id: string;
  userId: string;
  senderId?: string;
  fromEmail: string;
  fromName: string;
  to: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  date: string;
  messageId: string;
  scheduledFor?: number;
  read: boolean;
  delivered: boolean;
  _creationTime: number;
}

// Tag types
export interface Tag {
  _id: string;
  userId: string;
  name: string;
  color?: string;
  _creationTime: number;
}

// Sender types
export interface Sender {
  _id: string;
  userId: string;
  email: string;
  name: string;
  color: string;
  tags: Tag[];
  digestFrequency?: string;
  digestDay?: string;
  digestTime?: string;
  _creationTime: number;
}

// Email API
export const emailApi = {
  list: (token: string) => api<Email[]>("/email", { token }),

  listPaginated: (token: string, limit = 25, cursor?: string) =>
    api<PaginatedResponse<Email>>(
      `/email?limit=${limit}${cursor ? `&cursor=${cursor}` : ""}`,
      { token },
    ),

  countUnread: (token: string) =>
    api<{ count: number }>("/email/unread-count", { token }),

  get: (id: string, token: string) => api<Email>(`/email/${id}`, { token }),

  delete: (id: string, token: string) =>
    api<{ message: string }>(`/email/${id}`, { method: "DELETE", token }),

  markRead: (id: string, token: string) =>
    api<Email>(`/email/${id}/read`, { method: "PATCH", token }),

  schedule: (emailIds: string[], scheduledFor: string, token: string) =>
    api<{ scheduled: number }>("/email/schedule", {
      method: "POST",
      body: { emailIds, scheduledFor },
      token,
    }),

  bulkDelete: (ids: string[], token: string) =>
    api<{ deleted: number }>("/email/bulk", {
      method: "DELETE",
      body: { ids },
      token,
    }),
};

/** Lightweight email listing (no bodies) used on source pages */
export interface EmailSummary {
  _id: string;
  subject: string;
  date: string;
  read: boolean;
  _creationTime: number;
}

// Sender API
export const senderApi = {
  list: (token: string) => api<Sender[]>("/sender", { token }),

  get: (id: string, token: string) => api<Sender>(`/sender/${id}`, { token }),

  listEmails: (id: string, token: string) =>
    api<EmailSummary[]>(`/sender/${id}/emails`, { token }),

  create: (
    data: { email: string; name: string; tags?: string[] },
    token: string,
  ) => api<Sender>("/sender", { method: "POST", body: data, token }),

  update: (
    id: string,
    data: {
      email?: string;
      name?: string;
      color?: string;
      tags?: string[];
      digestFrequency?: string;
      digestDay?: string;
      digestTime?: string;
    },
    token: string,
  ) => api<Sender>(`/sender/${id}`, { method: "PUT", body: data, token }),

  delete: (id: string, token: string) =>
    api<{ message: string }>(`/sender/${id}`, { method: "DELETE", token }),
};

// Link types
export interface Link {
  screenshot?: string;
  _id: string;
  userId: string;
  url: string;
  title?: string;
  description?: string;
  tags: Tag[];
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogSiteName?: string;
  favicon?: string;
  hidden?: boolean;
  _creationTime: number;
}

/** Tag as embedded on links/senders */
export type LinkTag = Pick<Tag, "_id" | "name" | "color">;

/** Link as returned by the public feed (no owner fields) */
export type PublicLink = Omit<Link, "userId" | "hidden" | "screenshot" | "tags"> & {
  tags: LinkTag[];
};

function linkListQuery(limit: number, cursor?: string, tags: string[] = []) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  for (const tag of tags) params.append("tag", tag);
  return params.toString();
}

// Link API
export const linkApi = {
  list: (token: string) => api<Link[]>("/link", { token }),

  listPaginated: (
    token: string,
    limit = 25,
    cursor?: string,
    tags: string[] = [],
  ) =>
    api<PaginatedResponse<Link>>(
      `/link?${linkListQuery(limit, cursor, tags)}`,
      { token },
    ),

  /** Tags used across the user's links */
  listTags: (token: string) => api<LinkTag[]>("/link/tags", { token }),

  get: (id: string, token: string) => api<Link>(`/link/${id}`, { token }),

  create: (
    data: {
      url: string;
      title?: string;
      description?: string;
      tags?: string[];
    },
    token: string,
  ) => api<Link>("/link", { method: "POST", body: data, token }),

  update: (
    id: string,
    data: {
      url?: string;
      title?: string;
      description?: string;
      tags?: string[];
      hidden?: boolean;
    },
    token: string,
  ) => api<Link>(`/link/${id}`, { method: "PUT", body: data, token }),

  bulkSetHidden: (ids: string[], hidden: boolean, token: string) =>
    api<{ updated: number }>("/link/bulk/visibility", {
      method: "PATCH",
      body: { ids, hidden },
      token,
    }),

  delete: (id: string, token: string) =>
    api<{ message: string }>(`/link/${id}`, { method: "DELETE", token }),

  bulkDelete: (ids: string[], token: string) =>
    api<{ deleted: number }>("/link/bulk", {
      method: "DELETE",
      body: { ids },
      token,
    }),
};

// Public (shared) links feed API — no auth required
export const publicApi = {
  getFeed: (username: string) =>
    api<{ username: string; tags: LinkTag[] }>(
      `/public/${encodeURIComponent(username)}`,
    ),

  listLinks: (
    username: string,
    limit = 25,
    cursor?: string,
    tags: string[] = [],
  ) =>
    api<PaginatedResponse<PublicLink>>(
      `/public/${encodeURIComponent(username)}/links?${linkListQuery(limit, cursor, tags)}`,
    ),
};

// Tag API
export const tagApi = {
  list: (token: string) => api<Tag[]>("/tag", { token }),

  create: (data: { name: string; color?: string }, token: string) =>
    api<Tag>("/tag", { method: "POST", body: data, token }),

  update: (
    id: string,
    data: Partial<Pick<Tag, "name" | "color">>,
    token: string,
  ) => api<Tag>(`/tag/${id}`, { method: "PUT", body: data, token }),

  delete: (id: string, token: string) =>
    api<{ message: string }>(`/tag/${id}`, { method: "DELETE", token }),
};

// Digest types
export interface Digest {
  _id: string;
  userId: string;
  emailIds: string[];
  subject: string;
  htmlBody: string;
  sentAt: number;
  emailCount: number;
  _creationTime: number;
}

// Digest API
export const digestApi = {
  list: (token: string) => api<Digest[]>("/digest", { token }),

  listPaginated: (token: string, limit = 25, cursor?: string) =>
    api<PaginatedResponse<Digest>>(
      `/digest?limit=${limit}${cursor ? `&cursor=${cursor}` : ""}`,
      { token },
    ),

  get: (id: string, token: string) => api<Digest>(`/digest/${id}`, { token }),
};

export interface ReplaySummary {
  scanned: number;
  stored: number;
  duplicate: number;
  unknownRecipient: number;
  invalid: number;
  errors: number;
}

export interface AdminUser {
  id: string;
  email: string;
  username: string;
  deliveryEmail: string;
  emailVerified: boolean;
  digestFrequency: string;
  createdAt: number;
  isAdmin: boolean;
}

export const adminApi = {
  listUsers: (token: string) => api<AdminUser[]>("/auth/users", { token }),

  replayInbound: (
    token: string,
    range: { fromdate?: string; todate?: string } = {},
  ) =>
    api<ReplaySummary>("/mail/replay", {
      method: "POST",
      body: range,
      token,
    }),

  deliverDigests: (token: string) =>
    api<{ due: number; delivered: number }>("/mail/deliver-digests", {
      method: "POST",
      token,
    }),
};
