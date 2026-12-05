import type { Context } from "hono";

export function parseLimit(
  raw: string | undefined,
  defaultLimit = 25,
  max = 100,
): number {
  const parsed = parseInt(raw || "", 10);
  return Math.max(1, Math.min(parsed || defaultLimit, max));
}

export function parsePagination(
  c: Context,
  opts: { defaultLimit?: number; max?: number } = {},
): { limit: number; cursor: string | null } {
  return {
    limit: parseLimit(c.req.query("limit"), opts.defaultLimit, opts.max),
    cursor: c.req.query("cursor") || null,
  };
}

export function formatPageResponse<T, R = T>(
  result: { page: T[]; continueCursor: string; isDone: boolean },
  items?: R[],
) {
  return {
    items: items ?? result.page,
    cursor: result.continueCursor,
    hasMore: !result.isDone,
  };
}
