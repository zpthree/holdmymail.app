import type { Email } from "$lib/api";
import { getCachedEmail } from "$lib/stores/emailCache";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, url, parent, fetch }) => {
  const { token } = await parent();
  if (!token)
    return { email: null as Email | null, from: null as string | null };

  // get email (inlined on SSR, cached on client)
  const email = await getCachedEmail(params.uid, token, fetch);

  // get "from" query parameter - used to make back link dynamic
  const from = url.searchParams.get("from");

  return { email, from };
};
