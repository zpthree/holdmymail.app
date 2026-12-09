import type { Link, SearchEmail, SearchResponse, Sender } from "$lib/api";

export function totalSearchCount(results: SearchResponse | null | undefined): number {
  if (!results) return 0;
  return (
    results.counts.links +
    results.counts.emails +
    results.counts.sources +
    (results.counts.documents ?? 0)
  );
}

export function searchLinkTitle(link: Link): string {
  return link.title?.trim() || link.ogTitle?.trim() || link.url;
}

export function searchLinkDescription(link: Link): string {
  return link.description?.trim() || link.ogDescription?.trim() || "";
}

export function searchEmailSenderName(email: SearchEmail): string {
  return (
    email.source?.name?.trim() ||
    email.fromName?.trim() ||
    email.fromEmail
  );
}

export function searchSourceName(sender: Sender): string {
  return sender.name?.trim() || sender.email;
}
