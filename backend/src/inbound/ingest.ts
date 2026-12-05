import { sanitizeTimeZone } from "../config";
import { isDuplicateKey } from "../db/mongo";
import { users, senders, emails, digests } from "../db";
import { sanitizeEmailHtml } from "../emails/sanitizeEmailHtml";
import { deliverDueEmails, withDigestLock } from "../jobs/deliverDueEmails";

export interface InboundPayload {
  From: string;
  FromName?: string;
  OriginalRecipient: string;
  Subject?: string;
  TextBody?: string;
  HtmlBody?: string;
  Date?: string;
  MessageID: string;
}

export type IngestResult =
  | { status: "stored"; emailId: string }
  | { status: "duplicate"; emailId: string }
  | { status: "unknown_recipient"; username: string }
  | { status: "invalid"; reason: string };

function localDateTimeToUtc(
  year: string | number,
  month: string | number,
  day: string | number,
  hours: number,
  minutes: number,
  tz: string,
): Date {
  const localStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00`;
  const utcGuess = new Date(localStr + "Z");
  const inTz = new Date(utcGuess.toLocaleString("en-US", { timeZone: tz }));
  const offsetMs = inTz.getTime() - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offsetMs);
}

/**
 * Compute the next scheduledFor timestamp based on digest preferences.
 * Returns undefined if frequency is "realtime" or not set.
 * All scheduling is done in the user's timezone so "09:00" means 9 AM local.
 */
export function computeScheduledFor(
  prefs: {
    digestFrequency?: string;
    digestDay?: string;
    digestTime?: string;
    timezone?: string;
  },
  options: { ifPast?: "next" | "now" } = {},
): number | undefined {
  const { digestFrequency, digestDay, digestTime, timezone } = prefs;
  const ifPast = options.ifPast ?? "next";

  if (
    !digestFrequency ||
    digestFrequency === "realtime" ||
    digestFrequency === "none"
  ) {
    return undefined;
  }

  const tz = sanitizeTimeZone(timezone, "UTC");
  const timeMatch = (digestTime || "09:00").match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  const hours = timeMatch ? Number(timeMatch[1]) : 9;
  const minutes = timeMatch ? Number(timeMatch[2]) : 0;

  const now = new Date();

  function todayAtTime(): Date {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")!.value;
    const m = parts.find((p) => p.type === "month")!.value;
    const d = parts.find((p) => p.type === "day")!.value;

    return localDateTimeToUtc(y, m, d, hours, minutes, tz);
  }

  function currentDow(): number {
    const dowStr = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
    }).format(now);
    const map: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return map[dowStr] ?? 0;
  }

  if (digestFrequency === "daily") {
    const target = todayAtTime();
    if (target.getTime() <= now.getTime()) {
      if (ifPast === "now") return Date.now();
      target.setDate(target.getDate() + 1);
    }
    return target.getTime();
  }

  if (digestFrequency === "weekly") {
    const dayMap: Record<string, number> = {
      sunday: 0,
      monday: 1,
      tuesday: 2,
      wednesday: 3,
      thursday: 4,
      friday: 5,
      saturday: 6,
    };
    const targetDow = dayMap[(digestDay || "monday").toLowerCase()] ?? 1;
    const target = todayAtTime();

    const nowDow = currentDow();
    let daysUntil = targetDow - nowDow;
    if (daysUntil < 0) daysUntil += 7;
    if (daysUntil === 0 && target.getTime() <= now.getTime()) {
      if (ifPast === "now") return Date.now();
      daysUntil = 7;
    }

    target.setDate(target.getDate() + daysUntil);
    return target.getTime();
  }

  if (digestFrequency === "monthly") {
    const tzMonth = Number(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        month: "2-digit",
      }).format(now),
    );
    const tzYear = Number(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
      }).format(now),
    );
    const nextMonth = tzMonth === 12 ? 1 : tzMonth + 1;
    const nextYear = tzMonth === 12 ? tzYear + 1 : tzYear;
    return localDateTimeToUtc(nextYear, nextMonth, 1, hours, minutes, tz).getTime();
  }

  return undefined;
}

type DigestPrefSource = {
  digestFrequency?: string;
  digestDay?: string;
  digestTime?: string;
  timezone?: string;
};

function prefsForEmail(
  user: DigestPrefSource,
  sender?: DigestPrefSource | null,
) {
  if (sender?.digestFrequency) {
    return {
      digestFrequency: sender.digestFrequency,
      digestDay: sender.digestDay,
      digestTime: sender.digestTime,
      timezone: user.timezone,
    };
  }
  return {
    digestFrequency: user.digestFrequency,
    digestDay: user.digestDay,
    digestTime: user.digestTime,
    timezone: user.timezone,
  };
}

export function rescheduleUndeliveredForUser(userId: string) {
  return withDigestLock(async () => {
    const user = await users.getById(userId);
    if (!user) return 0;

    const undelivered = await emails.listUndeliveredByUser(userId);
    if (undelivered.length === 0) return 0;

    const activeDigest = await digests.pendingByUser(userId);
    const inFlightEmailIds =
      activeDigest &&
      (activeDigest.deliveryState === "sending" ||
        activeDigest.deliveryState === "accepted")
        ? new Set(activeDigest.emailIds)
        : new Set<string>();

    const senderList = await senders.listByUser(userId);
    const senderMap = new Map(senderList.map((s) => [s._id, s]));

    const dueNow = Date.now();
    const groups = new Map<number | "unset", string[]>();
    for (const email of undelivered) {
      if (email.delivered || inFlightEmailIds.has(email._id)) continue;
      const sender = email.senderId ? senderMap.get(email.senderId) : undefined;
      let scheduledFor = computeScheduledFor(prefsForEmail(user, sender), {
        ifPast: "now",
      });
      if (scheduledFor !== undefined && scheduledFor <= dueNow) {
        scheduledFor = dueNow;
      }
      const key = scheduledFor === undefined ? "unset" : scheduledFor;
      const ids = groups.get(key) ?? [];
      ids.push(email._id);
      groups.set(key, ids);
    }

    for (const [key, ids] of groups) {
      await emails.setScheduledFor(ids, key === "unset" ? undefined : key);
    }

    const earliest = [...groups.keys()]
      .filter((key): key is number => key !== "unset")
      .sort((a, b) => a - b)[0];
    console.log(
      `[digest] rescheduled ${undelivered.length} undelivered email(s) for user ${userId}` +
        (earliest !== undefined
          ? `, earliest=${new Date(earliest).toISOString()}`
          : ", none scheduled"),
    );

    return undelivered.length;
  });
}

export async function rescheduleAndDeliverForUser(
  userId: string,
  contextLabel: string,
): Promise<void> {
  try {
    await rescheduleUndeliveredForUser(userId);
    void deliverDueEmails().catch((err) =>
      console.error(`[digest] deliver after ${contextLabel} failed:`, err),
    );
  } catch (err) {
    console.error(`[digest] reschedule after ${contextLabel} failed:`, err);
  }
}

export async function ingestInboundEmail(
  payload: InboundPayload,
): Promise<IngestResult> {
  if (
    !payload ||
    typeof payload.OriginalRecipient !== "string" ||
    !payload.OriginalRecipient ||
    typeof payload.MessageID !== "string" ||
    !payload.MessageID
  ) {
    return { status: "invalid", reason: "OriginalRecipient and MessageID required" };
  }

  const toMatch = payload.OriginalRecipient.match(/^([^@]+)@/);
  if (!toMatch) {
    return { status: "invalid", reason: "Invalid recipient address" };
  }

  const username = toMatch[1];
  const user = await users.getByUsername(username);
  if (!user) {
    return { status: "unknown_recipient", username };
  }

  const existing = await emails.getByMessageId(payload.MessageID, user._id);
  if (existing) {
    return { status: "duplicate", emailId: existing._id };
  }

  const fromEmail = typeof payload.From === "string" ? payload.From : "";
  const fromName = typeof payload.FromName === "string" ? payload.FromName : "";

  const sender = fromEmail
    ? await senders.getOrCreateInbound(user._id, fromEmail, fromName || fromEmail)
    : null;
  const senderId = sender?._id;

  const scheduledFor = computeScheduledFor(
    prefsForEmail(user, sender ?? undefined),
  );

  let sanitizedHtmlBody =
    typeof payload.HtmlBody === "string" ? payload.HtmlBody : "";
  if (sanitizedHtmlBody) {
    try {
      sanitizedHtmlBody = sanitizeEmailHtml(sanitizedHtmlBody);
    } catch (err) {
      console.error("[inbound] HTML sanitization failed, dropping HTML body:", err);
      sanitizedHtmlBody = "";
    }
  }

  try {
    const email = await emails.create({
      userId: user._id,
      senderId,
      fromEmail,
      fromName,
      to: payload.OriginalRecipient,
      subject: typeof payload.Subject === "string" ? payload.Subject : "",
      textBody: typeof payload.TextBody === "string" ? payload.TextBody : "",
      htmlBody: sanitizedHtmlBody,
      date:
        typeof payload.Date === "string" && payload.Date
          ? payload.Date
          : new Date().toISOString(),
      messageId: payload.MessageID,
      ...(scheduledFor !== undefined ? { scheduledFor } : {}),
    });

    return { status: "stored", emailId: email?._id || "" };
  } catch (err) {
    if (isDuplicateKey(err)) {
      const duplicate = await emails.getByMessageId(payload.MessageID, user._id);
      if (duplicate) return { status: "duplicate", emailId: duplicate._id };
    }
    throw err;
  }
}
