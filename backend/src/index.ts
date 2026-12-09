import { getFrontendUrl } from "./config";
import { closeMongo } from "./db/mongo";
import { rateLimit } from "./middleware/rateLimit";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { authRoutes } from "./routes/auth";
import { senderRoutes } from "./routes/sender";
import { emailRoutes } from "./routes/email";
import { mailRoutes } from "./routes/mail";
import { digestRoutes } from "./routes/digest";
import { linkRoutes } from "./routes/link";
import { tagRoutes } from "./routes/tag";
import { publicRoutes } from "./routes/public";
import { billingRoutes } from "./routes/billing";
import { searchRoutes } from "./routes/search";
import { apiKeyRoutes } from "./routes/apiKey";
import { documentRoutes } from "./routes/document";
import { mcpRoutes } from "./routes/mcp";
import { buildDigestSummaryHtml } from "./emails/digest";
import { connectMongo } from "./db";
import { deliverDueEmails, drainDigestQueue } from "./jobs/deliverDueEmails";

const app = new Hono();

const ALLOWED_ORIGINS = new Set<string>(
  [
    getFrontendUrl("https://holdmymail.app"),
    "https://holdmymail.app",
    `chrome-extension://${process.env.CHROME_EXTENSION_ID || "afnocnphhpklmalefkmocoofjpkmfdca"}`,
    ...(process.env.NODE_ENV !== "production"
      ? ["http://localhost:5173", "http://127.0.0.1:5173"]
      : []),
  ].map((u) => u.replace(/\/+$/, "")),
);

// Compress JSON & HTML responses (slashes email/digest payloads by ~80-90%)
app.use("*", compress());

// Baseline security headers
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});

// CORS — allow the SvelteKit frontend and Chrome extension
app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return "";
      if (ALLOWED_ORIGINS.has(origin)) {
        return origin;
      }
      return "";
    },
    allowHeaders: ["Content-Type", "Authorization", "Mcp-Protocol-Version", "Mcp-Session-Id"],
    allowMethods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);

app.use("/auth/*", rateLimit(600));
const limitCredentials = rateLimit(60);
for (const path of ["login", "register", "forgot-password", "resend-verification", "reset-password"]) {
  app.use(`/auth/${path}`, limitCredentials);
}
app.use("/public/*", rateLimit(600));
app.use("/document/shared/*", rateLimit(600));
app.use("/mail/*", rateLimit(600));
app.use("/billing/*", rateLimit(300));
app.use("/mcp", rateLimit(300));
app.use("/mcp/*", rateLimit(300));

// Enforce request payload ceiling (5 MB accommodates inbound mail & base64 screenshots)
app.use(
  "*",
  bodyLimit({
    maxSize: 5 * 1024 * 1024,
    onError: (c) => c.json({ error: "Request body too large" }, 413),
  }),
);

app.onError((err, c) => {
  console.error("[server] Unhandled error:", err);
  return c.json({ error: "Internal server error" }, 500);
});

// Base routes
app.get("/", (c) => c.text("Welcome to Hold My Mail!"));
app.get("/health", (c) => c.json({ status: "ok" }));
app.get("/ping", (c) => {
  c.header("Cache-Control", "no-store");
  return c.body(null, 204);
});

// Email template preview (dev only)
if (process.env.NODE_ENV !== "production") {
  app.get("/preview/digest", (c) => {
    const html = buildDigestSummaryHtml({
      date: new Date(),
      digestId: "sample-digest-id",
      username: "sample-user",
      frequency: "weekly",
      emailCount: 2,
      savedLinkCount: 3,
      followedLinkCount: 2,
    });
    return c.html(html);
  });
}

// Mount route groups
app.route("/auth", authRoutes);
app.route("/sender", senderRoutes);
app.route("/email", emailRoutes);
app.route("/mail", mailRoutes);
app.route("/digest", digestRoutes);
app.route("/link", linkRoutes);
app.route("/tag", tagRoutes);
app.route("/public", publicRoutes);
app.route("/billing", billingRoutes);
app.route("/search", searchRoutes);
app.route("/api-keys", apiKeyRoutes);
app.route("/document", documentRoutes);
app.route("/mcp", mcpRoutes);

await connectMongo();

const inboundUser = process.env.POSTMARK_INBOUND_USER?.trim();
const inboundPass = process.env.POSTMARK_INBOUND_PASS?.trim();
if (Boolean(inboundUser) !== Boolean(inboundPass)) {
  console.warn("[mail] Configure both POSTMARK_INBOUND_USER and POSTMARK_INBOUND_PASS for Basic Auth");
}
if (!(inboundUser && inboundPass) && !process.env.POSTMARK_INBOUND_SECRET?.trim()) {
  console.warn(process.env.NODE_ENV === "production"
    ? "[mail] Inbound delivery disabled until webhook credentials are configured"
    : "[mail] Development inbound endpoint accepts unauthenticated requests");
}

const MINUTE_MS = 60 * 1000;
let digestRunning = false;

async function runDeliverDueEmails() {
  if (digestRunning) return;
  digestRunning = true;
  try {
    const result = await deliverDueEmails();
    console.log(
      `[digest] checked, due=${result.due}, delivered=${result.delivered}`,
    );
  } catch (err) {
    console.error("[digest] deliverDueEmails failed:", err);
  } finally {
    digestRunning = false;
  }
}

let activeRun = runDeliverDueEmails();
const timer = setInterval(() => {
  if (!digestRunning) activeRun = runDeliverDueEmails();
}, MINUTE_MS);

const port = Number(process.env.PORT) || 3000;

const server = Bun.serve({
  port,
  hostname: "0.0.0.0",
  fetch: app.fetch.bind(app),
});

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  await server.stop();
  await activeRun;
  await drainDigestQueue();
  await closeMongo();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);

console.log(`🚀 Server running at http://0.0.0.0:${port}`);
