import { accountEmail } from "../emails/layout";
import { Hono } from "hono";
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

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

// Pin the policy text so previously sent receipts keep their original wording.
const policyArchive = "https://github.com/zpthree/holdmymail.app/blob/22753991d339ffaa932998206e02f21a2047f6ae/policies";
const policyLinks = [
  { label: "Terms and Conditions", url: `${policyArchive}/terms-and-conditions.md` },
  { label: "Privacy Policy", url: `${policyArchive}/privacy.md` },
];

async function sendVerificationEmail(email: string, token: string) {
  const postmarkToken = process.env.POSTMARK_SERVER_TOKEN;
  if (!postmarkToken) {
    console.error(
      "POSTMARK_SERVER_TOKEN not set — skipping verification email",
    );
    return;
  }

  const verifyUrl = `${FRONTEND_URL}/auth/verify-email?token=${token}`;

  await fetch("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Postmark-Server-Token": postmarkToken,
    },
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
}

authRoutes.get("/username-availability", async (c) => {
  const username = c.req.query("username")?.trim();
  if (!username) return c.json({ error: "Username required" }, 400);
  c.header("Cache-Control", "no-store");
  return c.json({ available: await users.isUsernameAvailable(username) });
});

// POST /auth/register
authRoutes.post("/register", async (c) => {
  const { email, password, username, interval } = await c.req.json();

  if (!email || !password || !username) {
    return c.json({ error: "Email, password, and username required" }, 400);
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
    });

    // Create verification token and send email
    const verificationToken = crypto.randomUUID();
    await users.createVerificationToken({
      token: verificationToken,
      userId: user.id,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
    });

    await sendVerificationEmail(email, verificationToken);

    if (interval && !isAdmin(username, email)) {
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
  const { email, password } = await c.req.json();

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
  });

  return c.json({ token, userId: user._id });
});

// POST /auth/verify-email
authRoutes.post("/verify-email", async (c) => {
  const { token } = await c.req.json();

  if (!token) {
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

  await users.verifyEmail(verificationToken.userId);
  await users.deleteVerificationToken(token);

  return c.json({ message: "Email verified successfully" });
});

// POST /auth/resend-verification
authRoutes.post("/resend-verification", async (c) => {
  const { email } = await c.req.json();

  if (!email) {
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

  await sendVerificationEmail(user.email, verificationToken);

  return c.json({
    message:
      "If an account with that email exists, a verification link has been sent.",
  });
});

// POST /auth/forgot-password
authRoutes.post("/forgot-password", async (c) => {
  const { email } = await c.req.json();

  if (!email) {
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
    token: resetToken,
    userId: user._id,
    expiresAt: Date.now() + 60 * 60 * 1000, // 1 hour
  });

  const postmarkToken = process.env.POSTMARK_SERVER_TOKEN;
  if (postmarkToken) {
    const resetUrl = `${FRONTEND_URL}/auth/reset-password?token=${resetToken}`;
    await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": postmarkToken,
      },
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
        MessageStream: "outbound",
      }),
    });
  }

  return c.json({ message: successMsg });
});

// POST /auth/reset-password
authRoutes.post("/reset-password", async (c) => {
  const { token, password } = await c.req.json();

  if (!token || !password) {
    return c.json({ error: "Token and password are required" }, 400);
  }

  if (password.length < 8) {
    return c.json({ error: "Password must be at least 8 characters" }, 400);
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
  await users.updatePassword(resetToken.userId, passwordHash);
  await users.deletePasswordResetToken(token);

  return c.json({ message: "Password has been reset successfully" });
});

// POST /auth/logout
authRoutes.post("/logout", async (c) => {
  const authHeader = c.req.header("Authorization");
  const token = authHeader?.replace("Bearer ", "");

  if (token) {
    await users.deleteToken(token);
  }

  return c.json({ message: "Logged out" });
});

// POST /auth/token — mint a new token using an existing valid token
authRoutes.post("/token", async (c) => {
  const authHeader = c.req.header("Authorization");
  if (!authHeader) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const existingToken = authHeader.replace("Bearer ", "");
  const authToken = await users.getToken(existingToken);

  if (!authToken || authToken.expiresAt < Date.now()) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const newToken = crypto.randomUUID();
  await users.createToken({
    token: newToken,
    userId: authToken.userId,
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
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

  try {
    const user = await users.getById(id);

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    return c.json({
      id: user._id,
      email: user.email,
      username: user.username,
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
  } catch {
    return c.json({ error: "User not found" }, 404);
  }
});

// PUT /auth/:id
authRoutes.put("/:id", authMiddleware, async (c) => {
  const id = c.req.param("id");
  const authenticatedUserId = c.get("userId");

  if (id !== authenticatedUserId) {
    return c.json({ error: "Forbidden" }, 403);
  }

  try {
    const body = await c.req.json();
    const updates: Record<string, string | boolean> = {};

    if (body.email) updates.email = body.email;
    if (body.password) {
      if (!body.currentPassword) {
        return c.json({ error: "Current password is required" }, 400);
      }
      const user = await users.getById(id);
      if (!user) {
        return c.json({ error: "User not found" }, 404);
      }
      const valid = await Bun.password.verify(
        body.currentPassword,
        user.passwordHash,
      );
      if (!valid) {
        return c.json({ error: "Current password is incorrect" }, 403);
      }
      updates.passwordHash = await Bun.password.hash(body.password);
    }
    if (body.theme !== undefined) {
      if (!["system", "light", "dark"].includes(body.theme)) {
        return c.json({ error: "Invalid theme" }, 400);
      }
      updates.theme = body.theme;
    }
    if (body.deliveryEmail !== undefined)
      updates.deliveryEmail = body.deliveryEmail;
    if (body.digestFrequency) updates.digestFrequency = body.digestFrequency;
    if (body.digestDay) updates.digestDay = body.digestDay;
    if (body.digestTime) updates.digestTime = body.digestTime;
    if (body.timezone !== undefined) updates.timezone = body.timezone;
    if (typeof body.linksPublic === "boolean")
      updates.linksPublic = body.linksPublic;

    if (body.newLinksPublic !== undefined) {
      if (typeof body.newLinksPublic !== "boolean")
        return c.json({ error: "newLinksPublic must be a boolean" }, 400);
      updates.newLinksPublic = body.newLinksPublic;
    }

    const user = await users.update(id, updates);

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    if (body.email) {
      await syncCustomerEmail(user, body.email);
    }

    const digestSettingsChanged =
      body.digestFrequency !== undefined ||
      body.digestDay !== undefined ||
      body.digestTime !== undefined ||
      body.timezone !== undefined;

    if (digestSettingsChanged) {
      try {
        await rescheduleUndeliveredForUser(id);
        await deliverDueEmails();
      } catch (err) {
        console.error("[digest] deliver after settings save failed:", err);
      }
    }

    return c.json({ id: user._id, email: user.email });
  } catch {
    return c.json({ error: "User not found" }, 404);
  }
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
