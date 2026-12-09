import { Hono } from "hono";
import { search } from "../db";
import { ALL_SEARCH_TYPES, type SearchEntityType } from "../db/search";
import { hydrateEmailsWithSourceAndTags } from "../emails/hydrate";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import { hydrateItems } from "../tags";
import { parseLimit } from "./http";

function parseTypes(rawTypes: string[] | undefined): SearchEntityType[] {
  if (!rawTypes || rawTypes.length === 0) return [...ALL_SEARCH_TYPES];
  const valid = new Set<SearchEntityType>();
  for (const raw of rawTypes) {
    for (const part of raw.split(",")) {
      const value = part.trim().toLowerCase();
      if (value === "all") return [...ALL_SEARCH_TYPES];
      if (value === "links" || value === "emails" || value === "sources" || value === "documents") {
        valid.add(value);
      }
    }
  }
  return valid.size > 0 ? [...valid] : [...ALL_SEARCH_TYPES];
}

export const searchRoutes = new Hono<AuthEnv>();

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
      documents: [],
      counts: { links: 0, emails: 0, sources: 0, documents: 0 },
    });
  }

  const types = parseTypes(c.req.queries("type"));
  const defaultLimit = types.length === 1 ? 25 : 10;
  const limit = parseLimit(c.req.query("limit"), defaultLimit, 50);

  const raw = await search.searchByUser(userId, query, { types, limit });

  const [links, emails, sources, documents] = await Promise.all([
    hydrateItems(raw.links),
    hydrateEmailsWithSourceAndTags(userId, raw.emails),
    hydrateItems(raw.sources),
    hydrateItems(raw.documents),
  ]);

  return c.json({
    query,
    links,
    emails,
    sources,
    documents,
    counts: raw.counts,
  });
});
