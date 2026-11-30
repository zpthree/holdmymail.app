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

export async function isUsernameAvailable(username: string): Promise<boolean> {
  return !(await users().findOne({ username }, { projection: { _id: 1 } }));
}

export async function register(args: {
  email: string;
  passwordHash: string;
  username: string;
}): Promise<{ id: string; email: string; username: string }> {
  const existingEmail = await users().findOne({ email: args.email });
  if (existingEmail) throw new Error("Email already exists");

  if (!(await isUsernameAvailable(args.username))) throw new Error("Username already taken");

  const result = await users().insertOne({
    email: args.email,
    passwordHash: args.passwordHash,
    username: args.username,
    _creationTime: now(),
  });

  return {
    id: result.insertedId.toString(),
    email: args.email,
    username: args.username,
  };
}

export async function getByEmail(
  email: string,
): Promise<Serialized<UserDoc> | null> {
  return serialize(await users().findOne({ email }));
}

export async function getByUsername(
  username: string,
): Promise<Serialized<UserDoc> | null> {
  return serialize(await users().findOne({ username }));
}

export async function getById(id: string): Promise<Serialized<UserDoc> | null> {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await users().findOne({ _id: oid }));
}

export async function setFeedFollow(userId: string, feedId: string, following: boolean) {
  const _id = toId(userId);
  if (!_id) return;
  if (following) {
    await users().updateOne(
      { _id, "followedFeeds.userId": { $ne: feedId } },
      { $push: { followedFeeds: { userId: feedId, followedAt: now() } } },
    );
  } else {
    await users().updateOne({ _id }, { $pull: { followedFeeds: { userId: feedId } } });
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
  await users().deleteOne({ _id: oid });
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
  return serialize(await tokens().findOne({ token }));
}

export async function deleteToken(token: string): Promise<void> {
  await tokens().deleteOne({ token });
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
  return serialize(await verificationTokens().findOne({ token }));
}

export async function deleteVerificationToken(token: string): Promise<void> {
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
  return serialize(await passwordResetTokens().findOne({ token }));
}

export async function deletePasswordResetToken(token: string): Promise<void> {
  await passwordResetTokens().deleteOne({ token });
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
