import { parseHttpUrl } from "../fetchPublicUrl";
import { appUrl, emailButton, emailLayout, escapeHtml } from "./layout";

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
  const dateStr = formatDigestDateTime(email.date, email.date);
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
  return parseHttpUrl(raw)?.toString();
}

function renderLinkRow(link: DigestLink): string {
  const safeUrl = safeHttpUrl(link.url);
  if (!safeUrl) return "";
  const safeOgImage = safeHttpUrl(link.ogImage);
  const safeFavicon = safeHttpUrl(link.favicon);
  const displayTitle = link.title || link.ogTitle || safeUrl;
  const source = link.sharedBy ? `Shared by ${link.sharedBy}` : link.ogSiteName || "";
  const dateStr = formatDigestDateTime(link.createdAt);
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

export interface DigestDocument {
  _id: string;
  title: string;
  snippet: string;
  createdAt: number;
}

function renderDocumentRow(doc: DigestDocument): string {
  const docUrl = appUrl(`/documents/${encodeURIComponent(doc._id)}`);
  const dateStr = formatDigestDateTime(doc.createdAt);
  return `
          <tr>
            <td style="padding: 12px 0; border-bottom: 1px solid #f0f0f0;">
              <a href="${escapeHtml(docUrl)}" style="color: #141414; text-decoration: none; font-size: 16px; font-weight: 600; line-height: 1.35;">${escapeHtml(doc.title)}</a>
              ${doc.snippet ? `<p class="doc-snippet" style="margin: 6px 0 0; font-size: 14px; line-height: 1.45; color: #525252;">${escapeHtml(doc.snippet)}</p>` : ""}
              ${dateStr ? `<p class="doc-date" style="margin: 6px 0 0; font-size: 12px; color: #737373;">${escapeHtml(dateStr)}</p>` : ""}
            </td>
          </tr>
  `;
}

function buildDocumentsSection(docs: DigestDocument[]): string {
  if (docs.length === 0) return "";
  const docRows = docs.map((d) => renderDocumentRow(d)).join("");
  return `
          <!-- Divider before documents -->
          <tr>
            <td style="padding: 0 24px;">
              <div style="border-top: 1px solid #e5e5e5; margin-bottom: 18px;"></div>
            </td>
          </tr>

          <!-- Documents header -->
          <tr>
            <td style="padding: 0 24px 8px;">
              <h2 style="margin: 0; font-size: 22px; font-weight: 700; color: #141414;">
                Saved Notes
              </h2>
            </td>
          </tr>

          <tr>
            <td style="padding: 0 24px 18px;">
              <p class="label" style="margin: 0; font-size: 14px; color: #737373;">
                ${docs.length} note${docs.length === 1 ? "" : "s"} since your last digest
              </p>
            </td>
          </tr>

          <!-- Document list -->
          <tr>
            <td style="padding: 0 24px;">
              <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                ${docRows}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:4px 24px 24px;">
              ${emailButton("View all notes", appUrl("/documents"))}
            </td>
          </tr>
  `;
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatDigestTitle(frequency?: string): string {
  const freqLabel =
    frequency && frequency !== "none" ? `${capitalizeFirst(frequency)} ` : "";
  return `Your ${freqLabel}Hold My Mail Digest`;
}

export function formatDigestSubject(
  emailCount: number,
  frequency?: string,
  noteCount = 0,
): string {
  if (emailCount === 0 && noteCount > 0) {
    return `${formatDigestTitle(frequency)} – ${noteCount} note${noteCount === 1 ? "" : "s"} waiting`;
  }
  return `${formatDigestTitle(frequency)} – ${emailCount} email${emailCount === 1 ? "" : "s"} waiting`;
}

function digestHeading(date: Date, frequency?: string) {
  const formattedDate = date.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return { formattedDate, title: formatDigestTitle(frequency) };
}

export function buildDigestSummaryHtml(options: {
  date: Date;
  timeZone?: string;
  frequency?: string;
  digestId: string;
  emailCount: number;
  savedLinkCount: number;
  followedLinkCount: number;
  savedDocumentCount?: number;
  username: string;
}): string {
  const { date, frequency, digestId, emailCount, savedLinkCount, followedLinkCount, savedDocumentCount = 0, username } = options;
  const title = "Hold My Mail Digest";
  const editionLabel =
    frequency && frequency !== "none"
      ? `${capitalizeFirst(frequency)} Edition`
      : "Special Edition";
  const dateline = date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: options.timeZone,
  });
  const linkCount = savedLinkCount + followedLinkCount;
  const digestUrl = appUrl(`/digests/${encodeURIComponent(digestId)}`);
  const account = encodeURIComponent(username);
  const preferencesUrl = appUrl(`/user/${account}#mail-delivery`);
  return emailLayout(title, `
    <tr><td bgcolor="#fbfaf6" style="padding:24px;background-color:#fbfaf6;border:1px solid #2b2b2b;box-shadow:5px 5px 0 -1px #ffffff,5px 5px 0 0 #b0ada4;color:#141414;">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="width:100%;">
        <tr>
          <td style="border-top:3px solid #141414;border-bottom:1px solid #2b2b2b;padding:8px 0;">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="width:100%;">
              <tr>
                <td style="font:700 11px/1.3 'Courier New',Courier,monospace;letter-spacing:1px;text-transform:uppercase;color:#525252;">${escapeHtml(editionLabel)}</td>
                <td align="right" style="font:700 11px/1.3 'Courier New',Courier,monospace;letter-spacing:1px;text-transform:uppercase;color:#525252;white-space:nowrap;">${emailCount} ${emailCount === 1 ? "Story" : "Stories"}</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="border-bottom:4px double #141414;padding:8px 0;font:600 11px/1.3 'Courier New',Courier,monospace;letter-spacing:1px;text-transform:uppercase;color:#141414;">
            ${escapeHtml(dateline)}
          </td>
        </tr>
        <tr>
          <td style="padding:24px 0 22px;">
            <a href="${escapeHtml(digestUrl)}" style="color:#141414;text-decoration:none;">
              <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;line-height:1.22;letter-spacing:-0.02em;color:#141414;">${escapeHtml(title)}</h1>
            </a>
          </td>
        </tr>
        <tr>
          <td style="border-top:1px solid #b0ada4;padding:12px 0 20px;">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation" aria-hidden="true" style="width:100%;">
              <tr>
                <td width="58%" valign="top" style="padding-right:12px;">
                  <div style="height:2px;width:92%;background-color:#d4d0c7;margin-bottom:6px;font-size:0;line-height:0;">&nbsp;</div>
                  <div style="height:2px;width:100%;background-color:#d4d0c7;margin-bottom:6px;font-size:0;line-height:0;">&nbsp;</div>
                  <div style="height:2px;width:76%;background-color:#d4d0c7;font-size:0;line-height:0;">&nbsp;</div>
                </td>
                <td width="42%" valign="top" style="border-left:1px solid #b0ada4;padding-left:12px;">
                  <div style="height:2px;width:85%;background-color:#d4d0c7;margin-bottom:6px;font-size:0;line-height:0;">&nbsp;</div>
                  <div style="height:2px;width:100%;background-color:#d4d0c7;margin-bottom:6px;font-size:0;line-height:0;">&nbsp;</div>
                  <div style="height:2px;width:60%;background-color:#d4d0c7;font-size:0;line-height:0;">&nbsp;</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="border-top:1px solid #2b2b2b;padding-top:14px;">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="width:100%;">
              <tr>
                <td style="font:600 12px/1.4 'Courier New',Courier,monospace;letter-spacing:0.6px;text-transform:uppercase;color:#525252;">${linkCount} ${linkCount === 1 ? "Link" : "Links"}${savedDocumentCount ? ` &middot; ${savedDocumentCount} ${savedDocumentCount === 1 ? "Note" : "Notes"}` : ""}</td>
                <td align="right">
                  <a href="${escapeHtml(digestUrl)}" style="color:#141414;font:700 12px/1.4 'Courier New',Courier,monospace;letter-spacing:0.8px;text-transform:uppercase;text-decoration:underline;">Read edition &rarr;</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td></tr>`, 480, false, `
    <p style="margin:20px 0 0;text-align:center;">
      <a href="${escapeHtml(preferencesUrl)}" style="color:#525252;font-size:13px;text-decoration:underline;">Update email preferences</a>
    </p>`);
}

