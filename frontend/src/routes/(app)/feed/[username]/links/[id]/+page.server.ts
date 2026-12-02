import { error } from "@sveltejs/kit";
import {
  INTERNAL_API_URL,
  PUBLIC_API_URL,
  type LinkComment,
  type PublicLink,
} from "$lib/api";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, fetch, setHeaders }) => {
  setHeaders({ "cache-control": "no-store" });
  const base = INTERNAL_API_URL || PUBLIC_API_URL || (import.meta.env.DEV ? "http://localhost:3000" : "");
  if (!base) error(500, "API is not configured");
  const linkEndpoint = `${base}/public/${encodeURIComponent(params.username)}/links/${encodeURIComponent(params.id)}`;
  const [res, commentsRes] = await Promise.all([
    fetch(linkEndpoint, { credentials: "omit" }),
    fetch(`${linkEndpoint}/comments`, { credentials: "omit" }).catch(() => null),
  ]);
  if (res.status === 404) error(404, "Link not found");
  if (!res.ok) error(502, "Could not load shared link");

  const {
    username,
    firstName,
    avatarUrl,
    link,
  }: {
    username: string;
    firstName?: string;
    avatarUrl?: string;
    link: PublicLink & { screenshot?: string };
  } = await res.json();
  const displayName = firstName || username;
  let comments: LinkComment[] = [];
  if (commentsRes?.ok) {
    const parsed = (await commentsRes.json().catch(() => null)) as {
      comments?: LinkComment[];
    } | null;
    if (Array.isArray(parsed?.comments)) comments = parsed.comments;
  }
  const feedPath = `/feed/${encodeURIComponent(username)}`;
  const path = `${feedPath}/links/${link._id}`;
  let destination: URL;
  try { destination = new URL(link.url); } catch { error(404, "Link not found"); }
  if (!["http:", "https:"].includes(destination.protocol)) error(404, "Link not found");

  let image = "";
  if (link.ogImage) {
    try {
      const candidate = new URL(link.ogImage, destination);
      if (["https:", "http:"].includes(candidate.protocol)) image = candidate.href;
    } catch { /* Use the site's share image for an invalid source image. */ }
  }
  return {
    linkId: link._id,
    username,
    firstName: displayName,
    avatarUrl: avatarUrl ?? null,
    feedPath, path, url: destination.href, host: destination.hostname,
    title: link.title || link.ogTitle || destination.hostname,
    description: link.description || link.ogDescription || `A link from ${destination.hostname}, shared by ${displayName}.`,
    image, screenshot: link.screenshot?.startsWith("data:image/jpeg;base64,") ? link.screenshot : undefined,
    tags: link.tags,
    comments,
  };
};
