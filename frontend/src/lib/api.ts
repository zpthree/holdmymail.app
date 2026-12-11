import { browser } from "$app/environment";

export const PUBLIC_API_URL = import.meta.env.VITE_API_URL || "";
export const INTERNAL_API_URL =
  (
    globalThis as typeof globalThis & {
      process?: { env?: Record<string, string | undefined> };
    }
  ).process?.env?.INTERNAL_API_URL || "";
const DEFAULT_DEV_API_URL = "http://localhost:3000";

export function getServerApiBaseUrl(): string {
  return (
    INTERNAL_API_URL ||
    PUBLIC_API_URL ||
    (import.meta.env.DEV ? DEFAULT_DEV_API_URL : "")
  ).replace(/\/+$/, "");
}

export function resolvePublicApiUrl(path?: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  if (!path.startsWith("/")) return null;
  const base = (
    PUBLIC_API_URL || (import.meta.env.DEV ? DEFAULT_DEV_API_URL : "")
  ).replace(/\/+$/, "");
  return base ? `${base}${path}` : path;
}

interface ApiOptions {
  cache?: RequestCache;
  method?: string;
  body?: unknown;
  token?: string | null;
  /**
   * SvelteKit's load `fetch`. When given, requests use the public API URL so
   * SSR responses are inlined into the page and reused on hydration instead of
   * being fetched again (hooks.server.ts rewrites them to the internal URL).
   */
  fetch?: typeof fetch;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function api<T>(
  endpoint: string,
  options: ApiOptions = {},
): Promise<T> {
  const { method = "GET", body, token, fetch: fetchFn = fetch } = options;

  const publicBaseUrl =
    PUBLIC_API_URL || (import.meta.env.DEV ? DEFAULT_DEV_API_URL : "");
  const sessionUser = token?.startsWith("session:") ? token.slice("session:".length) : null;
  const baseUrl = sessionUser ? "/api" :
    browser || (options.fetch && publicBaseUrl)
      ? publicBaseUrl
      : INTERNAL_API_URL || publicBaseUrl;

  if (!baseUrl) {
    throw new Error(
      "Configure VITE_API_URL for browser requests and INTERNAL_API_URL for server-side requests.",
    );
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (sessionUser) {
    headers["X-Session-User"] = sessionUser;
  } else if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetchFn(`${baseUrl}${endpoint}`, {
    method,
    credentials: sessionUser ? "same-origin" : "omit",
    cache: options.cache,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get("content-type") || "";
  let data: unknown = null;
  if (contentType.includes("application/json")) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok) {
    const errMessage =
      data && typeof data === "object" && "error" in data && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new ApiError(errMessage, res.status);
  }

  return data as T;
}

/** Paginated response shape returned by list endpoints when ?limit= is used */
export interface PaginatedResponse<T> {
  items: T[];
  cursor: string;
  hasMore: boolean;
}

export type ThemePreference = "system" | "light" | "dark";

export type SubscriptionStatus =
  | "none"
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "incomplete"
  | "incomplete_expired"
  | "paused";

export type BillingInterval = "month" | "year";

export interface SubscriptionInfo {
  status: SubscriptionStatus;
  hasAccess: boolean;
  isAdminBypass: boolean;
  interval: BillingInterval | null;
  currentPeriodEnd: number | null;
  trialEnd: number | null;
  cancelAtPeriodEnd: boolean;
  trialEligible: boolean;
  hasCustomer: boolean;
}

export interface PlanPriceInfo {
  interval: BillingInterval;
  priceId: string;
  unitAmount: number;
  currency: string;
  productName: string;
}

export interface BillingPlansResponse {
  configured: boolean;
  trialDays: number;
  plans: {
    monthly: PlanPriceInfo | null;
    yearly: PlanPriceInfo | null;
  };
}

// Auth API
export const authApi = {
  register: (
    email: string,
    password: string,
    username: string,
    interval?: BillingInterval,
    fetch?: typeof globalThis.fetch,
    name?: string,
  ) =>
    api<{
      id: string;
      email: string;
      username: string;
      name?: string;
      checkoutUrl?: string;
      checkoutUnavailable?: boolean;
    }>("/auth/register", {
      fetch,
      method: "POST",
      body: { email, password, username, ...(name ? { name } : {}), interval },
    }),

  login: (email: string, password: string, fetch?: typeof globalThis.fetch) =>
    api<{ token: string; userId: string }>("/auth/login", {
      fetch,
      method: "POST",
      body: { email, password },
    }),

  logout: (token: string, fetch?: typeof globalThis.fetch) =>
    api<{ message: string }>("/auth/logout", {
      fetch,
      method: "POST",
      token,
    }),

  getUser: (id: string, token: string, fetch?: typeof globalThis.fetch) =>
    api<{
      id: string;
      email: string;
      username: string;
      name: string;
      theme: ThemePreference;
      deliveryEmail: string;
      digestFrequency: string;
      digestDay: string;
      digestTime: string;
      timezone: string;
      linksPublic: boolean;
      newLinksPublic: boolean;
      createdAt: number;
      isAdmin: boolean;
      subscription: SubscriptionInfo;
    }>(`/auth/${encodeURIComponent(id)}`, { token, fetch }),

  updateUser: (
    id: string,
    data: {
      name?: string;
      email?: string;
      password?: string;
      currentPassword?: string;
      theme?: ThemePreference;
      deliveryEmail?: string;
      digestFrequency?: string;
      digestDay?: string;
      digestTime?: string;
      timezone?: string;
      linksPublic?: boolean;
      newLinksPublic?: boolean;
    },
    token: string,
  ) =>
    api<{ id: string; email: string; name: string }>(`/auth/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: data,
      token,
    }),

  deleteUser: (id: string, token: string) =>
    api<{ message: string }>(`/auth/${encodeURIComponent(id)}`, { method: "DELETE", token }),

  verifyEmail: (token: string) =>
    api<{ message: string }>("/auth/verify-email", {
      method: "POST",
      body: { token },
    }),

  resendVerification: (email: string, fetch?: typeof globalThis.fetch) =>
    api<{ message: string }>("/auth/resend-verification", {
      fetch,
      method: "POST",
      body: { email },
    }),

  forgotPassword: (email: string, fetch?: typeof globalThis.fetch) =>
    api<{ message: string }>("/auth/forgot-password", {
      fetch,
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
export interface EmailSourceSummary {
  id: string;
  name: string;
  color?: string;
  email?: string;
  faviconUrl?: string;
}

export interface Email {
  source?: EmailSourceSummary | null;
  _id: string;
  userId: string;
  senderId?: string;
  fromEmail: string;
  fromName: string;
  to: string;
  subject: string;
  textBody?: string;
  htmlBody?: string;
  date: string;
  messageId: string;
  scheduledFor?: number;
  read: boolean;
  delivered: boolean;
  tags?: LinkTag[];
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
  faviconUrl?: string;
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
  list: (token: string, fetch?: typeof globalThis.fetch) =>
    api<Email[]>("/email", { token, fetch }),

  listPaginated: (
    token: string,
    limit = 25,
    cursor?: string,
    fetch?: typeof globalThis.fetch,
    tags: string[] = [],
  ) =>
    api<PaginatedResponse<Email>>(
      `/email?${paginatedQuery(limit, cursor, tags)}`,
      {
        token,
        fetch,
        ...(tags.length > 0 ? { cache: "no-store" as RequestCache } : {}),
      },
    ),

  /** Tags used across the user's email sources */
  listTags: (token: string, fetch?: typeof globalThis.fetch) =>
    api<LinkTag[]>("/email/tags", { token, fetch }),

  countUnread: (token: string) =>
    api<{ count: number }>("/email/unread-count", { token }),

  get: (id: string, token: string, fetch?: typeof globalThis.fetch) =>
    api<Email>(`/email/${encodeURIComponent(id)}`, { token, fetch }),

  delete: (id: string, token: string) =>
    api<{ message: string }>(`/email/${encodeURIComponent(id)}`, { method: "DELETE", token }),

  markRead: (id: string, token: string) =>
    api<{ _id: string; read: true }>(`/email/${encodeURIComponent(id)}/read`, {
      method: "PATCH",
      token,
    }),

  markUnread: (id: string, token: string) =>
    api<{ _id: string; read: false }>(`/email/${encodeURIComponent(id)}/unread`, { method: "PATCH", token }),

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
  favicon: (id: string, token: string, refresh = false) =>
    api<{ image: string | null; faviconUrl?: string }>(`/sender/${encodeURIComponent(id)}/favicon`, {
      method: refresh ? "POST" : "GET", token, cache: "no-store",
    }),

  list: (token: string, fetch?: typeof globalThis.fetch) => api<Sender[]>("/sender", { token, fetch }),

  get: (id: string, token: string, fetch?: typeof globalThis.fetch) =>
    api<Sender>(`/sender/${encodeURIComponent(id)}`, { token, fetch }),

  listEmails: (id: string, token: string, fetch?: typeof globalThis.fetch) =>
    api<EmailSummary[]>(`/sender/${encodeURIComponent(id)}/emails`, { token, fetch }),

  create: (
    data: { email: string; name: string; faviconUrl?: string; tags?: string[] },
    token: string,
  ) => api<Sender>("/sender", { method: "POST", body: data, token }),

  update: (
    id: string,
    data: {
      email?: string;
      name?: string;
      color?: string;
      faviconUrl?: string;
      tags?: string[];
      digestFrequency?: string;
      digestDay?: string;
      digestTime?: string;
    },
    token: string,
  ) => api<Sender>(`/sender/${encodeURIComponent(id)}`, { method: "PUT", body: data, token }),

  delete: (id: string, token: string) =>
    api<{ message: string }>(`/sender/${encodeURIComponent(id)}`, { method: "DELETE", token }),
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
  favorite?: boolean;
  affiliate?: boolean;
  publishedAt?: number;
  _creationTime: number;
}

/** Tag as embedded on links/senders */
export type LinkTag = Pick<Tag, "_id" | "name" | "color">;

/** Link as returned by the public feed (no owner fields) */
export type PublicLink = Omit<Link, "userId" | "hidden" | "favorite" | "tags"> & {
  tags: LinkTag[];
};

export interface LinkComment {
  _id: string;
  linkId: string;
  username: string;
  firstName: string;
  avatarUrl?: string;
  parentId?: string;
  body: string;
  _creationTime: number;
  isLinkOwner: boolean;
}

function paginatedQuery(limit: number, cursor?: string, tags: string[] = []) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  for (const tag of tags) params.append("tag", tag);
  return params.toString();
}

// Link API
export const linkApi = {
  createPrivateShare: (id: string, token: string) =>
    api<{ key: string }>(`/link/${encodeURIComponent(id)}/share`, { method: "POST", token }),

  list: (token: string, fetch?: typeof globalThis.fetch) => api<Link[]>("/link", { token, fetch }),

  listPaginated: (
    token: string,
    limit = 25,
    cursor?: string,
    tags: string[] = [],
    fetch?: typeof globalThis.fetch,
  ) =>
    api<PaginatedResponse<Link>>(
      `/link?${paginatedQuery(limit, cursor, tags)}`,
      { token, fetch, cache: "no-store" },
    ),

  /** Tags used across the user's links */
  listTags: (token: string, fetch?: typeof globalThis.fetch) => api<LinkTag[]>("/link/tags", { token, fetch }),

  get: (id: string, token: string, fetch?: typeof globalThis.fetch) => api<Link>(`/link/${encodeURIComponent(id)}`, { token, fetch }),

  create: (
    data: {
      url: string;
      title?: string;
      description?: string;
      tags?: string[];
      affiliate?: boolean;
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
      favorite?: boolean;
      affiliate?: boolean;
    },
    token: string,
  ) => api<Link>(`/link/${encodeURIComponent(id)}`, { method: "PUT", body: data, token }),

  bulkSetHidden: (ids: string[], hidden: boolean, token: string) =>
    api<{ updated: number }>("/link/bulk/visibility", {
      method: "PATCH",
      body: { ids, hidden },
      token,
    }),

  delete: (id: string, token: string) =>
    api<{ message: string }>(`/link/${encodeURIComponent(id)}`, { method: "DELETE", token }),

  bulkDelete: (ids: string[], token: string) =>
    api<{ deleted: number }>("/link/bulk", {
      method: "DELETE",
      body: { ids },
      token,
    }),

  listComments: (id: string, token: string, fetch?: typeof globalThis.fetch) =>
    api<{ comments: LinkComment[] }>(`/link/${encodeURIComponent(id)}/comments`, {
      token,
      fetch,
      cache: "no-store",
    }),

  createComment: (
    id: string,
    data: { body: string; parentId?: string },
    token: string,
  ) =>
    api<LinkComment>(`/link/${encodeURIComponent(id)}/comments`, {
      method: "POST",
      body: data,
      token,
    }),

  deleteComment: (id: string, commentId: string, token: string) =>
    api<{ deletedIds: string[] }>(`/link/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`, {
      method: "DELETE",
      token,
    }),
};

export interface FollowStatus {
  following: boolean;
  followingAll: boolean;
  tags: string[];
  followedViews: string[][];
}

function followQuery(tags: string[] = []): string {
  if (tags.length === 0) return "";
  const params = new URLSearchParams();
  for (const tag of tags) params.append("tag", tag);
  return `?${params.toString()}`;
}

// Public (shared) links feed API — no auth required
export const publicApi = {
  followStatus: (username: string, token: string, tags: string[] = [], fetch?: typeof globalThis.fetch) =>
    api<FollowStatus>(
      `/public/${encodeURIComponent(username)}/follow${followQuery(tags)}`,
      { token, fetch },
    ),
  setFollowing: (
    username: string,
    following: boolean,
    token: string,
    tags: string[] = [],
  ) =>
    api<FollowStatus>(
      `/public/${encodeURIComponent(username)}/follow${followQuery(tags)}`,
      {
        method: following ? "PUT" : "DELETE",
        token,
      },
    ),
  getFeed: (username: string, fetch?: typeof globalThis.fetch) =>
    api<{ username: string; firstName: string; avatarUrl?: string; tags: LinkTag[] }>(
      `/public/${encodeURIComponent(username)}`, { fetch },
    ),

  listLinks: (
    username: string,
    limit = 25,
    cursor?: string,
    tags: string[] = [],
    fetch?: typeof globalThis.fetch,
  ) =>
    api<PaginatedResponse<PublicLink>>(
      `/public/${encodeURIComponent(username)}/links?${paginatedQuery(limit, cursor, tags)}`, { fetch },
    ),

  listComments: (
    username: string,
    linkId: string,
    fetch?: typeof globalThis.fetch,
  ) =>
    api<{ comments: LinkComment[] }>(
      `/public/${encodeURIComponent(username)}/links/${encodeURIComponent(linkId)}/comments`,
      { fetch, cache: "no-store" },
    ),

  createComment: (
    username: string,
    linkId: string,
    data: { body: string; parentId?: string },
    token: string,
  ) =>
    api<LinkComment>(
      `/public/${encodeURIComponent(username)}/links/${encodeURIComponent(linkId)}/comments`,
      { method: "POST", body: data, token },
    ),

  deleteComment: (
    username: string,
    linkId: string,
    commentId: string,
    token: string,
  ) =>
    api<{ deletedIds: string[] }>(
      `/public/${encodeURIComponent(username)}/links/${encodeURIComponent(linkId)}/comments/${encodeURIComponent(commentId)}`,
      { method: "DELETE", token },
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
  ) => api<Tag>(`/tag/${encodeURIComponent(id)}`, { method: "PUT", body: data, token }),

  delete: (id: string, token: string) =>
    api<{ message: string }>(`/tag/${encodeURIComponent(id)}`, { method: "DELETE", token }),
};

// Digest types
export interface Digest {
  _id: string;
  userId: string;
  emailIds: string[];
  subject: string;
  htmlBody?: string;
  sentAt: number;
  emailCount: number;
  _creationTime: number;
}

export interface DigestDetail extends Digest {
  emailGroups: {
    tag: string | null;
    emails: {
      id: string;
      subject: string;
      sender: string;
      fromEmail?: string;
      source?: EmailSourceSummary | null;
      date?: string;
      read: boolean | null;
      previewImage?: string;
      excerpt?: string;
    }[];
  }[];
  links: { url: string; title: string; source: string; date?: string; followed?: boolean; ogImage?: string; screenshot?: string }[];
  documents?: { id: string; title: string; snippet: string; date?: string }[];
}

// Digest API
export const digestApi = {
  list: (token: string, fetch?: typeof globalThis.fetch) =>
    api<Digest[]>("/digest", { token, fetch }),

  listPaginated: (
    token: string,
    limit = 25,
    cursor?: string,
    fetch?: typeof globalThis.fetch,
  ) =>
    api<PaginatedResponse<Digest>>(
      `/digest?${paginatedQuery(limit, cursor)}`,
      { token, fetch },
    ),

  get: (id: string, token: string, fetch?: typeof globalThis.fetch) =>
    api<DigestDetail>(`/digest/${encodeURIComponent(id)}?view=grouped-items`, { token, fetch }),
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
  name?: string;
  deliveryEmail: string;
  emailVerified: boolean;
  digestFrequency: string;
  createdAt: number;
  isAdmin: boolean;
  subscription: SubscriptionInfo;
}

// Billing API
export const billingApi = {
  getPlans: (fetch?: typeof globalThis.fetch) =>
    api<BillingPlansResponse>("/billing/plans", { fetch }),

  getStatus: (token: string, fetch?: typeof globalThis.fetch) =>
    api<{ configured: boolean; subscription: SubscriptionInfo }>(
      "/billing/status",
      { token, fetch },
    ),

  createCheckout: (interval: BillingInterval, token: string) =>
    api<{ url: string }>("/billing/checkout", {
      method: "POST",
      body: { interval },
      token,
    }),

  createPortal: (token: string, returnPath?: string) =>
    api<{ url: string }>("/billing/portal", {
      method: "POST",
      body: returnPath ? { returnPath } : undefined,
      token,
    }),

  syncCheckout: (token: string, sessionId?: string) =>
    api<{ subscription: SubscriptionInfo }>("/billing/sync", {
      method: "POST",
      body: sessionId ? { sessionId } : undefined,
      token,
    }),
};

export interface SearchEmail extends Email {
  snippet?: string;
  previewImage?: string;
}

export interface SavedDocument {
  _id: string;
  userId: string;
  title: string;
  body: string;
  tagIds?: string[];
  tags?: Tag[];
  favorite?: boolean;
  scheduledFor?: number;
  deliveredInDigestAt?: number;
  source: "mcp" | "web";
  updatedAt: number;
  _creationTime: number;
}

export interface SearchDocument extends Omit<SavedDocument, "body"> {
  snippet?: string;
}

export type SearchType = "all" | "links" | "emails" | "sources" | "documents";

export interface SearchResponse {
  query: string;
  links: Link[];
  emails: SearchEmail[];
  sources: Sender[];
  documents: SearchDocument[];
  counts: {
    links: number;
    emails: number;
    sources: number;
    documents: number;
  };
}

export interface SavedDocumentListItem {
  _id: string;
  userId: string;
  title: string;
  snippet: string;
  tagIds?: string[];
  tags?: Tag[];
  favorite?: boolean;
  scheduledFor?: number;
  deliveredInDigestAt?: number;
  source: "mcp" | "web";
  updatedAt: number;
  _creationTime: number;
}

export const documentApi = {
  list: (token: string, fetch?: typeof globalThis.fetch) =>
    api<SavedDocumentListItem[]>("/document", { token, fetch, cache: "no-store" }),

  listPaginated: (
    token: string,
    limit = 25,
    cursor?: string,
    tags: string[] = [],
    fetch?: typeof globalThis.fetch,
  ) =>
    api<PaginatedResponse<SavedDocumentListItem>>(
      `/document?${paginatedQuery(limit, cursor, tags)}`,
      { token, fetch, cache: "no-store" },
    ),

  listTags: (token: string, fetch?: typeof globalThis.fetch) =>
    api<LinkTag[]>("/document/tags", { token, fetch, cache: "no-store" }),

  get: (id: string, token: string, fetch?: typeof globalThis.fetch) =>
    api<SavedDocument>(`/document/${encodeURIComponent(id)}`, { token, fetch, cache: "no-store" }),

  create: (
    data: { title: string; body: string; tags?: string[]; scheduledFor?: string | number | null },
    token: string,
  ) => api<SavedDocument>("/document", { method: "POST", body: data, token }),

  update: (
    id: string,
    data: {
      title?: string;
      body?: string;
      tags?: string[];
      favorite?: boolean;
      scheduledFor?: string | number | null;
    },
    token: string,
  ) =>
    api<SavedDocument>(`/document/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: data,
      token,
    }),

  schedule: (ids: string[], scheduledFor: string | number | null, token: string) =>
    api<{ updated: number; scheduledFor: number | null }>("/document/schedule", {
      method: "POST",
      body: { ids, scheduledFor },
      token,
    }),

  createPrivateShare: (id: string, token: string) =>
    api<{ key: string }>(`/document/${encodeURIComponent(id)}/share`, {
      method: "POST",
      token,
      cache: "no-store",
    }),

  delete: (id: string, token: string) =>
    api<{ success: boolean }>(`/document/${encodeURIComponent(id)}`, {
      method: "DELETE",
      token,
    }),

  bulkDelete: (ids: string[], token: string) =>
    api<{ deleted: number }>("/document/bulk-delete", {
      method: "POST",
      body: { ids },
      token,
    }),
};

export interface ApiKey {
  _id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt?: number;
  _creationTime: number;
}

export const apiKeyApi = {
  list: (token: string, fetch?: typeof globalThis.fetch) =>
    api<ApiKey[]>("/api-keys", { token, fetch, cache: "no-store" }),

  create: (name: string, token: string) =>
    api<{ key: ApiKey; token: string }>("/api-keys", {
      method: "POST",
      body: { name },
      token,
    }),

  revoke: (id: string, token: string) =>
    api<{ success: boolean }>(`/api-keys/${encodeURIComponent(id)}`, {
      method: "DELETE",
      token,
    }),
};

export const searchApi = {
  search: (
    query: string,
    token: string,
    options: {
      type?: SearchType;
      limit?: number;
      fetch?: typeof globalThis.fetch;
    } = {},
  ) => {
    const params = new URLSearchParams({ q: query });
    if (options.type && options.type !== "all") {
      params.set("type", options.type);
    }
    if (options.limit) {
      params.set("limit", String(options.limit));
    }
    return api<SearchResponse>(`/search?${params.toString()}`, {
      token,
      fetch: options.fetch,
      cache: "no-store",
    });
  },
};

export const adminApi = {
  listUsers: (token: string, fetch?: typeof globalThis.fetch) => api<AdminUser[]>("/auth/users", { token, fetch }),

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
