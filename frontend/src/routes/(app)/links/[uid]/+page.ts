import { linkApi, type Link, type LinkComment } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, parent, fetch }) => {
  const { token } = await parent();
  if (!token) return { link: null as Link | null, comments: [] as LinkComment[] };

  const [link, commentsRes] = await Promise.all([
    linkApi.get(params.uid, token, fetch),
    linkApi.listComments(params.uid, token, fetch).catch(() => ({ comments: [] as LinkComment[] })),
  ]);
  return { link, comments: commentsRes.comments };
};
