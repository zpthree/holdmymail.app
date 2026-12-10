import type { Filter } from "mongodb";
import { col, escapeRegex, serializeMany, type Serialized } from "./mongo";
import { extractEmailPreviewImage } from "../emails/digestItems";
import { stripMarkdownForSnippet } from "./documents";
import { attachFallbackScreenshots, LINK_LIST_PROJECTION } from "./links";
import * as tagsDb from "./tags";
import * as sendersDb from "./senders";
import { SENDER_LIST_PROJECTION } from "./senders";
import type { DocumentDoc, EmailDoc, LinkDoc, SenderDoc } from "./types";

export { escapeRegex };

export type SearchEntityType = "links" | "emails" | "sources" | "documents";

export const ALL_SEARCH_TYPES: readonly SearchEntityType[] = [
  "links",
  "emails",
  "sources",
  "documents",
];

const MAX_QUERY_LENGTH = 200;
const MAX_TOKENS = 8;

const linksCol = () => col<LinkDoc>("links");
const emailsCol = () => col<EmailDoc>("emails");
const sendersCol = () => col<SenderDoc>("senders");
const documentsCol = () => col<DocumentDoc>("documents");

export function tokenizeQuery(raw: string): string[] {
  const trimmed = raw.trim().slice(0, MAX_QUERY_LENGTH);
  if (!trimmed) return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of trimmed.split(/\s+/)) {
    if (!part) continue;
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tokens.push(part);
    if (tokens.length >= MAX_TOKENS) break;
  }
  return tokens;
}

