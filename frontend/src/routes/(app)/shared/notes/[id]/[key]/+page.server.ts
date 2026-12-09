import { error } from "@sveltejs/kit";
import { api, ApiError } from "$lib/api";
import type { PageServerLoad } from "./$types";

interface SharedNote {
  _id: string;
  title: string;
  body: string;
  source: "mcp" | "web";
  updatedAt: number;
  _creationTime: number;
}

export const load: PageServerLoad = async ({ params, fetch, url, setHeaders }) => {
  setHeaders({
    "cache-control": "private, no-store",
    "x-robots-tag": "noindex, nofollow",
  });
  let note: SharedNote;
  try {
    note = await api<SharedNote>(
      `/document/shared/${encodeURIComponent(params.id)}/${encodeURIComponent(params.key)}`,
      { fetch },
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) error(404, "Note not found");
    error(502, "Could not load shared note");
  }

  return {
    title: note.title,
    body: note.body,
    source: note.source,
    createdAt: note._creationTime,
    path: url.pathname,
  };
};
