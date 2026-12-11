import { error } from "@sveltejs/kit";
import {
  api,
  ApiError,
  publicApi,
  type LinkComment,
  type PublicLink,
} from "$lib/api";
import { safeHttpUrl, safeScreenshotUrl } from "$lib/safeUrl";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, fetch, setHeaders }) => {
  setHeaders({ "cache-control": "no-store" });

  let payload: {
    username: string;
    firstName?: string;
    avatarUrl?: string;
    link: PublicLink & { screenshot?: string };
  };

  const [linkResult, commentsResult] = await Promise.allSettled([
    api<typeof payload>(
      `/public/${encodeURIComponent(params.username)}/links/${encodeURIComponent(params.id)}`,
      { fetch },
    ),
    publicApi.listComments(params.username, params.id, fetch),
  ]);

  if (linkResult.status === "rejected") {
    if (linkResult.reason instanceof ApiError && linkResult.reason.status === 404) {
      error(404, "Link not found");
    }
    error(502, "Could not load shared link");
  }

  payload = linkResult.value;
  const { username, firstName, avatarUrl, link } = payload;
  const displayName = firstName || username;
  const comments: LinkComment[] =
    commentsResult.status === "fulfilled" && Array.isArray(commentsResult.value?.comments)
      ? commentsResult.value.comments
      : [];

  const feedPath = `/feed/${encodeURIComponent(username)}`;
  const path = `${feedPath}/links/${link._id}`;

  const safeUrl = safeHttpUrl(link.url);
  if (!safeUrl) error(404, "Link not found");
  const destination = new URL(safeUrl);

  let image = "";
  if (link.ogImage) {
    try {
      image = safeHttpUrl(new URL(link.ogImage, destination).href) ?? "";
    } catch {
      /* Use the site's share image for an invalid source image. */
    }
  }

  return {
    linkId: link._id,
    username,
    firstName: displayName,
    avatarUrl: avatarUrl ?? null,
    feedPath,
    path,
    url: destination.href,
    host: destination.hostname,
    favicon: safeHttpUrl(link.favicon),
    title: link.title || link.ogTitle || destination.hostname,
    description:
      link.description ||
      link.ogDescription ||
      `A link from ${destination.hostname}, shared by ${displayName}.`,
    image,
    screenshot: safeScreenshotUrl(link.screenshot) ?? undefined,
    affiliate: Boolean(link.affiliate),
    tags: link.tags,
    comments,
  };
};
