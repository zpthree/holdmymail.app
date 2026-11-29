import { parseHTML } from "linkedom";

// Archived digests store the subjects and saved links as they appeared at delivery.
export function readDigestItems(html: string) {
  const { document } = parseHTML(html);
  type EmailItem = { id: string; subject: string; sender: string; date: string };
  const emailGroups: { tag: string | null; emails: EmailItem[] }[] = [];
  let group: (typeof emailGroups)[number] | undefined;
  let tag: string | null = null;
  const links: { url: string; title: string; source: string; date: string; followed: boolean; ogImage?: string }[] = [];

  let followed = false;
  for (const anchor of document.querySelectorAll("td.tag, td > h2, td > a[href]")) {
    if (anchor.localName === "h2") {
      followed = anchor.textContent.trim() === "From feeds you follow";
      continue;
    }
    if (anchor.localName === "td") {
      tag = anchor.textContent.trim();
      group = undefined;
      continue;
    }
    const href = anchor.getAttribute("href")!;
    const title = anchor.textContent.trim();
    const previous = anchor.previousElementSibling;
    const next = anchor.nextElementSibling;
    const inboxPath = href.match(/\/inbox\/([\w-]+)$/);
    if (previous?.localName === "p" && inboxPath) {
      if (!group) {
        group = { tag, emails: [] };
        emailGroups.push(group);
      }
      group.emails.push({ id: inboxPath[1], subject: title, sender: previous.textContent.trim(), date: next?.textContent.trim() || "" });
    } else if (next?.matches("p.label") && /^https?:\/\//i.test(href)) {
      try {
        const url = new URL(href);
        const label = next.textContent.trim();
        const hasSource = !href.startsWith(label.replace(/…$/, ""));
        const source = hasSource ? label : url.hostname;
        const urlLabel = hasSource ? next.nextElementSibling : next;
        const date = urlLabel?.nextElementSibling?.textContent.trim() || "";
        const image = anchor.getAttribute("data-og-image");
        const ogImage = image && /^https?:\/\//i.test(image) ? image : undefined;
        links.push({ ogImage, url: url.href, title: title || href, source, date, followed });
      } catch {
        // Ignore malformed URLs in archived content.
      }
    }
  }
  return { emailGroups, links };
}
