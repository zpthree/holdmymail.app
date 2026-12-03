import { createHash } from "node:crypto";
import { comments, users } from "./db";
import { MAX_COMMENT_LENGTH } from "./db/comments";
import type { Serialized } from "./db/mongo";
import type { LinkCommentDoc, UserDoc } from "./db/types";

export interface PublicComment {
  _id: string;
  linkId: string;
  username: string;
  firstName: string;
  avatarUrl?: string;
  parentId?: string;
  body: string;
  _creationTime: number;
  isLinkOwner: boolean;
}

const CONTROL_OR_FORMAT_RE = /[\p{Cc}\p{Cf}]/gu;

export function extractFirstName(name?: string | null): string | undefined {
  if (typeof name !== "string") return undefined;
  const cleaned = name.replace(CONTROL_OR_FORMAT_RE, "").trim();
  const first = cleaned.split(/\s+/)[0];
  return first || undefined;
}

export function gravatarUrlForEmail(
  email?: string | null,
  size = 80,
): string | undefined {
  if (typeof email !== "string" || !email.trim()) return undefined;
  const hash = createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");
  return `https://www.gravatar.com/avatar/${hash}?d=404&s=${size}`;
}

export function publicAvatarPath(username: string, size = 80): string {
  return `/public/${encodeURIComponent(username)}/avatar?s=${size}`;
}

export function serializeComment(
  comment: Serialized<LinkCommentDoc>,
  linkOwnerUserId: string,
  author?: Pick<UserDoc, "name"> | null,
): PublicComment {
  const firstName = extractFirstName(author?.name) ?? comment.username;
  const avatarUrl = publicAvatarPath(comment.username, 80);
  return {
    _id: comment._id,
    linkId: comment.linkId,
    username: comment.username,
    firstName,
    avatarUrl,
    ...(comment.parentId ? { parentId: comment.parentId } : {}),
    body: comment.body,
    _creationTime: comment._creationTime,
    isLinkOwner: comment.userId === linkOwnerUserId,
  };
}

export async function serializeComments(
  items: Serialized<LinkCommentDoc>[],
  linkOwnerUserId: string,
): Promise<PublicComment[]> {
  if (items.length === 0) return [];
  const authorIds = [...new Set(items.map((item) => item.userId))];
  const authors = await users.getAuthorProfilesByIds(authorIds);
  const authorsById = new Map(authors.map((author) => [author._id, author]));
  return items.map((comment) =>
    serializeComment(comment, linkOwnerUserId, authorsById.get(comment.userId)),
  );
}

export function parseCommentInput(raw: unknown):
  | { ok: true; body: string; parentId?: string }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Invalid request body" };
  }

  const record = raw as Record<string, unknown>;
  if (typeof record.body !== "string") {
    return { ok: false, error: "Comment body is required" };
  }

  const body = record.body.trim();
  if (!body) {
    return { ok: false, error: "Comment body is required" };
  }
  if (body.length > MAX_COMMENT_LENGTH) {
    return {
      ok: false,
      error: `Comment must be ${MAX_COMMENT_LENGTH} characters or fewer`,
    };
  }

  let parentId: string | undefined;
  if (record.parentId !== undefined && record.parentId !== null && record.parentId !== "") {
    if (typeof record.parentId !== "string") {
      return { ok: false, error: "parentId must be a string" };
    }
    const trimmedParentId = record.parentId.trim();
    if (trimmedParentId) {
      parentId = trimmedParentId;
    }
  }

  return { ok: true, body, parentId };
}

export async function validateParentComment(
  linkId: string,
  parentId?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!parentId) return { ok: true };
  const parent = await comments.getById(parentId);
  if (!parent || parent.linkId !== linkId) {
    return { ok: false, error: "Parent comment not found" };
  }
  return { ok: true };
}
