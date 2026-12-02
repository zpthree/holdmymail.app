import type { Email } from "$lib/api";
import { safeRelativePath } from "$lib/safeUrl";
import { getCachedEmail } from "$lib/stores/emailCache";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, url, parent, fetch }) => {
  const { token } = await parent();
  if (!token)
    return { email: null as Email | null, from: null as string | null };

  // get email (inlined on SSR, cached on client)
  const email = await getCachedEmail(params.uid, token, fetch);

  // get "from" query parameter - strictly validate as a same-origin relative path
  const rawFrom = url.searchParams.get("from");
  const from = rawFrom ? safeRelativePath(rawFrom, "/inbox") : null;

  return { email, from };
};
