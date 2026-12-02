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

function safeHttpUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function renderLinkRow(link: DigestLink): string {
  const safeUrl = safeHttpUrl(link.url);
  if (!safeUrl) return "";
  const safeOgImage = safeHttpUrl(link.ogImage);
  const safeFavicon = safeHttpUrl(link.favicon);
  const displayTitle = link.title || link.ogTitle || safeUrl;
  const source = link.sharedBy ? `Shared by ${link.sharedBy}` : link.ogSiteName || "";
  const dateStr = formatTimestamp(link.createdAt);
  return `
      <tr>
        <td style="padding: 0 0 20px 0;">
          <a href="${escapeHtml(safeUrl)}"${safeOgImage ? ` data-og-image="${escapeHtml(safeOgImage)}"` : ""} style="display: block; margin: 0 0 4px 0; font-size: 16px; font-weight: 600; color: #141414; line-height: 1.3; text-decoration: none;">
            ${safeFavicon ? `<img src="${escapeHtml(safeFavicon)}" width="16" height="16" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="vertical-align: middle; margin-right: 6px; border-radius: 2px;" alt="" />` : ""}${escapeHtml(displayTitle)}
          </a>
          ${source ? `<p class="label" style="margin: 0 0 2px 0; font-size: 12px; color: #525252;">${escapeHtml(source)}</p>` : ""}
          <p class="label" style="margin: 0; font-size: 12px; color: #737373; word-break: break-all;">
            ${escapeHtml(safeUrl.length > 60 ? safeUrl.slice(0, 60) + "…" : safeUrl)}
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
  timeZone?: string;
  frequency?: string;
  digestId: string;
  emailCount: number;
  savedLinkCount: number;
  followedLinkCount: number;
  username: string;
}): string {
  const { date, frequency, digestId, emailCount, savedLinkCount, followedLinkCount, username } = options;
  const { title } = digestHeading(date, frequency);
  const month = date.toLocaleDateString("en-US", { month: "short", timeZone: options.timeZone });
  const day = date.toLocaleDateString("en-US", { day: "numeric", timeZone: options.timeZone });
  const linkCount = savedLinkCount + followedLinkCount;
  const account = encodeURIComponent(username);
  const preferencesUrl = appUrl(`/user/${account}#mail-delivery`);
  return emailLayout(title, `
    <tr><td bgcolor="#435a72" style="padding:4px;background-color:#435a72;background-image:repeating-linear-gradient(135deg,#a25048 0 9px,#f8f2e6 9px 18px,#435a72 18px 27px,#f8f2e6 27px 36px);">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="#fffcf3" style="width:100%;aspect-ratio:4/3;background-color:#fffcf3;color:#302c25;">
        <tr>
          <td valign="top" style="padding:22px 8px 0 22px;font:600 13px/1.5 'Courier New',monospace;text-transform:uppercase;">${emailCount} Email${emailCount === 1 ? "" : "s"}</td>
          <td align="right" valign="top" style="padding:22px 22px 0 0;">
            <table cellpadding="0" cellspacing="0" role="presentation"><tr>
              <td width="52" height="52" align="center" valign="middle" bgcolor="#12645d" style="width:52px;height:52px;border:2px dotted #fffcf3;background-color:#12645d;color:#fff;font:11px/1.2 'Courier New',monospace;">
                ${month}<br>
                <strong style="font-size:22px;">${day}</strong>
              </td>
            </tr></table>
          </td>
        </tr>
        <tr><td colspan="2" style="padding:24px 22px;">
          <h1 style="margin:0;font:600 32px/1.15 Georgia,serif;">${escapeHtml(title)}</h1>
        </td></tr>
        <tr><td colspan="2" valign="bottom" style="padding:0 22px 22px;">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border-top:1px solid #c8bfad;">
            <tr>
              <td style="padding-top:12px;font:13px/1.4 'Courier New',monospace;">${linkCount} Link${linkCount === 1 ? "" : "s"}</td>
              <td align="right" style="padding-top:12px;">
                <a href="${escapeHtml(appUrl(`/digests/${encodeURIComponent(digestId)}`))}" style="color:#302c25;font-size:15px;font-weight:600;">View digest &rarr;</a>
              </td>
            </tr>
          </table>
        </td></tr>
      </table>
    </td></tr>`, 480, true, `
    <p style="margin:16px 0 0;text-align:center;">
      <a href="${escapeHtml(preferencesUrl)}" style="color:#525252;font-size:14px;text-decoration:underline;">Update email preferences</a>
    </p>`);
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
