import { accountEmail } from "../emails/layout";
import { Hono } from "hono";
import { isDuplicateKey } from "../db/mongo";
import { users } from "../db";
import { authMiddleware } from "../middleware/auth";
import { isAdmin } from "../admin";
import { rescheduleUndeliveredForUser } from "../inbound/ingest";
import { deliverDueEmails } from "../jobs/deliverDueEmails";
import { serializeSubscription } from "../billing/subscription";
import {
  cancelUserSubscriptionIfActive,
  createCheckoutSession,
  getStripePriceId,
  isStripeConfigured,
  syncCustomerEmail,
  syncCheckoutSession,
} from "../billing/stripe";

type Env = {
  Variables: {
    userId: string;
  };
};

export const authRoutes = new Hono<Env>();

const FRONTEND_URL = (
  process.env.FRONTEND_URL || "http://localhost:5173"
).replace(/\/+$/, "");

const USERNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,31}$/;
function validEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value.trim());
}

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_NAME_LENGTH = 100;

const CONTROL_OR_FORMAT_RE = /[\p{Cc}\p{Cf}]/u;

function parseName(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: "Name must be a string" };
  }
  const normalized = value.trim().replace(/\s+/g, " ");
  if (CONTROL_OR_FORMAT_RE.test(normalized)) {
    return { ok: false, error: "Name contains invalid characters" };
  }
  if (normalized.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `Name must be at most ${MAX_NAME_LENGTH} characters` };
  }
  return { ok: true, value: normalized };
}
const VALID_DIGEST_FREQUENCIES = new Set([
  "none",
  "realtime",
  "daily",
  "weekly",
  "monthly",
]);
const VALID_DIGEST_DAYS = new Set([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);
const DIGEST_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidTimeZone(tz: string): boolean {
  if (!tz) return true;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function extractBearerToken(header?: string): string | null {
  if (!header) return null;
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

// Pin the policy text so previously sent receipts keep their original wording.
const policyArchive = "https://github.com/zpthree/holdmymail.app/blob/22753991d339ffaa932998206e02f21a2047f6ae/policies";
const policyLinks = [
  { label: "Terms and Conditions", url: `${policyArchive}/terms-and-conditions.md` },
  { label: "Privacy Policy", url: `${policyArchive}/privacy.md` },
];

async function sendVerificationEmail(email: string, token: string) {
  const postmarkToken = process.env.POSTMARK_SERVER_TOKEN;
  if (!postmarkToken) {
    throw new Error("Verification email service is unavailable");
  }

  const verifyUrl = `${FRONTEND_URL}/auth/verify-email?token=${token}`;

  const res = await fetch("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Postmark-Server-Token": postmarkToken,
    },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      From: "Hold My Mail <noreply@holdmymail.app>",
      To: email,
      Subject: "Verify your Hold My Mail account",
      HtmlBody: accountEmail(
        "Welcome to Hold My Mail",
        "Verify your email address to activate your account.",
        "Verify email",
        verifyUrl,
        "This link expires in 24 hours. If you didn’t create an account, you can ignore this email.",
        policyLinks,
      ),
      TextBody: [
        `Verify your Hold My Mail account: ${verifyUrl}`,
        "This link expires in 24 hours. If you didn’t create an account, you can ignore this email.",
        ...policyLinks.map(link => `${link.label}: ${link.url}`),
      ].join("\n\n"),
      MessageStream: "outbound",
    }),
  });
  if (!res.ok) {
    console.error(
      `[auth] Failed to send verification email (${res.status}):`,
      await res.text().catch(() => ""),
    );
    throw new Error("Verification email delivery failed");
  }
}

authRoutes.get("/username-availability", async (c) => {
  const username = c.req.query("username")?.trim();
  if (!username) return c.json({ error: "Username required" }, 400);
  c.header("Cache-Control", "no-store");
  if (!USERNAME_RE.test(username) || isAdmin(username)) {
    return c.json({ available: false });
  }
  return c.json({ available: await users.isUsernameAvailable(username) });
});

