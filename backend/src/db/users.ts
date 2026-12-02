import { col, serialize, serializeMany, toId, type Serialized } from "./mongo";
import type {
  BillingInterval,
  StripeWebhookEventDoc,
  SubscriptionStatus,
  TokenDoc,
  UserDoc,
} from "./types";

const users = () => col<UserDoc>("users");
const tokens = () => col<TokenDoc>("tokens");
const verificationTokens = () => col<TokenDoc>("verificationTokens");
const passwordResetTokens = () => col<TokenDoc>("passwordResetTokens");
const stripeWebhookEvents = () =>
  col<StripeWebhookEventDoc>("stripeWebhookEvents");

function now() {
  return Date.now();
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function caseInsensitiveExact(value: string): RegExp {
  return new RegExp(`^${escapeRegex(value)}$`, "i");
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  if (typeof username !== "string" || !username.trim()) return false;
  return !(await users().findOne(
    { username: caseInsensitiveExact(username.trim()) },
    { projection: { _id: 1 } },
  ));
}

export async function isEmailAvailable(
  email: string,
  excludeUserId?: string,
): Promise<boolean> {
  if (typeof email !== "string" || !email.trim()) return false;
  const filter: Record<string, unknown> = {
    email: caseInsensitiveExact(email.trim()),
  };
  if (excludeUserId) {
    const oid = toId(excludeUserId);
    if (oid) filter._id = { $ne: oid };
  }
  return !(await users().findOne(filter, { projection: { _id: 1 } }));
}

export async function register(args: {
  email: string;
  passwordHash: string;
  username: string;
}): Promise<{ id: string; email: string; username: string }> {
  const normalizedEmail = args.email.trim().toLowerCase();
  const normalizedUsername = args.username.trim().toLowerCase();

  if (!(await isEmailAvailable(normalizedEmail))) {
    throw new Error("Email already exists");
  }

  if (!(await isUsernameAvailable(normalizedUsername))) {
    throw new Error("Username already taken");
  }

  const result = await users().insertOne({
    email: normalizedEmail,
    passwordHash: args.passwordHash,
    username: normalizedUsername,
    _creationTime: now(),
  });

  return {
    id: result.insertedId.toString(),
    email: normalizedEmail,
    username: normalizedUsername,
  };
}

export async function getByEmail(
  email: string,
): Promise<Serialized<UserDoc> | null> {
  if (typeof email !== "string" || !email.trim()) return null;
  const trimmed = email.trim();
  const exact = await users().findOne({ email: trimmed });
  if (exact) return serialize(exact);
  const lower = trimmed.toLowerCase();
  if (lower !== trimmed) {
    const byLower = await users().findOne({ email: lower });
    if (byLower) return serialize(byLower);
  }
  return serialize(await users().findOne({ email: caseInsensitiveExact(trimmed) }));
}

export async function getByUsername(
  username: string,
): Promise<Serialized<UserDoc> | null> {
  if (typeof username !== "string" || !username.trim()) return null;
  const trimmed = username.trim();
  const exact = await users().findOne({ username: trimmed });
  if (exact) return serialize(exact);
  const lower = trimmed.toLowerCase();
  if (lower !== trimmed) {
    const byLower = await users().findOne({ username: lower });
    if (byLower) return serialize(byLower);
  }
  return serialize(
    await users().findOne({ username: caseInsensitiveExact(trimmed) }),
  );
}

export async function getById(id: string): Promise<Serialized<UserDoc> | null> {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await users().findOne({ _id: oid }));
}

export function normalizeFollowTags(raw?: readonly string[]): string[] {
  if (!raw?.length) return [];
  return [
    ...new Set(
      raw
        .filter((t): t is string => typeof t === "string")
        .map((t) => t.trim().slice(0, 64))
        .filter(Boolean),
    ),
  ]
    .sort()
    .slice(0, 20);
}

