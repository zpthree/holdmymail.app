export type SubscriptionStatus =
  | "none"
  | "trialing"
  | "active"
  | "past_due"
  | "canceled"
  | "unpaid"
  | "incomplete"
  | "incomplete_expired"
  | "paused";

export type BillingInterval = "month" | "year";

export interface FollowedFeed {
  userId: string;
  tags?: string[];
  followedAt: number;
}

export interface UserDoc {
  email: string;
  passwordHash: string;
  username: string;
  name?: string;
  emailVerified?: boolean;
  pendingEmailToken?: string;
  credentialVersion?: number;
  theme?: "system" | "light" | "dark";
  deliveryEmail?: string;
  digestFrequency?: string;
  digestDay?: string;
  digestTime?: string;
  timezone?: string;
  linksPublic?: boolean;
  newLinksPublic?: boolean;
  followedFeeds?: FollowedFeed[];
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  subscriptionRevision?: number;
  stripePriceId?: string;
  subscriptionStatus?: SubscriptionStatus;
  subscriptionInterval?: BillingInterval;
  subscriptionCurrentPeriodEnd?: number;
  subscriptionTrialEnd?: number;
  subscriptionCancelAtPeriodEnd?: boolean;
  hasHadTrial?: boolean;
  _creationTime: number;
}

export interface StripeWebhookEventDoc {
  eventId: string;
  type: string;
  processedAt?: number;
  leaseId?: string;
  leaseUntil?: number;
}

export interface TokenDoc {
  token: string;
  userId: string;
  expiresAt: number;
  expireDate?: Date;
  newEmail?: string;
  credentialVersion?: number;
  _creationTime: number;
}

export interface TagDoc {
  userId: string;
  name: string;
  color?: string;
  _creationTime: number;
}

export interface SenderDoc {
  faviconCache?: { url: string; image: string | null; timestamp: number };
  faviconUrl?: string;
  inboundManaged?: boolean;
  userId: string;
  email: string;
  name: string;
  color?: string;
  tagIds?: string[];
  digestFrequency?: string;
  digestDay?: string;
  digestTime?: string;
  _creationTime: number;
}

export interface EmailDoc {
  userId: string;
  senderId?: string;
  fromEmail: string;
  fromName: string;
  to: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  date: string;
  messageId: string;
  read?: boolean;
  scheduledFor?: number;
  delivered: boolean;
  _creationTime: number;
}

export interface DigestDoc {
  // Legacy completed digests have neither field.
  deliveryState?: "pending" | "sending" | "accepted" | "superseded";
  activeDelivery?: true;
  sendAttemptedAt?: number;
  summaryHtml?: string;
  userId: string;
  emailIds: string[];
  scheduledDocumentIds?: string[];
  subject: string;
  htmlBody: string;
  sentAt: number;
  emailCount: number;
  _creationTime: number;
}

export interface LinkDoc {
  privateShareKey?: string;
  screenshot?: string;
  userId: string;
  url: string;
  title?: string;
  description?: string;
  tagIds?: string[];
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogSiteName?: string;
  favicon?: string;
  hidden?: boolean;
  favorite?: boolean;
  affiliate?: boolean;
  publishedAt?: number;
  _creationTime: number;
}

export interface LinkCommentDoc {
  linkId: string;
  userId: string;
  username: string;
  parentId?: string;
  body: string;
  _creationTime: number;
}

export type ApiKeyScope = "mcp:write";

export interface ApiKeyDoc {
  userId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: ApiKeyScope[];
  lastUsedAt?: number;
  revokedAt?: number;
  _creationTime: number;
}

export interface DocumentDoc {
  privateShareKey?: string;
  userId: string;
  title: string;
  body: string;
  tagIds?: string[];
  favorite?: boolean;
  scheduledFor?: number;
  deliveredInDigestAt?: number;
  source: "mcp" | "web";
  updatedAt: number;
  _creationTime: number;
}