// POST /auth/register
authRoutes.post("/register", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ error: "Invalid request body" }, 400);
  }
  const { email, password, username, name, interval } = body as Record<string, unknown>;

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    typeof username !== "string" ||
    !email.trim() ||
    !password ||
    !username.trim()
  ) {
    return c.json({ error: "Email, password, and username required" }, 400);
  }

  let normalizedName: string | undefined;
  if (name !== undefined) {
    const parsedName = parseName(name);
    if (!parsedName.ok) return c.json({ error: parsedName.error }, 400);
    normalizedName = parsedName.value || undefined;
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return c.json(
      { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` },
      400,
    );
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return c.json(
      { error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters` },
      400,
    );
  }
  if (!validEmail(email)) return c.json({ error: "Valid email is required" }, 400);
  if (isAdmin(username.trim())) return c.json({ error: "Username unavailable" }, 409);
  if (!USERNAME_RE.test(username.trim())) {
    return c.json(
      {
        error:
          "Username must be 2-32 characters using letters, numbers, hyphens, or underscores",
      },
      400,
    );
  }

  if (interval !== undefined && (
    (interval !== "month" && interval !== "year") ||
    !isStripeConfigured() || !getStripePriceId(interval)
  )) {
    return c.json({ error: "Choose an available subscription plan" }, 400);
  }

  try {
    const passwordHash = await Bun.password.hash(password);
    const user = await users.register({
      email,
      passwordHash,
      username,
      name: normalizedName,
    });

    // Create verification token and send email
    const verificationToken = crypto.randomUUID();
    await users.createVerificationToken({
      token: verificationToken,
      userId: user.id,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
    });

    await sendVerificationEmail(user.email, verificationToken).catch((err) => {
      console.error("[auth] Verification email error:", err);
    });

    if (interval && !isAdmin(user.username, user.email)) {
      try {
        const account = await users.getById(user.id);
        if (!account) throw new Error("New account could not be loaded");
        const checkout = await createCheckoutSession(account, interval, "signup");
        return c.json({ ...user, checkoutUrl: checkout.url }, 201);
      } catch (err) {
        console.error("[billing] Signup checkout failed", err);
        return c.json({ ...user, checkoutUnavailable: true }, 201);
      }
    }
    return c.json(user, 201);
  } catch (e: any) {
    if (
      e.message?.includes("already exists") ||
      e.message?.includes("already taken")
    ) {
      return c.json({ error: e.message }, 409);
    }
    throw e;
  }
});

// POST /auth/login
authRoutes.post("/login", async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = body?.email;
  const password = body?.password;

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    return c.json({ error: "Invalid credentials" }, 401);
  }

  const user = await users.getByEmail(email);

  if (!user) {
    return c.json({ error: "Invalid credentials" }, 401);
  }

  const valid = await Bun.password.verify(password, user.passwordHash);
  if (!valid) {
    return c.json({ error: "Invalid credentials" }, 401);
  }

  if (!user.emailVerified) {
    return c.json(
      {
        error:
          "Please verify your email before logging in. Check your inbox for the verification link.",
      },
      403,
    );
  }

  // Checkout can finish just before the first login, ahead of its webhook.
  if (user.stripeCustomerId && !user.stripeSubscriptionId) {
    try {
      await syncCheckoutSession(user);
    } catch (err) {
      console.error("[billing] Could not refresh subscription at login", err);
    }
  }

  const token = crypto.randomUUID();
  await users.createToken({
    token,
    userId: user._id,
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
    credentialVersion: user.credentialVersion ?? 0,
  });

  return c.json({ token, userId: user._id });
});

// POST /auth/verify-email
authRoutes.post("/verify-email", async (c) => {
  const body = await c.req.json().catch(() => null);
  const token = body?.token;

  if (typeof token !== "string" || !token) {
    return c.json({ error: "Token is required" }, 400);
  }

  const verificationToken = await users.getVerificationToken(token);

  if (!verificationToken) {
    return c.json({ error: "Invalid or expired verification link" }, 400);
  }

  if (verificationToken.expiresAt < Date.now()) {
    await users.deleteVerificationToken(token);
    return c.json(
      { error: "Verification link has expired. Please request a new one." },
      400,
    );
  }

  if (verificationToken.newEmail) {
    try {
      const user = await users.confirmEmailChange(verificationToken.userId, token, verificationToken.newEmail);
      if (!user) return c.json({ error: "This email change is no longer pending" }, 400);
      await syncCustomerEmail(user, user.email);
    } catch (err) {
      if (isDuplicateKey(err)) return c.json({ error: "Email already exists" }, 409);
      throw err;
    }
  } else {
    await users.verifyEmail(verificationToken.userId);
  }
  await users.deleteVerificationToken(token);

  return c.json({ message: "Email verified successfully" });
});

