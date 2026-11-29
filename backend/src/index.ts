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
import { buildDigestHtml, type DigestLink } from "./emails/digest";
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
  const sampleEmails = [
    {
      subject: "🚀 This Week in JavaScript",
      fromName: "Syntax.fm",
      fromEmail: "crew@syntax.fm",
      date: new Date().toISOString(),
      tags: ["dev"],
    },
    {
      subject: "Your Weekly Design Digest",
      fromName: "Sidebar",
      fromEmail: "newsletter@sidebar.io",
      date: new Date(Date.now() - 3600000).toISOString(),
      tags: ["design"],
    },
    {
      subject: "Node.js Security Update",
      fromName: "Node Weekly",
      fromEmail: "peter@cooperpress.com",
      date: new Date(Date.now() - 7200000).toISOString(),
      tags: ["dev"],
    },
    {
      subject: "Important: Confirm your source",
      fromName: "Adam Wathan",
      fromEmail: "adam@tailwindcss.com",
      date: new Date(Date.now() - 86400000).toISOString(),
      tags: ["design"],
    },
    {
      subject: "Fwd: Shop cordless tools from Festool",
      fromName: "Zach Patrick",
      fromEmail: "zach@example.com",
      date: new Date(Date.now() - 172800000).toISOString(),
      tags: [],
    },
  ];

  const sampleLinks: DigestLink[] = [
    {
      _id: "link1",
      url: "https://every-layout.dev/layouts/stack/",
      title: "The Stack Layout",
      ogSiteName: "Every Layout",
      favicon: "https://every-layout.dev/favicon.ico",
      createdAt: Date.now() - 3600000,
    },
    {
      _id: "link2",
      url: "https://github.com/shadcn-ui/ui",
      ogTitle: "shadcn/ui – Beautifully designed components",
      ogSiteName: "GitHub",
      createdAt: Date.now() - 7200000,
    },
    {
      _id: "link3",
      url: "https://www.example.com/really-long-url-that-should-get-truncated-in-the-digest-template-display",
      createdAt: Date.now() - 86400000,
    },
  ];

  const html = buildDigestHtml(
    sampleEmails.map((email, index) => ({ ...email, _id: `sample-email-${index + 1}` })),
    new Date(),
    "sample-digest-id",
    "weekly",
    sampleLinks,
  );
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