export function buildDigestHtml(
  emails: DigestEmail[],
  date: Date,
  digestId: string,
  frequency?: string,
  links?: DigestLink[],
  followedLinks: DigestLink[] = [],
  documents: DigestDocument[] = [],
): string {
  const { formattedDate, title } = digestHeading(date, frequency);
  const emailRows = buildEmailRows(emails);
  const linksSection = buildLinksSection(links ?? []);
  const documentsSection = buildDocumentsSection(documents);

  const linkCount = (links?.length ?? 0) + followedLinks.length;
  const docCount = documents.length;

  return emailLayout(title, `
    <tr><td style="padding:24px 24px 0;color:#141414;">
      <p style="margin:0 0 16px;font-size:14px;font-weight:600;">${escapeHtml(formattedDate)}</p>
      <h1 style="margin:0;font-size:28px;line-height:1.2;letter-spacing:-0.015em;">${escapeHtml(title)}</h1>
      <p style="margin:10px 0 0;font-size:14px;">${emails.length} email${emails.length === 1 ? "" : "s"}${linkCount ? ` &middot; ${linkCount} link${linkCount === 1 ? "" : "s"}` : ""}${docCount ? ` &middot; ${docCount} note${docCount === 1 ? "" : "s"}` : ""}</p>
    </td></tr>
    <tr><td style="padding:24px 24px 0;">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation">${emailRows}</table>
    </td></tr>
    <tr><td style="padding:4px 24px 24px;">
      ${emailButton("Read digest", appUrl(`/digests/${encodeURIComponent(digestId)}`))}
    </td></tr>
    ${documentsSection}
    ${linksSection}
    ${buildLinksSection(followedLinks, true)}
    <tr><td style="border-top:1px solid #e5e5e5;padding:18px 24px;font-size:13px;line-height:1.5;color:#525252;">
      You’re receiving this email because you scheduled a Hold My Mail digest.
      <a href="${escapeHtml(appUrl("/sources"))}" style="color:#141414;">Manage sources</a>
    </td></tr>`, 600, false);
}

function formatDigestDateTime(input: string | number, fallback = ""): string {
  try {
    const date = new Date(input);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return fallback;
  }
}