export function sameFollowTags(
  a?: readonly string[],
  b?: readonly string[],
): boolean {
  const na = normalizeFollowTags(a);
  const nb = normalizeFollowTags(b);
  return na.length === nb.length && na.every((tag, i) => tag === nb[i]);
}

function followEntryMatch(feedId: string, normalizedTags: string[]) {
  return normalizedTags.length === 0
    ? {
        userId: feedId,
        $or: [{ tags: { $exists: false } }, { tags: { $size: 0 } }],
      }
    : { userId: feedId, tags: normalizedTags };
}

export async function setFeedFollow(
  userId: string,
  feedId: string,
  following: boolean,
  filterTags: readonly string[] = [],
) {
  const _id = toId(userId);
  if (!_id) return;
  const normalizedTags = normalizeFollowTags(filterTags);
  const entryMatch = followEntryMatch(feedId, normalizedTags);

  if (following) {
    const entry =
      normalizedTags.length > 0
        ? { userId: feedId, tags: normalizedTags, followedAt: now() }
        : { userId: feedId, followedAt: now() };
    await users().updateOne(
      { _id, followedFeeds: { $not: { $elemMatch: entryMatch } } },
      { $push: { followedFeeds: entry } },
    );
  } else {
    await users().updateOne(
      { _id },
      { $pull: { followedFeeds: entryMatch } },
    );
  }
}

export async function list(): Promise<Serialized<UserDoc>[]> {
  const results = await users().find().sort({ _creationTime: -1 }).toArray();
  return serializeMany(results);
}

export async function update(
  id: string,
  updates: Record<string, unknown>,
): Promise<Serialized<UserDoc> | null> {
  const oid = toId(id);
  if (!oid) return null;
  const filtered = Object.fromEntries(
    Object.entries(updates).filter(([, v]) => v !== undefined),
  );
  if (Object.keys(filtered).length > 0) {
    await users().updateOne({ _id: oid }, { $set: filtered });
  }
  return serialize(await users().findOne({ _id: oid }));
}

export async function remove(id: string): Promise<void> {
  const oid = toId(id);
  if (!oid) return;
  const userId = oid.toString();

  // Delete comments on all links owned by this user as well as comments authored by this user
  const ownedLinks = await col("links")
    .find({ userId }, { projection: { _id: 1 } })
    .toArray();
  const ownedLinkIds = ownedLinks.map((l) => l._id.toString());

  await Promise.all([
    users().deleteOne({ _id: oid }),
    tokens().deleteMany({ userId }),
    verificationTokens().deleteMany({ userId }),
    passwordResetTokens().deleteMany({ userId }),
    col("emails").deleteMany({ userId }),
    col("senders").deleteMany({ userId }),
    col("tags").deleteMany({ userId }),
    col("digests").deleteMany({ userId }),
    col("links").deleteMany({ userId }),
    col("linkComments").deleteMany(
      ownedLinkIds.length > 0
        ? { $or: [{ userId }, { linkId: { $in: ownedLinkIds } }] }
        : { userId },
    ),
    users().updateMany(
      { "followedFeeds.userId": userId },
      { $pull: { followedFeeds: { userId } } },
    ),
  ]);
}

export async function createToken(args: {
  token: string;
  userId: string;
  expiresAt: number;
}): Promise<void> {
  await tokens().insertOne({ ...args, _creationTime: now() });
}

export async function getToken(
  token: string,
): Promise<Serialized<TokenDoc> | null> {
  if (typeof token !== "string" || !token) return null;
  return serialize(await tokens().findOne({ token }));
}

export async function deleteToken(token: string): Promise<void> {
  if (typeof token !== "string" || !token) return;
  await tokens().deleteOne({ token });
}

export async function deleteAllTokensForUser(
  userId: string,
  exceptToken?: string,
): Promise<void> {
  if (typeof userId !== "string" || !userId) return;
  await tokens().deleteMany(
    exceptToken ? { userId, token: { $ne: exceptToken } } : { userId },
  );
}

