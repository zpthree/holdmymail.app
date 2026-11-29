import { browser } from "$app/environment";
import { digestApi, emailApi, type Digest, type Email } from "$lib/api";

const MAX_CACHED_EMAILS = 50;
const MAX_CACHED_DIGESTS = 20;

let activeToken: string | null = null;
const emailCache = new Map<string, Email>();
const inFlightEmails = new Map<string, Promise<Email>>();
const digestCache = new Map<string, Digest>();
const inFlightDigests = new Map<string, Promise<Digest>>();

function syncToken(token: string) {
  if (activeToken !== token) {
    clearEmailCache();
    activeToken = token;
  }
}

function lruSet<T>(cache: Map<string, T>, key: string, value: T, max: number) {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, value);
  if (cache.size > max) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
}

export function clearEmailCache() {
  activeToken = null;
  emailCache.clear();
  inFlightEmails.clear();
  digestCache.clear();
  inFlightDigests.clear();
}

export async function getCachedEmail(
  id: string,
  token: string,
  fetchFn?: typeof fetch,
): Promise<Email> {
  if (!browser) {
    return emailApi.get(id, token, fetchFn);
  }

  syncToken(token);

  const cached = emailCache.get(id);
  if (cached) {
    // Refresh LRU order
    lruSet(emailCache, id, cached, MAX_CACHED_EMAILS);
    return cached;
  }

  const pending = inFlightEmails.get(id);
  if (pending) {
    return pending;
  }

  const request = emailApi
    .get(id, token, fetchFn)
    .then((email) => {
      if (activeToken === token) {
        lruSet(emailCache, id, email, MAX_CACHED_EMAILS);
      }
      return email;
    })
    .finally(() => {
      inFlightEmails.delete(id);
    });

  inFlightEmails.set(id, request);
  return request;
}

export function prefetchEmail(id: string, token: string): void {
  if (!browser || !id || !token) return;
  syncToken(token);
  if (emailCache.has(id) || inFlightEmails.has(id)) return;
  void getCachedEmail(id, token).catch(() => {});
}

export function updateCachedEmail(id: string, patch: Partial<Email>): void {
  if (!browser) return;
  const existing = emailCache.get(id);
  if (existing) {
    emailCache.set(id, { ...existing, ...patch });
  }
}

export function invalidateCachedEmail(id: string): void {
  if (!browser) return;
  emailCache.delete(id);
}

export function invalidateCachedEmails(ids: string[]): void {
  if (!browser) return;
  for (const id of ids) {
    emailCache.delete(id);
  }
}

export async function getCachedDigest(
  id: string,
  token: string,
  fetchFn?: typeof fetch,
): Promise<Digest> {
  if (!browser) {
    return digestApi.get(id, token, fetchFn);
  }

  syncToken(token);

  const cached = digestCache.get(id);
  if (cached) {
    lruSet(digestCache, id, cached, MAX_CACHED_DIGESTS);
    return cached;
  }

  const pending = inFlightDigests.get(id);
  if (pending) {
    return pending;
  }

  const request = digestApi
    .get(id, token, fetchFn)
    .then((digest) => {
      if (activeToken === token) {
        lruSet(digestCache, id, digest, MAX_CACHED_DIGESTS);
      }
      return digest;
    })
    .finally(() => {
      inFlightDigests.delete(id);
    });

  inFlightDigests.set(id, request);
  return request;
}
