import { Hono } from "hono";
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
import { buildDigestSummaryHtml } from "./emails/digest";
import { connectMongo } from "./db";
import { deliverDueEmails } from "./jobs/deliverDueEmails";

const app = new Hono();

// Compress JSON & HTML responses (slashes email/digest payloads by ~80-90%)
app.use("*", compress());

// CORS — allow the SvelteKit frontend and Chrome extension
app.use(
  "*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);

// Base routes
app.get("/", (c) => c.text("Welcome to Hold My Mail!"));
app.get("/health", (c) => c.json({ status: "ok" }));
app.get("/ping", (c) => {
  c.header("Cache-Control", "no-store");
  return c.body(null, 204);
});

// Email template preview (dev only)
app.get("/preview/digest", (c) => {
  const html = buildDigestSummaryHtml({
    date: new Date(),
    digestId: "sample-digest-id",
    username: "sample-user",
    frequency: "weekly",
    emails: [
      { _id: "first-email", subject: "This week’s newsletter", read: false },
      { _id: "second-email", subject: "Your monthly update", read: true },
    ],
    savedLinkCount: 3,
    followedLinkCount: 2,
  });
  return c.html(html);
});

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

await connectMongo();

const MINUTE_MS = 60 * 1000;

async function runDeliverDueEmails() {
  try {
    const result = await deliverDueEmails();
    console.log(
      `[digest] checked, due=${result.due}, delivered=${result.delivered}`,
    );
  } catch (err) {
    console.error("[digest] deliverDueEmails failed:", err);
  }
}

runDeliverDueEmails();
setInterval(runDeliverDueEmails, MINUTE_MS);

const port = Number(process.env.PORT) || 3000;

Bun.serve({
  port,
  hostname: "0.0.0.0",
  fetch: app.fetch.bind(app),
});

console.log(`🚀 Server running at http://0.0.0.0:${port}`);