export async function createVerificationToken(args: {
  token: string;
  userId: string;
  expiresAt: number;
}): Promise<void> {
  await verificationTokens().insertOne({ ...args, _creationTime: now() });
}

export async function getVerificationToken(
  token: string,
): Promise<Serialized<TokenDoc> | null> {
  if (typeof token !== "string" || !token) return null;
  return serialize(await verificationTokens().findOne({ token }));
}

export async function deleteVerificationToken(token: string): Promise<void> {
  if (typeof token !== "string" || !token) return;
  await verificationTokens().deleteOne({ token });
}

export async function verifyEmail(userId: string): Promise<void> {
  const oid = toId(userId);
  if (!oid) return;
  await users().updateOne({ _id: oid }, { $set: { emailVerified: true } });
}

export async function createPasswordResetToken(args: {
  token: string;
  userId: string;
  expiresAt: number;
}): Promise<void> {
  await passwordResetTokens().insertOne({ ...args, _creationTime: now() });
}

export async function getPasswordResetToken(
  token: string,
): Promise<Serialized<TokenDoc> | null> {
  if (typeof token !== "string" || !token) return null;
  return serialize(await passwordResetTokens().findOne({ token }));
}

export async function deletePasswordResetToken(token: string): Promise<void> {
  if (typeof token !== "string" || !token) return;
  await passwordResetTokens().deleteOne({ token });
}

export async function deletePasswordResetTokensForUser(
  userId: string,
): Promise<void> {
  if (typeof userId !== "string" || !userId) return;
  await passwordResetTokens().deleteMany({ userId });
}

export async function updatePassword(
  userId: string,
  passwordHash: string,
): Promise<void> {
  const oid = toId(userId);
  if (!oid) return;
  await users().updateOne({ _id: oid }, { $set: { passwordHash } });
}

export async function getByStripeCustomerId(
  stripeCustomerId: string,
): Promise<Serialized<UserDoc> | null> {
  return serialize(await users().findOne({ stripeCustomerId }));
}

export async function getByStripeSubscriptionId(
  stripeSubscriptionId: string,
): Promise<Serialized<UserDoc> | null> {
  return serialize(await users().findOne({ stripeSubscriptionId }));
}

export interface SubscriptionUpdate {
  stripeCustomerId?: string;
  stripeSubscriptionId?: string | null;
  stripePriceId?: string | null;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionInterval?: BillingInterval | null;
  subscriptionCurrentPeriodEnd?: number | null;
  subscriptionTrialEnd?: number | null;
  subscriptionCancelAtPeriodEnd?: boolean;
  hasHadTrial?: boolean;
}

export async function updateSubscription(
  userId: string,
  updates: SubscriptionUpdate,
): Promise<Serialized<UserDoc> | null> {
  const oid = toId(userId);
  if (!oid) return null;

  const setFields: Record<string, unknown> = {};
  const unsetFields: Record<string, "" > = {};

  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    if (value === null) {
      unsetFields[key] = "";
    } else {
      setFields[key] = value;
    }
  }

  const updateOp: Record<string, unknown> = {};
  if (Object.keys(setFields).length > 0) updateOp.$set = setFields;
  if (Object.keys(unsetFields).length > 0) updateOp.$unset = unsetFields;

  if (Object.keys(updateOp).length > 0) {
    await users().updateOne({ _id: oid }, updateOp);
  }

  return serialize(await users().findOne({ _id: oid }));
}

export async function deleteStripeWebhookEvent(eventId: string): Promise<void> {
  await stripeWebhookEvents().deleteOne({ eventId });
}

/**
 * Records a Stripe webhook event ID for idempotency.
 * Returns true if this event has not been processed yet, false if duplicate.
 */
export async function recordStripeWebhookEvent(
  eventId: string,
  type: string,
): Promise<boolean> {
  try {
    await stripeWebhookEvents().insertOne({
      eventId,
      type,
      processedAt: now(),
    });
    return true;
  } catch (err: unknown) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      return false;
    }
    throw err;
  }
}
