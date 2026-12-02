import { timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { ingestInboundEmail } from "../inbound/ingest";
import { replayInboundFromPostmark } from "../jobs/replayInbound";
import { deliverDueEmails } from "../jobs/deliverDueEmails";
import { authMiddleware } from "../middleware/auth";
import { users } from "../db";
import { isAdmin } from "../admin";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function isAuthorizedInboundRequest(c: Context): boolean {
  const expectedUser = process.env.POSTMARK_INBOUND_USER?.trim();
  const expectedPass = process.env.POSTMARK_INBOUND_PASS?.trim();
  const expectedSecret = process.env.POSTMARK_INBOUND_SECRET?.trim();

  // If no inbound webhook credentials are configured, allow with a warning so
  // existing deployments do not break before configuring Postmark Basic Auth.
  if (!expectedUser && !expectedPass && !expectedSecret) {
    return true;
  }

  if (expectedSecret) {
    const provided =
      c.req.header("X-Postmark-Webhook-Secret") ?? c.req.query("secret") ?? "";
    if (provided && safeCompare(provided, expectedSecret)) {
      return true;
    }
  }

  if (expectedUser && expectedPass) {
    const authHeader = c.req.header("Authorization") ?? "";
    if (authHeader.startsWith("Basic ")) {
      try {
        const decoded = Buffer.from(authHeader.slice(6), "base64").toString("utf8");
        const sep = decoded.indexOf(":");
        if (sep > 0) {
          const user = decoded.slice(0, sep);
          const pass = decoded.slice(sep + 1);
          if (safeCompare(user, expectedUser) && safeCompare(pass, expectedPass)) {
            return true;
          }
        }
      } catch {
        return false;
      }
    }
  }

  return false;
}

type Env = {
  Variables: {
    userId: string;
  };
};

export const mailRoutes = new Hono<Env>();

mailRoutes.get("/", (c) => {
  return c.json({ status: "ok", endpoint: "mail" });
});

mailRoutes.post("/replay", authMiddleware, async (c) => {
  const user = await users.getById(c.get("userId"));
  if (!user || !isAdmin(user.username, user.email)) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const summary = await replayInboundFromPostmark({
    fromdate: body.fromdate,
    todate: body.todate,
  });

  return c.json(summary);
});

mailRoutes.post("/deliver-digests", authMiddleware, async (c) => {
  const user = await users.getById(c.get("userId"));
  if (!user || !isAdmin(user.username, user.email)) {
    return c.json({ error: "Forbidden" }, 403);
  }

  try {
    const result = await deliverDueEmails();
    return c.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Digest delivery failed";
    return c.json({ error: message }, 500);
  }
});

mailRoutes.post("/", async (c) => {
  if (!isAuthorizedInboundRequest(c)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  let payload: Parameters<typeof ingestInboundEmail>[0];

  try {
    payload = await c.req.json();
  } catch {
    return c.json({ status: "ok" }, 200);
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    typeof payload.OriginalRecipient !== "string" ||
    !payload.OriginalRecipient
  ) {
    return c.json({ status: "ok" }, 200);
  }

  const result = await ingestInboundEmail(payload);

  if (result.status === "stored") {
    return c.json({ success: true, emailId: result.emailId });
  }
  if (result.status === "duplicate") {
    return c.json({ success: true, emailId: result.emailId, duplicate: true });
  }
  if (result.status === "unknown_recipient") {
    return c.json({ error: "Unknown recipient" }, 404);
  }

  return c.json({ error: result.reason }, 400);
});
