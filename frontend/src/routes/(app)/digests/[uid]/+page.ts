import { dev } from "$app/environment";
import type { Digest } from "$lib/api";
import { getCachedDigest } from "$lib/stores/emailCache";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, parent, fetch }) => {
  const { token } = await parent();
  if (!token) return { digest: null as Digest | null };

  try {
    const digest = await getCachedDigest(params.uid, token, fetch);

    // In development, replace production URLs with local dev URLs
    if (dev && digest.htmlBody) {
      return {
        digest: {
          ...digest,
          htmlBody: digest.htmlBody.replace(/https:\/\/www.holdmymail\.app/g, ""),
        },
      };
    }

    return { digest };
  } catch {
    return { digest: null as Digest | null };
  }
};