export function buildEmailSnippet(
  textBody: string | undefined,
  tokens: string[],
  maxLength = 160,
): string | undefined {
  if (!textBody) return undefined;
  const normalized = textBody.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;

  const lower = normalized.toLowerCase();
  let matchIndex = -1;
  for (const token of tokens) {
    const idx = lower.indexOf(token.toLowerCase());
    if (idx !== -1 && (matchIndex === -1 || idx < matchIndex)) {
      matchIndex = idx;
    }
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  if (matchIndex === -1 || matchIndex < Math.floor(maxLength * 0.4)) {
    return normalized.slice(0, maxLength).trimEnd() + "…";
  }

  const start = Math.max(0, matchIndex - Math.floor(maxLength * 0.35));
  const end = Math.min(normalized.length, start + maxLength);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < normalized.length ? "…" : "";
  return prefix + normalized.slice(start, end).trim() + suffix;
}

export type SearchEmailDoc = Omit<Serialized<EmailDoc>, "htmlBody" | "textBody"> & {
  snippet?: string;
  previewImage?: string;
};

export type SearchDocumentDoc = Omit<Serialized<DocumentDoc>, "body"> & {
  snippet?: string;
};

export interface SearchRawResults {
  links: Serialized<LinkDoc>[];
  emails: SearchEmailDoc[];
  sources: Serialized<SenderDoc>[];
  documents: SearchDocumentDoc[];
  counts: {
    links: number;
    emails: number;
    sources: number;
    documents: number;
  };
}

export async function searchByUser(
  userId: string,
  rawQuery: string,
  options: { types?: SearchEntityType[]; limit?: number } = {},
): Promise<SearchRawResults> {
  const tokens = tokenizeQuery(rawQuery);
  if (tokens.length === 0) {
    return {
      links: [],
      emails: [],
      sources: [],
      documents: [],
      counts: { links: 0, emails: 0, sources: 0, documents: 0 },
    };
  }

  const requestedTypes = new Set<SearchEntityType>(
    options.types && options.types.length > 0 ? options.types : ALL_SEARCH_TYPES,
  );
  const safeLimit = Math.max(1, Math.min(Math.floor(options.limit ?? 10) || 10, 50));

  // Match user tags in memory so searching by tag name (with or without leading #) works across entities
  const userTags = await tagsDb.listByUser(userId);
  const tokenTagIds = tokens.map((token) => {
    const needle = token.replace(/^#+/, "").toLowerCase();
    if (!needle) return [];
    return userTags
      .filter((t) => t.name.toLowerCase().includes(needle))
      .map((t) => t._id);
  });

  // Pre-resolve senders matching any tag token if emails are being searched
  const tokenEmailSenders = requestedTypes.has("emails")
    ? await Promise.all(
        tokenTagIds.map((tagIds) =>
          tagIds.length > 0
            ? sendersDb.findByUserAndTagIds(userId, tagIds)
            : Promise.resolve([]),
        ),
      )
    : [];

  const regexes = tokens.map((t) => ({ $regex: escapeRegex(t), $options: "i" }));

  const searchLinks = async (): Promise<{ items: Serialized<LinkDoc>[]; count: number }> => {
    if (!requestedTypes.has("links")) return { items: [], count: 0 };
    const tokenClauses = regexes.map((rx, idx) => {
      const or: Record<string, unknown>[] = [
        { title: rx },
        { ogTitle: rx },
        { description: rx },
        { ogDescription: rx },
        { url: rx },
        { ogSiteName: rx },
      ];
      if (tokenTagIds[idx].length > 0) {
        or.push({ tagIds: { $in: tokenTagIds[idx] } });
      }
      return { $or: or };
    });

    const filter = { userId, $and: tokenClauses } as Filter<LinkDoc>;
    const [docs, count] = await Promise.all([
      linksCol()
        .find(filter, { projection: LINK_LIST_PROJECTION })
        .sort({ _id: -1 })
        .limit(safeLimit)
        .toArray(),
      linksCol().countDocuments(filter),
    ]);
    return { items: await attachFallbackScreenshots(serializeMany(docs)), count };
  };

  const searchEmails = async (): Promise<{ items: SearchEmailDoc[]; count: number }> => {
    if (!requestedTypes.has("emails")) return { items: [], count: 0 };
    const tokenClauses = regexes.map((rx, idx) => {
      const or: Record<string, unknown>[] = [
        { subject: rx },
        { fromName: rx },
        { fromEmail: rx },
        { textBody: rx },
        ...sendersDb.buildSenderEmailOrFilter(tokenEmailSenders[idx] ?? []),
      ];
      return { $or: or };
    });

    const filter = { userId, $and: tokenClauses } as Filter<EmailDoc>;
    const [docs, count] = await Promise.all([
      emailsCol()
        .find(filter)
        .sort({ _id: -1 })
        .limit(safeLimit)
        .toArray(),
      emailsCol().countDocuments(filter),
    ]);

    const items: SearchEmailDoc[] = serializeMany(docs).map((doc) => {
      const { textBody, htmlBody, ...rest } = doc;
      const snippet = buildEmailSnippet(textBody, tokens);
      const previewImage = extractEmailPreviewImage(htmlBody);
      return {
        ...rest,
        ...(snippet ? { snippet } : {}),
        ...(previewImage ? { previewImage } : {}),
      };
    });

    return { items, count };
  };

  const searchSources = async (): Promise<{ items: Serialized<SenderDoc>[]; count: number }> => {
    if (!requestedTypes.has("sources")) return { items: [], count: 0 };
    const tokenClauses = regexes.map((rx, idx) => {
      const or: Record<string, unknown>[] = [{ name: rx }, { email: rx }];
      if (tokenTagIds[idx].length > 0) {
        or.push({ tagIds: { $in: tokenTagIds[idx] } });
      }
      return { $or: or };
    });

    const filter = { userId, $and: tokenClauses } as Filter<SenderDoc>;
    const [docs, count] = await Promise.all([
      sendersCol()
        .find(filter, { projection: SENDER_LIST_PROJECTION })
        .sort({ _id: -1 })
        .limit(safeLimit)
        .toArray(),
      sendersCol().countDocuments(filter),
    ]);
    return { items: serializeMany(docs), count };
  };

  const searchDocuments = async (): Promise<{ items: SearchDocumentDoc[]; count: number }> => {
    if (!requestedTypes.has("documents")) return { items: [], count: 0 };
    const tokenClauses = regexes.map((rx, idx) => {
      const or: Record<string, unknown>[] = [{ title: rx }, { body: rx }];
      if (tokenTagIds[idx].length > 0) {
        or.push({ tagIds: { $in: tokenTagIds[idx] } });
      }
      return { $or: or };
    });

    const filter = { userId, $and: tokenClauses } as Filter<DocumentDoc>;
    const [docs, count] = await Promise.all([
      documentsCol()
        .find(filter)
        .sort({ _id: -1 })
        .limit(safeLimit)
        .toArray(),
      documentsCol().countDocuments(filter),
    ]);

    const items: SearchDocumentDoc[] = serializeMany(docs).map((doc) => {
      const { body, privateShareKey: _key, ...rest } = doc;
      // Extract a bounded window around the first matched token to avoid stripping full 500 KB bodies
      const lower = body.toLowerCase();
      let matchIdx = -1;
      for (const token of tokens) {
        const idx = lower.indexOf(token.toLowerCase());
        if (idx !== -1 && (matchIdx === -1 || idx < matchIdx)) {
          matchIdx = idx;
        }
      }
      const start = matchIdx > 250 ? matchIdx - 250 : 0;
      const windowText = body.slice(start, start + 1200);
      const plainWindow = stripMarkdownForSnippet(windowText, 1200);
      const snippet = buildEmailSnippet(plainWindow, tokens);
      return {
        ...rest,
        ...(snippet ? { snippet } : {}),
      };
    });

    return { items, count };
  };

  const [linksResult, emailsResult, sourcesResult, documentsResult] = await Promise.all([
    searchLinks(),
    searchEmails(),
    searchSources(),
    searchDocuments(),
  ]);

  return {
    links: linksResult.items,
    emails: emailsResult.items,
    sources: sourcesResult.items,
    documents: documentsResult.items,
    counts: {
      links: linksResult.count,
      emails: emailsResult.count,
      sources: sourcesResult.count,
      documents: documentsResult.count,
    },
  };
}
