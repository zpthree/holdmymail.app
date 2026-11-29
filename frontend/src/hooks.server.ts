import type { HandleFetch } from "@sveltejs/kit";
import { INTERNAL_API_URL, PUBLIC_API_URL } from "$lib/api";

// Load functions call the API by its public URL (so SSR responses can be
// reused on hydration); on the server, route those calls over the internal network.
export const handleFetch: HandleFetch = ({ request, fetch }) => {
  if (
    INTERNAL_API_URL &&
    PUBLIC_API_URL &&
    request.url.startsWith(PUBLIC_API_URL)
  ) {
    request = new Request(
      INTERNAL_API_URL + request.url.slice(PUBLIC_API_URL.length),
      request,
    );
  }
  return fetch(request);
};
