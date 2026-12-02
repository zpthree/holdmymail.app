import { describe, expect, it } from "bun:test";
import { buildCommentTree, formatCommentTime } from "../src/lib/comments";
import type { LinkComment } from "../src/lib/api";

function makeComment(
  overrides: Partial<LinkComment> & { _id: string },
): LinkComment {
  return {
    linkId: "link-1",
    username: "alice",
    firstName: "Alice",
    body: "hello",
    _creationTime: 1_700_000_000_000,
    isLinkOwner: false,
    ...overrides,
  };
}

describe("buildCommentTree", () => {
  it("nests replies under their parent comments in chronological order", () => {
    const comments: LinkComment[] = [
      makeComment({ _id: "c1", body: "Root 1" }),
      makeComment({ _id: "c2", parentId: "c1", username: "bob", body: "Reply 1" }),
      makeComment({ _id: "c3", parentId: "c2", username: "carol", body: "Nested reply" }),
      makeComment({ _id: "c4", body: "Root 2" }),
      makeComment({ _id: "c5", parentId: "c1", username: "dave", body: "Reply 2" }),
    ];

    const tree = buildCommentTree(comments);
    expect(tree.map((c) => c._id)).toEqual(["c1", "c4"]);
    expect(tree[0].replies.map((c) => c._id)).toEqual(["c2", "c5"]);
    expect(tree[0].replies[0].replies.map((c) => c._id)).toEqual(["c3"]);
  });

  it("promotes orphaned replies with missing parents to root level", () => {
    const comments: LinkComment[] = [
      makeComment({ _id: "c2", parentId: "deleted-parent", body: "Orphan" }),
    ];

    const tree = buildCommentTree(comments);
    expect(tree.map((c) => c._id)).toEqual(["c2"]);
  });
});

describe("formatCommentTime", () => {
  it("formats relative and absolute timestamps cleanly", () => {
    const now = new Date("2026-12-02T12:00:00Z").getTime();
    expect(formatCommentTime(now - 10_000, now)).toBe("Just now");
    expect(formatCommentTime(now - 5 * 60_000, now)).toBe("5m ago");
    expect(formatCommentTime(now - 3 * 3_600_000, now)).toBe("3h ago");
    expect(formatCommentTime(now - 2 * 86_400_000, now)).toBe("2d ago");
    expect(formatCommentTime(now - 10 * 86_400_000, now)).toContain("2026");
  });
});
