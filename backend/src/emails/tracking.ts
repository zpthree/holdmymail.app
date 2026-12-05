export const TRACKING_HOST_RE =
  /(?:^|\.)(?:eventtracking\.|tracking\.|trk\.|hubapi\.com$|mandrillapp\.com$|mailtrack\.)/i;

export const STRICT_TRACKING_HOST_RE =
  /(?:^|\.)(?:eventtracking\.|tracking\.|trk\.|open\.|hubapi\.com$|mandrillapp\.com$|mailtrack\.|list-manage\.com$|buttondown-\d+\.com$)/i;

export const TRACKING_PATH_RE = /\b(?:track|tracking|open|pixel|click)\b/i;

export const STRICT_TRACKING_PATH_RE =
  /(?:\b(?:track|tracking|open|pixel|click|beacon|unsubscribe)\b|^\/o\/[a-z0-9_-]{12,})/i;

export const TRACKING_PARAM_RE =
  /^(?:utm_|mc_(?:cid|eid)$|mkt_tok$|_hsenc$|_hsmi$|hsCtaTracking$|vero_(?:conv|id)$|pk_(?:campaign|kwd|source|medium|content)$|ga_(?:source|medium|campaign|content|term)$|fbclid$|gclid$|msclkid$|igshid$|rb_clickid$|wickedid$)/i;

export function isTrackingHost(
  hostname: string,
  options?: { strict?: boolean },
): boolean {
  const hostRe = options?.strict ? STRICT_TRACKING_HOST_RE : TRACKING_HOST_RE;
  return hostRe.test(hostname);
}

export function isLikelyTrackingUrl(
  url: URL,
  options?: { strict?: boolean },
): boolean {
  if (isTrackingHost(url.hostname, options)) return true;
  const pathRe = options?.strict ? STRICT_TRACKING_PATH_RE : TRACKING_PATH_RE;
  return pathRe.test(url.pathname);
}

export function stripTrackingParams(url: URL): URL {
  if (!url.search) return url;
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM_RE.test(key)) {
      url.searchParams.delete(key);
    }
  }
  return url;
}
