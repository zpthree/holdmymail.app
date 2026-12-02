import { senderApi, type Sender } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent, fetch }) => {
  const { token } = await parent();
  if (!token) return { senders: [] as Sender[] };

  const senders = await senderApi.list(token, fetch);
  const byName = new Intl.Collator("en", {
    sensitivity: "base",
    numeric: true,
  });
  senders.sort(
    (a, b) =>
      byName.compare(a.name.trim() || a.email, b.name.trim() || b.email) ||
      byName.compare(a.email, b.email),
  );
  return { senders };
};
