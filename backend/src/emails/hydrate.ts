import { senders } from "../db";
import type { Serialized } from "../db/mongo";
import type { SenderDoc } from "../db/types";
import { hydrateTags, type HydratedTag } from "../tags";

export interface EmailSourceDto {
  id: string;
  name: string;
  color?: string;
  email: string;
  faviconUrl?: string;
}

export function serializeEmailSource(
  sender: Serialized<SenderDoc> | undefined,
): EmailSourceDto | null {
  if (!sender) return null;
  return {
    id: sender._id,
    name: sender.name,
    color: sender.color,
    email: sender.email,
    faviconUrl: sender.faviconUrl,
  };
}

export async function resolveSendersForEmails(
  userId: string,
  items: ReadonlyArray<{ senderId?: string; fromEmail?: string }>,
) {
  const senderIds = [
    ...new Set(items.map((e) => e.senderId).filter((id): id is string => Boolean(id))),
  ];
  const fromEmails = [
    ...new Set(items.map((e) => e.fromEmail).filter((addr): addr is string => Boolean(addr))),
  ];

  const matchedSenders =
    senderIds.length > 0 || fromEmails.length > 0
      ? await senders.findForEmails(userId, senderIds, fromEmails)
      : [];
  const byId = new Map(matchedSenders.map((s) => [s._id, s]));
  const byEmail = new Map(matchedSenders.map((s) => [s.email, s]));
  const resolve = (item: { senderId?: string; fromEmail?: string }) =>
    (item.senderId ? byId.get(item.senderId) : undefined) ??
    (item.fromEmail ? byEmail.get(item.fromEmail) : undefined);

  return { matchedSenders, byId, byEmail, resolve };
}

export async function hydrateEmailsWithSourceAndTags<
  T extends { senderId?: string; fromEmail?: string },
>(userId: string, items: T[]) {
  if (items.length === 0) return [];

  const { matchedSenders, resolve } = await resolveSendersForEmails(userId, items);

  const allTagIds = [
    ...new Set(matchedSenders.flatMap((s) => s.tagIds ?? [])),
  ];
  const hydrated = allTagIds.length > 0 ? await hydrateTags(allTagIds) : [];
  const tagById = new Map(hydrated.map((t) => [t._id, t]));

  return items.map((email) => {
    const sender = resolve(email);
    const emailTags = (sender?.tagIds ?? [])
      .map((id) => tagById.get(id))
      .filter((t): t is HydratedTag => t !== undefined);
    return {
      ...email,
      tags: emailTags,
      source: serializeEmailSource(sender),
    };
  });
}
