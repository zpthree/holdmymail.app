import { digestApi, type DigestDetail } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, parent, fetch }) => {
  const { token } = await parent();
  if (!token) return { digest: null as DigestDetail | null };

  try {
    const digest = await digestApi.get(params.uid, token, fetch);

    return { digest };
  } catch {
    return { digest: null as DigestDetail | null };
  }
};
