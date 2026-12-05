import { Hono } from "hono";
import { search, senders } from "../db";
import { ALL_SEARCH_TYPES, type SearchEntityType } from "../db/search";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import { hydrateItems, hydrateTags, type HydratedTag } from "../tags";

type Env = {
  Variables: {
    userId: string;
  };
};

async function hydrateSearchEmails<
  T extends { senderId?: string; fromEmail: string },
>(userId: string, items: T[]) {
  if (items.length === 0) return [];

  const senderIds = [
    ...new Set(items.map((e) => e.senderId).filter((id): id is string => !!id)),
  ];
  const fromEmails = [
    ...new Set(items.map((e) => e.fromEmail).filter(Boolean)),
  ];

  const matchedSenders = await senders.findForEmails(
    userId,
    senderIds,
    fromEmails,
  );
  const byId = new Map(matchedSenders.map((s) => [s._id, s]));
  const byEmail = new Map(matchedSenders.map((s) => [s.email, s]));

  const allTagIds = [
    ...new Set(matchedSenders.flatMap((s) => s.tagIds ?? [])),
  ];
  const hydrated = allTagIds.length > 0 ? await hydrateTags(allTagIds) : [];
  const tagById = new Map(hydrated.map((t) => [t._id, t]));

  return items.map((email) => {
    const sender =
      (email.senderId ? byId.get(email.senderId) : undefined) ??
      byEmail.get(email.fromEmail);
    const emailTags = (sender?.tagIds ?? [])
      .map((id) => tagById.get(id))
      .filter((t): t is HydratedTag => t !== undefined);
    return {
      ...email,
      tags: emailTags,
      source: sender
        ? {
            id: sender._id,
            name: sender.name,
            color: sender.color,
            email: sender.email,
            faviconUrl: sender.faviconUrl,
          }
        : null,
    };
  });
}

function parseTypes(rawTypes: string[] | undefined): SearchEntityType[] {
  if (!rawTypes || rawTypes.length === 0) return [...ALL_SEARCH_TYPES];
  const valid = new Set<SearchEntityType>();
  for (const raw of rawTypes) {
    for (const part of raw.split(",")) {
      const value = part.trim().toLowerCase();
      if (value === "all") return [...ALL_SEARCH_TYPES];
      if (value === "links" || value === "emails" || value === "sources") {
        valid.add(value);
      }
    }
  }
  return valid.size > 0 ? [...valid] : [...ALL_SEARCH_TYPES];
}

export const searchRoutes = new Hono<Env>();

searchRoutes.use("*", authMiddleware);
searchRoutes.use("*", subscriptionMiddleware);

// GET /search?q=...&type=all|links|emails|sources&limit=10
searchRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const query = (c.req.query("q") ?? "").trim();

  if (!query) {
    return c.json({
      query: "",
      links: [],
      emails: [],
      sources: [],
      counts: { links: 0, emails: 0, sources: 0 },
    });
  }

  const types = parseTypes(c.req.queries("type"));
  const defaultLimit = types.length === 1 ? 25 : 10;
  const limitParam = c.req.query("limit");
  const limit = limitParam
    ? Math.max(1, Math.min(parseInt(limitParam, 10) || defaultLimit, 50))
    : defaultLimit;

  const raw = await search.searchByUser(userId, query, { types, limit });

  const [links, emails, sources] = await Promise.all([
    hydrateItems(raw.links),
    hydrateSearchEmails(userId, raw.emails),
    hydrateItems(raw.sources),
  ]);

  return c.json({
    query,
    links,
    emails,
    sources,
    counts: raw.counts,
  });
});
