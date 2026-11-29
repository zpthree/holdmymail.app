import { senderApi, type Sender, type EmailSummary } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, parent, fetch }) => {
  const { token } = await parent();
  if (!token)
    return { sender: null as Sender | null, emails: [] as EmailSummary[] };

  const [sender, emails] = await Promise.all([
    senderApi.get(params.uid, token, fetch),
    senderApi.listEmails(params.uid, token, fetch),
  ]);

  return { sender, emails };
};
