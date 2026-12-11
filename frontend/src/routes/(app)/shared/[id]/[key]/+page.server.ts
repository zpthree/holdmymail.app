import { error } from "@sveltejs/kit";
import { api, ApiError, type Link } from "$lib/api";
import { safeHttpUrl, safeScreenshotUrl } from "$lib/safeUrl";
import type { PageServerLoad } from "./$types";

type SharedLink = Pick<Link, "url" | "title" | "description" | "ogTitle" | "ogDescription" | "ogImage" | "favicon" | "screenshot" | "affiliate">;

export const load: PageServerLoad = async ({ params, fetch, url, setHeaders }) => {
  setHeaders({ "cache-control": "private, no-store" });
  let link: SharedLink;
  try {
    link = await api<SharedLink>(`/link/shared/${encodeURIComponent(params.id)}/${encodeURIComponent(params.key)}`, { fetch });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) error(404, "Link not found");
    error(502, "Could not load shared link");
  }
  const destination = safeHttpUrl(link.url);
  if (!destination) error(404, "Link not found");
  const screenshot = safeScreenshotUrl(link.screenshot);
  return {
    url: destination,
    title: link.title || link.ogTitle || new URL(destination).hostname,
    description: link.description || link.ogDescription,
    favicon: safeHttpUrl(link.favicon),
    image: screenshot || safeHttpUrl(link.ogImage),
    screenshot: Boolean(screenshot),
    affiliate: Boolean(link.affiliate),
    path: url.pathname,
  };
};
