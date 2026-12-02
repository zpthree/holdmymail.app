import { error } from "@sveltejs/kit";
import { publicApi } from "$lib/api";
import { PAGE_SIZE } from "$lib/constants";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, url, parent, fetch }) => {
  const selectedTags = url.searchParams.getAll("tag");

  try {
    const [feed, result] = await Promise.all([
      publicApi.getFeed(params.username, fetch),
      publicApi.listLinks(params.username, PAGE_SIZE, undefined, selectedTags, fetch),
    ]);
    const { token, user } = await parent();
    const canFollow = token && user?.subscription?.hasAccess && user.username !== feed.username;
    const status = canFollow
      ? await publicApi
          .followStatus(feed.username, token, selectedTags, fetch)
          .catch(() => null)
      : null;
    return {
      following: status?.following ?? null,
      followingAll: status?.followingAll ?? false,
      followedViews: status?.followedViews ?? [],
      username: feed.username,
      firstName: feed.firstName || feed.username,
      avatarUrl: feed.avatarUrl ?? null,
      tags: feed.tags,
      selectedTags,
      links: result.items,
      cursor: result.hasMore ? result.cursor : null,
      hasMore: result.hasMore,
    };
  } catch {
    throw error(404, "Feed not found");
  }
};