// POST /auth/resend-verification
authRoutes.post("/resend-verification", async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = body?.email;

  if (typeof email !== "string" || !email.trim()) {
    return c.json({ error: "Email is required" }, 400);
  }

  const user = await users.getByEmail(email);

  if (!user) {
    // Don't reveal whether the email exists
    return c.json({
      message:
        "If an account with that email exists, a verification link has been sent.",
    });
  }

  if (user.emailVerified) {
    return c.json({
      message:
        "If an account with that email exists, a verification link has been sent.",
    });
  }

  const verificationToken = crypto.randomUUID();
  await users.createVerificationToken({
    token: verificationToken,
    userId: user._id,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
  });

  await sendVerificationEmail(user.email, verificationToken).catch((err) => {
    console.error("[auth] Resend verification email error:", err);
  });

  return c.json({
    message:
      "If an account with that email exists, a verification link has been sent.",
  });
});

// POST /auth/forgot-password
authRoutes.post("/forgot-password", async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = body?.email;

  if (typeof email !== "string" || !email.trim()) {
    return c.json({ error: "Email is required" }, 400);
  }

  // Always return success to avoid revealing whether the email exists
  const successMsg =
    "If an account with that email exists, a password reset link has been sent.";

  const user = await users.getByEmail(email);
  if (!user) {
    return c.json({ message: successMsg });
  }

  const resetToken = crypto.randomUUID();
  await users.createPasswordResetToken({
    credentialVersion: user.credentialVersion ?? 0,
    token: resetToken,
    userId: user._id,
    expiresAt: Date.now() + 60 * 60 * 1000, // 1 hour
  });

  const postmarkToken = process.env.POSTMARK_SERVER_TOKEN;
  if (postmarkToken) {
    const resetUrl = `${FRONTEND_URL}/auth/reset-password?token=${resetToken}`;
    const res = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": postmarkToken,
      },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        From: "Hold My Mail <noreply@holdmymail.app>",
        To: user.email,
        Subject: "Reset your Hold My Mail password",
        HtmlBody: accountEmail(
          "Reset your password",
          "Choose a new password for your Hold My Mail account.",
          "Reset password",
          resetUrl,
          "This link expires in 1 hour. If you didn’t request a password reset, you can ignore this email.",
        ),
        TextBody: `Reset your Hold My Mail password: ${resetUrl}\n\nThis link expires in 1 hour.`,
        MessageStream: "outbound",
      }),
    }).catch((err) => {
      console.error("[auth] Failed to send password reset email:", err);
      return null;
    });
    if (res && !res.ok) {
      console.error(
        `[auth] Password reset email failed (${res.status}):`,
        await res.text().catch(() => ""),
      );
    }
  }

  return c.json({ message: successMsg });
});

// POST /auth/reset-password
authRoutes.post("/reset-password", async (c) => {
  const body = await c.req.json().catch(() => null);
  const token = body?.token;
  const password = body?.password;

  if (typeof token !== "string" || !token || typeof password !== "string" || !password) {
    return c.json({ error: "Token and password are required" }, 400);
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return c.json(
      { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` },
      400,
    );
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return c.json(
      { error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters` },
      400,
    );
  }

  const resetToken = await users.getPasswordResetToken(token);

  if (!resetToken) {
    return c.json({ error: "Invalid or expired reset link" }, 400);
  }

  if (resetToken.expiresAt < Date.now()) {
    await users.deletePasswordResetToken(token);
    return c.json(
      { error: "Reset link has expired. Please request a new one." },
      400,
    );
  }

  const passwordHash = await Bun.password.hash(password);
  if (!await users.updatePassword(resetToken.userId, passwordHash, resetToken.credentialVersion ?? 0)) {
    return c.json({ error: "Invalid or expired reset link" }, 400);
  }
  await users.deletePasswordResetTokensForUser(resetToken.userId);
  await users.deleteAllTokensForUser(resetToken.userId);

  return c.json({ message: "Password has been reset successfully" });
});

// POST /auth/logout
authRoutes.post("/logout", async (c) => {
  const token = extractBearerToken(c.req.header("Authorization"));

  if (token) {
    await users.deleteToken(token);
  }

  return c.json({ message: "Logged out" });
});

