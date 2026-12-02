import { comments } from "./db";
import { MAX_COMMENT_LENGTH } from "./db/comments";
import type { Serialized } from "./db/mongo";
import type { LinkCommentDoc } from "./db/types";

export interface PublicComment {
  _id: string;
  linkId: string;
  username: string;
  parentId?: string;
  body: string;
  _creationTime: number;
  isLinkOwner: boolean;
}

export function serializeComment(
  comment: Serialized<LinkCommentDoc>,
  linkOwnerUserId: string,
): PublicComment {
  return {
    _id: comment._id,
    linkId: comment.linkId,
    username: comment.username,
    ...(comment.parentId ? { parentId: comment.parentId } : {}),
    body: comment.body,
    _creationTime: comment._creationTime,
    isLinkOwner: comment.userId === linkOwnerUserId,
  };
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
