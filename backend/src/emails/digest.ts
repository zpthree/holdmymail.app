import { appUrl, emailButton, emailLayout, escapeHtml } from "./layout";

type EmailDoc = {
  _id: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  date: string;
  senderId?: string;
};

export interface DigestEmail {
  _id: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  date: string;
  tags: string[];
}

export interface DigestLink {
  _id: string;
  url: string;
  title?: string;
  ogTitle?: string;
  ogImage?: string;
  ogSiteName?: string;
  sharedBy?: string;
  favicon?: string;
  createdAt: number;
}

function renderEmailRow(email: DigestEmail): string {
  const dateStr = formatEmailDate(email.date);
  return `
      <tr>
        <td style="padding: 0 0 24px 0;">
          <p class="label" style="margin: 0 0 2px 0; font-size: 13px; font-weight: 500; color: #525252;">
            ${escapeHtml(email.fromName || email.fromEmail)}
          </p>
          <a href="${escapeHtml(appUrl(`/inbox/${encodeURIComponent(email._id)}`))}" style="display: block; margin: 0 0 4px 0; font-size: 18px; font-weight: 600; color: #141414; line-height: 1.3; text-decoration: none;">
            ${escapeHtml(email.subject)}
          </a>
          ${dateStr ? `<p class="label" style="margin: 0; font-size: 12px; color: #737373;">${escapeHtml(dateStr)}</p>` : ""}
        </td>
      </tr>`;
}

function renderTagBadge(tag: string): string {
  return `
      <tr>
        <td style="padding: 0 0 16px 0;">
          <table cellpadding="0" cellspacing="0" role="presentation">
            <tr>
              <td class="tag" style="background-color:#f7f7f7;border:1px solid #e5e5e5;border-radius:6px;padding:3px 8px;text-align:center;">
                <span style="font-size: 10px; font-weight: 600; color: #525252; text-transform: uppercase; letter-spacing: 0.5px;">
                  ${escapeHtml(tag)}
                </span>
              </td>
            </tr>
          </table>
        </td>
      </tr>`;
}

function buildEmailRows(emails: DigestEmail[]): string {
  // Group by primary tag
  const tagged = new Map<string, DigestEmail[]>();
  const untagged: DigestEmail[] = [];

  for (const email of emails) {
    if (email.tags.length === 0) {
      untagged.push(email);
    } else {
      const primary = email.tags[0];
      if (!tagged.has(primary)) tagged.set(primary, []);
      tagged.get(primary)!.push(email);
    }
  }

  // If no tags at all, just list emails
  if (tagged.size === 0) {
    return emails.map((e) => renderEmailRow(e)).join("");
  }

  let rows = "";

  for (const [tag, tagEmails] of tagged) {
    rows += renderTagBadge(tag);
    rows += tagEmails.map((e) => renderEmailRow(e)).join("");
  }

  if (untagged.length > 0) {
    rows += renderTagBadge("Other");
    rows += untagged.map((e) => renderEmailRow(e)).join("");
  }

  return rows;
}

function renderLinkRow(link: DigestLink): string {
  const displayTitle = link.title || link.ogTitle || link.url;
  const source = link.sharedBy ? `Shared by ${link.sharedBy}` : link.ogSiteName || "";
  const dateStr = formatTimestamp(link.createdAt);
  return `
      <tr>
        <td style="padding: 0 0 20px 0;">
          <a href="${escapeHtml(link.url)}"${link.ogImage ? ` data-og-image="${escapeHtml(link.ogImage)}"` : ""} style="display: block; margin: 0 0 4px 0; font-size: 16px; font-weight: 600; color: #141414; line-height: 1.3; text-decoration: none;">
            ${link.favicon ? `<img src="${escapeHtml(link.favicon)}" width="16" height="16" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="vertical-align: middle; margin-right: 6px; border-radius: 2px;" alt="" />` : ""}${escapeHtml(displayTitle)}
          </a>
          ${source ? `<p class="label" style="margin: 0 0 2px 0; font-size: 12px; color: #525252;">${escapeHtml(source)}</p>` : ""}
          <p class="label" style="margin: 0; font-size: 12px; color: #737373; word-break: break-all;">
            ${escapeHtml(link.url.length > 60 ? link.url.slice(0, 60) + "…" : link.url)}
          </p>
          ${dateStr ? `<p class="label" style="margin: 2px 0 0; font-size: 12px; color: #737373;">${escapeHtml(dateStr)}</p>` : ""}
        </td>
      </tr>`;
}

