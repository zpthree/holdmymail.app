import type { LinkComment } from "./api";

export const MAX_COMMENT_LENGTH = 2000;

export interface CommentNode extends LinkComment {
  replies: CommentNode[];
}

/**
 * Organizes a flat chronological list of comments into a nested reply tree.
 * Comments whose parentId is not present in the list are promoted to roots.
 */
export function buildCommentTree(comments: readonly LinkComment[]): CommentNode[] {
  const byId = new Map<string, CommentNode>();
  for (const comment of comments) {
    byId.set(comment._id, { ...comment, replies: [] });
  }

  const roots: CommentNode[] = [];
  for (const comment of comments) {
    const node = byId.get(comment._id)!;
    if (comment.parentId && comment.parentId !== comment._id) {
      const parent = byId.get(comment.parentId);
      if (parent) {
        parent.replies.push(node);
        continue;
      }
    }
    roots.push(node);
  }

  return roots;
}

export function formatCommentTime(ts: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