// POST /auth/token — mint a new token using an existing valid token
authRoutes.post("/token", async (c) => {
  const existingToken = extractBearerToken(c.req.header("Authorization"));
  if (!existingToken) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const authToken = await users.getToken(existingToken);

  if (!authToken || authToken.expiresAt < Date.now()) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const existingUser = await users.getById(authToken.userId);
  if (!existingUser) {
    await users.deleteToken(existingToken);
    return c.json({ error: "Unauthorized" }, 401);
  }
  if ((authToken.credentialVersion ?? 0) !== (existingUser.credentialVersion ?? 0)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const newToken = crypto.randomUUID();
  await users.createToken({
    token: newToken,
    userId: authToken.userId,
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
    credentialVersion: existingUser.credentialVersion ?? 0,
  });

  return c.json({ token: newToken, userId: authToken.userId });
});

// GET /auth/users
authRoutes.get("/users", authMiddleware, async (c) => {
  const authenticatedUser = await users.getById(c.get("userId"));
  if (
    !authenticatedUser ||
    !isAdmin(authenticatedUser.username, authenticatedUser.email)
  ) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const allUsers = await users.list();
  return c.json(
    allUsers.map((user) => ({
      id: user._id,
      email: user.email,
      username: user.username,
      name: user.name || "",
      deliveryEmail: user.deliveryEmail || "",
      emailVerified: Boolean(user.emailVerified),
      digestFrequency: user.digestFrequency || "none",
      createdAt: user._creationTime,
      isAdmin: isAdmin(user.username, user.email),
      subscription: serializeSubscription(user),
    })),
  );
});

// GET /auth/:id
authRoutes.get("/:id", authMiddleware, async (c) => {
  const id = c.req.param("id");
  const authenticatedUserId = c.get("userId");

  if (id !== authenticatedUserId) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const user = await users.getById(id);

  if (!user) {
    return c.json({ error: "User not found" }, 404);
  }

  return c.json({
    id: user._id,
    email: user.email,
    username: user.username,
    name: user.name || "",
    deliveryEmail: user.deliveryEmail || "",
    digestFrequency: user.digestFrequency || "none",
    digestDay: user.digestDay || "monday",
    digestTime: user.digestTime || "09:00",
    timezone: user.timezone || "",
    linksPublic: Boolean(user.linksPublic),
    newLinksPublic: user.newLinksPublic ?? true,
    theme: user.theme ?? "system",
    createdAt: user._creationTime,
    isAdmin: isAdmin(user.username, user.email),
    subscription: serializeSubscription(user),
  });
});

// PUT /auth/:id
authRoutes.put("/:id", authMiddleware, async (c) => {
  const id = c.req.param("id");
  const authenticatedUserId = c.get("userId");

  if (id !== authenticatedUserId) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ error: "Invalid request body" }, 400);
  }

  const currentUser = await users.getById(id);
  if (!currentUser) {
    return c.json({ error: "User not found" }, 404);
  }

  const updates: Record<string, string | boolean> = {};

  if (body.email !== undefined) {
    if (!validEmail(body.email)) {
      return c.json({ error: "Valid email is required" }, 400);
    }
    const normalizedEmail = body.email.trim().toLowerCase();
    if (normalizedEmail !== currentUser.email.toLowerCase()) {
      if (
        !isAdmin(currentUser.username, currentUser.email) &&
        isAdmin(undefined, normalizedEmail)
      ) {
        return c.json({ error: "Email address is not available" }, 403);
      }
      if (!(await users.isEmailAvailable(normalizedEmail, id))) {
        return c.json({ error: "Email already exists" }, 409);
      }
      if (typeof body.currentPassword !== "string" || body.currentPassword.length > MAX_PASSWORD_LENGTH ||
          !await Bun.password.verify(body.currentPassword, currentUser.passwordHash)) {
        return c.json({ error: "Current password is incorrect" }, 403);
      }
      updates.pendingEmailToken = crypto.randomUUID();
    }
  }

  let passwordChanged = false;
  if (body.password !== undefined) {
    if (typeof body.password !== "string" || body.password.length < MIN_PASSWORD_LENGTH) {
      return c.json(
        { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` },
        400,
      );
    }
    if (body.password.length > MAX_PASSWORD_LENGTH) {
      return c.json(
        { error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters` },
        400,
      );
    }
    if (typeof body.currentPassword !== "string" || !body.currentPassword) {
      return c.json({ error: "Current password is required" }, 400);
    }
    const valid = await Bun.password.verify(
      body.currentPassword,
      currentUser.passwordHash,
    );
    if (!valid) {
      return c.json({ error: "Current password is incorrect" }, 403);
    }
    updates.passwordHash = await Bun.password.hash(body.password);
    passwordChanged = true;
  }

  if (body.name !== undefined) {
    const parsedName = parseName(body.name);
    if (!parsedName.ok) {
      return c.json({ error: parsedName.error }, 400);
    }
    updates.name = parsedName.value;
  }

  if (body.theme !== undefined) {
    if (!["system", "light", "dark"].includes(body.theme)) {
      return c.json({ error: "Invalid theme" }, 400);
    }
    updates.theme = body.theme;
  }
  if (body.deliveryEmail !== undefined) {
    if (typeof body.deliveryEmail !== "string" || (body.deliveryEmail.trim() && !validEmail(body.deliveryEmail))) {
      return c.json({ error: "Invalid deliveryEmail" }, 400);
    }
    updates.deliveryEmail = body.deliveryEmail.trim();
  }
  if (body.digestFrequency !== undefined) {
    if (
      typeof body.digestFrequency !== "string" ||
      !VALID_DIGEST_FREQUENCIES.has(body.digestFrequency)
    ) {
      return c.json({ error: "Invalid digestFrequency" }, 400);
    }
    updates.digestFrequency = body.digestFrequency;
  }
  if (body.digestDay !== undefined) {
    if (
      typeof body.digestDay !== "string" ||
      !VALID_DIGEST_DAYS.has(body.digestDay.toLowerCase())
    ) {
      return c.json({ error: "Invalid digestDay" }, 400);
    }
    updates.digestDay = body.digestDay.toLowerCase();
  }
  if (body.digestTime !== undefined) {
    if (
      typeof body.digestTime !== "string" ||
      !DIGEST_TIME_RE.test(body.digestTime)
    ) {
      return c.json({ error: "Invalid digestTime" }, 400);
    }
    updates.digestTime = body.digestTime;
  }
  if (body.timezone !== undefined) {
    if (typeof body.timezone !== "string" || !isValidTimeZone(body.timezone)) {
      return c.json({ error: "Invalid timezone" }, 400);
    }
    updates.timezone = body.timezone;
  }
  if (typeof body.linksPublic === "boolean")
    updates.linksPublic = body.linksPublic;

  if (body.newLinksPublic !== undefined) {
    if (typeof body.newLinksPublic !== "boolean")
      return c.json({ error: "newLinksPublic must be a boolean" }, 400);
    updates.newLinksPublic = body.newLinksPublic;
  }

  if (typeof updates.pendingEmailToken === "string" && !process.env.POSTMARK_SERVER_TOKEN) {
    return c.json({ error: "Email verification service is not configured" }, 503);
  }

  const sensitive = passwordChanged || Boolean(updates.pendingEmailToken);
  const currentToken = passwordChanged
    ? extractBearerToken(c.req.header("Authorization")) ?? undefined
    : undefined;
  const user = await users.update(
    id,
    updates,
    sensitive ? currentUser.passwordHash : undefined,
    sensitive ? (currentUser.credentialVersion ?? 0) : undefined,
  );

  if (!user) {
    return c.json(
      { error: sensitive ? "Credentials changed concurrently, please retry" : "User not found" },
      sensitive ? 409 : 404,
    );
  }

  if (passwordChanged) {
    if (currentToken) {
      await users.updateTokenCredentialVersion(
        currentToken,
        user.credentialVersion ?? 0,
      );
    }
    await users.deleteAllTokensForUser(id, currentToken);
  }

  if (typeof updates.pendingEmailToken === "string") {
    const newEmail = body.email.trim().toLowerCase();
    await users.createVerificationToken({
      userId: id, token: updates.pendingEmailToken, newEmail,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    });
    await sendVerificationEmail(newEmail, updates.pendingEmailToken);
  }

  const digestSettingsChanged =
    body.digestFrequency !== undefined ||
    body.digestDay !== undefined ||
    body.digestTime !== undefined ||
    body.timezone !== undefined;

  if (digestSettingsChanged) {
    try {
      await rescheduleUndeliveredForUser(id);
      void deliverDueEmails().catch((err) =>
        console.error("[digest] deliver after settings save failed:", err),
      );
    } catch (err) {
      console.error("[digest] reschedule after settings save failed:", err);
    }
  }

  return c.json({ id: user._id, email: user.email, name: user.name || "" });
});

// DELETE /auth/:id
authRoutes.delete("/:id", authMiddleware, async (c) => {
  const id = c.req.param("id");
  const authenticatedUserId = c.get("userId");

  if (id !== authenticatedUserId) {
    return c.json({ error: "Forbidden" }, 403);
  }

  try {
    const user = await users.getById(id);
    if (user) {
      await cancelUserSubscriptionIfActive(user);
    }
    await users.remove(id);
    return c.json({ message: "User deleted" });
  } catch {
    return c.json({ error: "User not found" }, 404);
  }
});