function buildLinksSection(links: DigestLink[], followed = false): string {
  if (links.length === 0) return "";

  const linkRows = links.map((l) => renderLinkRow(l)).join("");

  return `
          <!-- Divider before links -->
          <tr>
            <td style="padding: 0 24px;">
              <div style="border-top: 1px solid #e5e5e5; margin-bottom: 18px;"></div>
            </td>
          </tr>

          <!-- Links header -->
          <tr>
            <td style="padding: 0 24px 8px;">
              <h2 style="margin: 0; font-size: 22px; font-weight: 700; color: #141414;">
                ${followed ? "From feeds you follow" : "Saved Links"}
              </h2>
            </td>
          </tr>

          <tr>
            <td style="padding: 0 24px 18px;">
              <p class="label" style="margin: 0; font-size: 14px; color: #737373;">
                ${links.length} link${links.length === 1 ? "" : "s"} since your last digest
              </p>
            </td>
          </tr>

          <!-- Link list -->
          <tr>
            <td style="padding: 0 24px;">
              <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                ${linkRows}
              </table>
            </td>
          </tr>
          ${followed ? "" : `<tr>
            <td style="padding:4px 24px 24px;">
              ${emailButton("View all links", appUrl("/links"))}
            </td>
          </tr>`}
  `;
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function digestHeading(date: Date, frequency?: string) {
  const formattedDate = date.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const freqLabel =
    frequency && frequency !== "none" ? `${capitalizeFirst(frequency)} ` : "";
  return { formattedDate, title: `Your ${freqLabel}Hold My Mail Digest` };
}

export function buildDigestSummaryHtml(options: {
  date: Date;
  frequency?: string;
  digestId: string;
  emails: { _id: string; subject: string; read?: boolean }[];
  savedLinkCount: number;
  followedLinkCount: number;
  username: string;
  linksPublic?: boolean;
}): string {
  const { date, frequency, digestId, emails, savedLinkCount, followedLinkCount, username, linksPublic } = options;
  const { formattedDate, title } = digestHeading(date, frequency);
  const emailCount = emails.length;
  const linkCount = savedLinkCount + followedLinkCount;
  const account = encodeURIComponent(username);
  const preferencesUrl = appUrl(`/user/${account}#mail-delivery`);
  const feedPath = linksPublic ? `/feed/${account}` : "/links";
  return emailLayout(title, `
    <tr><td style="padding:24px;color:#141414;">
      <p style="margin:0 0 12px;font-size:14px;color:#525252;">${escapeHtml(formattedDate)}</p>
      <h1 style="margin:0;font-size:28px;line-height:1.2;">${escapeHtml(title)}</h1>
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin:22px 0;background:#f7f7f7;border-radius:8px;">
        <tr>
          <td width="50%" style="padding:16px;border-right:1px solid #e5e5e5;">
            <strong style="font-size:32px;line-height:1.15;">${emailCount}</strong><br>
            <span style="font-size:14px;color:#525252;">Email${emailCount === 1 ? "" : "s"}</span>
          </td>
          <td width="50%" style="padding:16px;">
            <strong style="font-size:32px;line-height:1.15;">${linkCount}</strong><br>
            <span style="font-size:14px;color:#525252;">Link${linkCount === 1 ? "" : "s"}</span>
          </td>
        </tr>
      </table>
      ${followedLinkCount ? `<p style="margin:0 0 22px;font-size:14px;color:#525252;">${savedLinkCount} saved by you &middot; ${followedLinkCount} from feeds you follow</p>` : ""}
      <table cellpadding="0" cellspacing="0" role="presentation">
        <tr><td bgcolor="#141414" style="background-color:#141414;border-radius:6px;mso-padding-alt:11px 18px;">
          <a href="${escapeHtml(appUrl(`/digests/${encodeURIComponent(digestId)}`))}" style="display:block;padding:11px 18px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">
            <span style="color:#ffffff;">View digest</span>
          </a>
        </td></tr>
      </table>
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
        ${emails.map(email => {
          const action = email.read ? "Mark as unread" : "Mark as read";
          const subject = escapeHtml(email.subject || "(No subject)");
          const href = appUrl(`/digests/${encodeURIComponent(digestId)}#email-${encodeURIComponent(email._id)}`);
          return `<tr>
            <td style="padding:16px 12px 0 0;"><strong>${email.read ? `<s>${subject}</s>` : subject}</strong></td>
            <td width="22" align="right" style="padding-top:16px;">
              <a href="${escapeHtml(href)}" aria-label="${action}: ${subject}" title="${action}" style="display:inline-block;width:20px;line-height:20px;border:1px solid #dedede;border-radius:4px;text-align:center;text-decoration:none;color:#666;font-size:11px;">
                ${email.read ? "&#8630;" : "&#10003;"}
              </a>
            </td>
          </tr>`;
        }).join("")}
      </table>
      <p style="margin:16px 0 0;"><a style="color:#141414;" href="${escapeHtml(appUrl(feedPath))}">${linksPublic ? "View your link feed" : "View your saved links"}</a></p>
    </td></tr>
    <tr><td style="border-top:1px solid #e5e5e5;padding:16px 24px;">
      <a href="${escapeHtml(preferencesUrl)}" style="color:#525252;font-size:14px;text-decoration:underline;">Update email preferences</a>
    </td></tr>`, 480);
}

export function buildDigestHtml(
  emails: DigestEmail[],
  date: Date,
  digestId: string,
  frequency?: string,
  links?: DigestLink[],
  followedLinks: DigestLink[] = [],
): string {
  const { formattedDate, title } = digestHeading(date, frequency);
  const emailRows = buildEmailRows(emails);
  const linksSection = buildLinksSection(links ?? []);

  const linkCount = (links?.length ?? 0) + followedLinks.length;

  return emailLayout(title, `
    <tr><td style="padding:24px 24px 0;color:#141414;">
      <p style="margin:0 0 16px;font-size:14px;font-weight:600;">${escapeHtml(formattedDate)}</p>
      <h1 style="margin:0;font-size:28px;line-height:1.2;letter-spacing:-0.015em;">${escapeHtml(title)}</h1>
      <p style="margin:10px 0 0;font-size:14px;">${emails.length} email${emails.length === 1 ? "" : "s"}${linkCount ? ` &middot; ${linkCount} link${linkCount === 1 ? "" : "s"}` : ""}</p>
    </td></tr>
    <tr><td style="padding:24px 24px 0;">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation">${emailRows}</table>
    </td></tr>
    <tr><td style="padding:4px 24px 24px;">
      ${emailButton("Read digest", appUrl(`/digests/${encodeURIComponent(digestId)}`))}
    </td></tr>
    ${linksSection}
    ${buildLinksSection(followedLinks, true)}
    <tr><td style="border-top:1px solid #e5e5e5;padding:18px 24px;font-size:13px;line-height:1.5;color:#525252;">
      You’re receiving this email because you scheduled a Hold My Mail digest.
      <a href="${escapeHtml(appUrl("/sources"))}" style="color:#141414;">Manage sources</a>
    </td></tr>`, 600, false);
}

/**
 * Convert email docs to digest items.
 * @param senderTagMap - Map of senderId to tag name array
 */
export function emailsToDigestItems(
  emails: EmailDoc[],
  senderTagMap: Map<string, string[]> = new Map(),
): DigestEmail[] {
  return emails.map((e) => ({
    _id: e._id,
    subject: e.subject,
    fromName: e.fromName,
    fromEmail: e.fromEmail,
    date: e.date,
    tags: e.senderId ? (senderTagMap.get(e.senderId) ?? []) : [],
  }));
}

function formatEmailDate(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function formatTimestamp(ts: number): string {
  try {
    const date = new Date(ts);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}
