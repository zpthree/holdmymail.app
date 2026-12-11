import { chromium } from "/home/zach/code/promo-video/node_modules/playwright-core/index.mjs";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const outDir = path.join(here, "posts");
mkdirSync(outDir, { recursive: true });

const shellDir = path.join(repoRoot, "promo-video/node_modules/.remotion/chrome-headless-shell");
const ver = readdirSync(shellDir)[0];
const sub = readdirSync(path.join(shellDir, ver, "linux64"))[0];
const executablePath = path.join(shellDir, ver, "linux64", sub, "chrome-headless-shell");
const libDir = path.join(repoRoot, "promo-video/capture/.chrome-libs");

const STAMP_SVG = (size = 46) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-3 -3 52 52" aria-hidden="true" style="display:block;flex-shrink:0;">
  <defs>
    <filter id="st-sh" x="-20%" y="-20%" width="140%" height="145%">
      <feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#232326" flood-opacity=".15" />
    </filter>
  </defs>
  <path fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="miter" filter="url(#st-sh)"
    d="M2 2 h5 l3 3 3 -3 h3 l3 3 3 -3 h2 l3 3 3 -3 h3 l3 3 3 -3 h5
       v5 l-3 3 3 3 v3 l-3 3 3 3 v2 l-3 3 3 3 v3 l-3 3 3 3 v5
       h-5 l-3 -3 -3 3 h-3 l-3 -3 -3 3 h-2 l-3 -3 -3 3 h-3 l-3 -3 -3 3 H2
       v-5 l3 -3 -3 -3 v-3 l3 -3 -3 -3 v-2 l3 -3 -3 -3 v-3 l3 -3 -3 -3 Z" />
  <rect x="6" y="6" width="34" height="34" fill="#ffdf00" />
  <g fill="#141414">
    <rect x="16" y="15" width="5" height="16" rx="1.25" />
    <rect x="25" y="15" width="5" height="16" rx="1.25" />
  </g>
</svg>`;

// Cache loaded screenshots as data URIs
const imgCache = new Map();
function imgData(relPath) {
  if (!imgCache.has(relPath)) {
    const abs = path.join(repoRoot, relPath);
    const ext = path.extname(abs).slice(1).toLowerCase();
    const mime = ext === "webp" ? "image/webp" : "image/png";
    imgCache.set(relPath, `data:${mime};base64,${readFileSync(abs).toString("base64")}`);
  }
  return imgCache.get(relPath);
}

/**
 * Renders a real app screenshot cleanly cropped to a specific region.
 * crop = { x, y, w, h } in fractions (0..1) of the source image,
 * cardW / cardH in CSS px on the right side of the 1280x800 canvas.
 */
function realShot(relPath, { x = 0, y = 0, w = 1, h = 1, cardW = 600, cardH = 560, bg = "#ffffff", pad = 0 } = {}) {
  const src = imgData(relPath);
  const innerW = cardW - pad * 2;
  const innerH = cardH - pad * 2;
  // Scale image so that the cropped region (w * imgW, h * imgH) fits innerW x innerH
  const imgWidthPct = (1 / w) * 100;
  const leftPct = -(x / w) * 100;
  const topPct = -(y / h) * 100;
  return `
    <div class="shot-card" style="width:${cardW}px;height:${cardH}px;background:${bg};padding:${pad}px;">
      <div class="shot-viewport" style="width:${innerW}px;height:${innerH}px;">
        <img src="${src}" style="position:absolute;width:${imgWidthPct}%;height:auto;left:${leftPct}%;top:${topPct}%;max-width:none;display:block;" />
      </div>
    </div>
  `;
}

// Same as realShot but positioned by top offset in % of image height (super predictable for tall full-page screenshots like settings.png / source-edit.png / link-0.png)
function tallCrop(relPath, { xPct = 0, wPct = 100, topPx = 0, cardW = 560, cardH = 620, bg = "#ffffff", pad = 16 } = {}) {
  const src = imgData(relPath);
  const innerW = cardW - pad * 2;
  const innerH = cardH - pad * 2;
  const scaleWidth = innerW / (wPct / 100);
  const leftPx = -(xPct / 100) * scaleWidth;
  return `
    <div class="shot-card" style="width:${cardW}px;height:${cardH}px;background:${bg};padding:${pad}px;">
      <div class="shot-viewport" style="width:${innerW}px;height:${innerH}px;">
        <img src="${src}" style="position:absolute;width:${scaleWidth}px;height:auto;left:${leftPx}px;top:${-topPx}px;max-width:none;display:block;" />
      </div>
    </div>
  `;
}

function fitShot(relPath, { cardW = 590, bg = "#ffffff", pad = 0, maxH = 660 } = {}) {
  const src = imgData(relPath);
  return `
    <div class="shot-card" style="width:${cardW}px;max-height:${maxH}px;background:${bg};padding:${pad}px;">
      <img src="${src}" style="width:100%;height:auto;display:block;" />
    </div>
  `;
}

const BASE_CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  width: 1280px;
  height: 800px;
  overflow: hidden;
  background: #ffdf00;
  color: #141414;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.canvas {
  width: 1280px;
  height: 800px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 56px 68px;
  gap: 48px;
  background: #ffdf00;
}
.left {
  width: 476px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  height: 100%;
  position: relative;
}
.brand {
  position: absolute;
  top: 24px;
  left: 0;
  display: flex;
  align-items: center;
  gap: 14px;
}
.brand-name {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #141414;
}
.headline {
  font-size: 82px;
  font-weight: 900;
  line-height: 0.96;
  letter-spacing: -0.04em;
  color: #141414;
  margin-top: 32px;
  margin-bottom: 26px;
}
.headline.md {
  font-size: 72px;
  line-height: 0.98;
}
.subtitle {
  font-size: 24px;
  line-height: 1.42;
  font-weight: 450;
  color: #1b1b1b;
  max-width: 455px;
}
.right {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}
.shot-card {
  border-radius: 14px;
  box-shadow: 0 24px 60px rgba(20, 20, 20, 0.18), 0 4px 14px rgba(20, 20, 20, 0.09);
  overflow: hidden;
  border: 1px solid rgba(20, 20, 20, 0.08);
  position: relative;
}
.shot-viewport {
  position: relative;
  overflow: hidden;
  border-radius: 8px;
}
`;

// 24 posts across 8 weeks (2 months), Tue / Thu / Sat, Dec 12 2026 -> Feb 4 2027
const posts = [
  // ================= CHAPTER 1: THE CORE IDEA (Weeks 1–2) =================
  {
    num: 1,
    date: "Sat Dec 12",
    chapter: "Chapter 1: Reclaim Your Inbox",
    topic: "Why Hold My Mail exists",
    file: "01-dec-12-why-hold-my-mail.png",
    copy: "I built Hold My Mail because I love newsletters, but I hate having them pile up in my regular inbox all week. It holds them for you and delivers everything in one digest on your schedule. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Newsletters,<br>out of your<br>inbox.",
    headlineClass: "",
    subtitle: "Hold My Mail collects your newsletters all week and delivers them when you're ready to read.",
    visual: () => tallCrop("promo-video/public/app/home-0.png", { xPct: 10, wPct: 78, topPx: 0, cardW: 610, cardH: 460, pad: 0 }),
  },

  {
    num: 2,
    date: "Tue Dec 15",
    chapter: "Chapter 1: Reclaim Your Inbox",
    topic: "Your own @inbox.holdmymail.app address",
    file: "02-dec-15-your-own-address.png",
    copy: "When you sign up, you get your own address: you@inbox.holdmymail.app. Use it for newsletters, promotions, and any other mail you don't need interrupting your day. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Your own<br>inbox<br>address.",
    headlineClass: "",
    subtitle: "Use you@inbox.holdmymail.app for newsletters, promos, and mail that can wait.",
    visual: () => tallCrop("promo-video/public/app/home-4.png", { xPct: 48, wPct: 40, topPx: 335, cardW: 600, cardH: 250, pad: 12 }),
  },

  {
    num: 3,
    date: "Thu Dec 17",
    chapter: "Chapter 1: Reclaim Your Inbox",
    topic: "Pick your digest schedule",
    file: "03-dec-17-digest-schedule.png",
    copy: "You choose when your held mail shows up: daily, weekly, monthly, or in real time, based on your timezone. Want one digest every Saturday morning at 8? Set it once and forget about it. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Read on<br>your<br>schedule.",
    headlineClass: "",
    subtitle: "Daily, weekly, monthly, or real time — matched to your timezone.",
    visual: () => tallCrop("promo-video/public/app/settings.png", { xPct: 41, wPct: 41, topPx: 815, cardW: 520, cardH: 635, pad: 18 }),
  },

  {
    num: 4,
    date: "Sat Dec 19",
    chapter: "Chapter 1: Reclaim Your Inbox",
    topic: "The morning newspaper digest",
    file: "04-dec-19-newspaper-digest.png",
    copy: "I wanted each digest to feel like a morning newspaper, not just a list of emails. Every issue opens with a date stamp, columns, and your newsletters and saved links together in one place. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Reads like<br>a morning<br>paper.",
    headlineClass: "",
    subtitle: "Date stamp and all, with your newsletters and saved links together in one issue.",
    visual: () => tallCrop("frontend/static/screenshots/digest-reader.webp", { xPct: 3, wPct: 94, topPx: 54, cardW: 610, cardH: 520, bg: "#fcfbf8", pad: 0 }),
  },

  {
    num: 5,
    date: "Tue Dec 22",
    chapter: "Chapter 1: Reclaim Your Inbox",
    topic: "Confirmation emails & held inbox",
    file: "05-dec-22-confirmation-emails.png",
    copy: "Signing up for a new newsletter with your Hold My Mail address? Confirmation emails surface right away in your inbox view, and you can peek at any held mail before your digest arrives. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Confirm<br>signups<br>right away.",
    headlineClass: "",
    subtitle: "Verification emails surface in your inbox without waiting for your next digest.",
    visual: () => tallCrop("social-assets/raw-captures/inbox-all.png", { xPct: 16, wPct: 68, topPx: 88, cardW: 600, cardH: 575, pad: 14 }),
  },

  {
    num: 6,
    date: "Thu Dec 24",
    chapter: "Chapter 1: Reclaim Your Inbox",
    topic: "Clean, isolated email rendering",
    file: "06-dec-24-clean-rendering.png",
    copy: "Newsletters all show up with their own wild CSS. Hold My Mail sanitizes the incoming HTML and renders each email inside an isolated iframe, so it looks right without breaking the rest of the page. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Clean<br>rendering,<br>every email.",
    headlineClass: "md",
    subtitle: "Incoming HTML is sanitized and rendered in an iframe so styles never clash.",
    visual: () => tallCrop("promo-video/public/app/email-panel.png", { xPct: 0, wPct: 100, topPx: 0, cardW: 510, cardH: 660, bg: "#fcfbf8", pad: 0 }),
  },

  // ================= CHAPTER 2: SOURCES, ARCHIVE & TOOLS (Weeks 3–4) =================
  {
    num: 7,
    date: "Sat Dec 26",
    chapter: "Chapter 2: Taming Your Sources & Archive",
    topic: "Your digest archive",
    file: "07-dec-26-digest-archive.png",
    copy: "Past digests don't get buried in an endless inbox. They live in a grid of folded newspapers grouped by month, so you can always go back and open an older edition. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Past issues,<br>neatly<br>folded.",
    headlineClass: "",
    subtitle: "Browse past digests in a grid of folded newspapers grouped by month.",
    visual: () => tallCrop("promo-video/public/app/digests.png", { xPct: 12, wPct: 76, topPx: 92, cardW: 610, cardH: 540, pad: 10 }),
  },

  {
    num: 8,
    date: "Tue Dec 29",
    chapter: "Chapter 2: Taming Your Sources & Archive",
    topic: "Per-sender delivery schedules",
    file: "08-dec-29-per-sender-schedules.png",
    copy: "Not every newsletter belongs on the same schedule. You can override your default for any individual sender — keep the news daily, the essays weekly, and the deals once a month. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Different<br>schedules<br>per sender.",
    headlineClass: "md",
    subtitle: "Keep one newsletter daily, the rest weekly, and the deals once a month.",
    visual: () => tallCrop("promo-video/public/app/source-edit.png", { xPct: 28, wPct: 44, topPx: 715, cardW: 540, cardH: 485, pad: 16 }),
  },

  {
    num: 9,
    date: "Thu Dec 31",
    chapter: "Chapter 2: Taming Your Sources & Archive",
    topic: "Organizing sources with tags and colors",
    file: "09-dec-31-tags-and-colors.png",
    copy: "You can tag your sources by topic and pick a color for each one. Then filter your inbox by tag whenever you only feel like reading one subject. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Tags and<br>colors for<br>every source.",
    headlineClass: "md",
    subtitle: "Group your subscriptions and filter your inbox when you only want one topic.",
    visual: () => tallCrop("promo-video/public/app/sources.png", { xPct: 21, wPct: 58, topPx: 112, cardW: 600, cardH: 575, pad: 14 }),
  },

  {
    num: 10,
    date: "Sat Jan 2",
    chapter: "Chapter 2: Taming Your Sources & Archive",
    topic: "Automatic source favicons",
    file: "10-jan-02-source-favicons.png",
    copy: "Small detail I really like: Hold My Mail pulls in the favicon for each newsletter automatically, and you can refresh or set a custom URL anytime. Makes scanning your sources way faster. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Favicons,<br>pulled in<br>for you.",
    headlineClass: "",
    subtitle: "Every source gets its site icon automatically across your digests and source list.",
    visual: () => tallCrop("promo-video/public/app/source-edit.png", { xPct: 28, wPct: 44, topPx: 120, cardW: 540, cardH: 540, pad: 16 }),
  },

  {
    num: 11,
    date: "Tue Jan 5",
    chapter: "Chapter 2: Taming Your Sources & Archive",
    topic: "Full-app search (⌘K)",
    file: "11-jan-05-search.png",
    copy: "Hit Cmd+K anywhere in the app to search across your saved links, held emails, and sources at once. No more digging through three weeks of digests to find one recipe or link. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Search<br>everything<br>in one bar.",
    headlineClass: "md",
    subtitle: "Search across your saved links, emails, and sources right from the nav bar.",
    visual: () => tallCrop("promo-video/public/app/search-q4.png", { xPct: 28.8, wPct: 42.4, topPx: 58, cardW: 580, cardH: 575, pad: 0 }),
  },

  {
    num: 12,
    date: "Thu Jan 7",
    chapter: "Chapter 2: Taming Your Sources & Archive",
    topic: "Light, dark, and auto appearance",
    file: "12-jan-07-themes.png",
    copy: "Whether you read your digest with morning coffee or late at night, Hold My Mail supports light mode, dark mode, or matching your system theme automatically. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Light, dark,<br>or match<br>your OS.",
    headlineClass: "",
    subtitle: "Pick the newsprint light theme, dark mode for night reading, or automatic.",
    visual: () => tallCrop("frontend/static/screenshots/digest-reader-dark.webp", { xPct: 3, wPct: 94, topPx: 54, cardW: 610, cardH: 520, bg: "#191919", pad: 0 }),
  },

  // ================= CHAPTER 3: SAVING LINKS WITH HOLD MY LINK (Weeks 5–6) =================
  {
    num: 13,
    date: "Sat Jan 9",
    chapter: "Chapter 3: Saving Links with Hold My Link",
    topic: "Meet Hold My Link (Chrome extension)",
    file: "13-jan-09-hold-my-link.png",
    copy: "Hold My Mail isn't just for newsletters. There's a Chrome extension called Hold My Link — click it on any article you want to read later and it shows up right in your next digest. holdmymail.app",
    brand: "Hold My Link",
    headline: "Save it for<br>your next<br>digest.",
    headlineClass: "",
    subtitle: "One click in Chrome saves any article straight into your Hold My Mail account.",
    visual: () => fitShot("promo-video/public/app/popup-1.png", { cardW: 420, maxH: 685 }),
  },

  {
    num: 14,
    date: "Tue Jan 12",
    chapter: "Chapter 3: Saving Links with Hold My Link",
    topic: "Notes & tags while the page is open",
    file: "14-jan-12-save-notes-and-tags.png",
    copy: "Bookmarks are where links go to die because you forget why you saved them. Hold My Link lets you jot a quick note and tap your recent tags while the page is still in front of you. holdmymail.app",
    brand: "Hold My Link",
    headline: "Save the<br>link. Keep<br>the note.",
    headlineClass: "",
    subtitle: "Add a description and tags while the page is still in front of you.",
    visual: () => tallCrop("chrome-extension/store/screenshots/01-save-with-notes.png", { xPct: 56.2, wPct: 34.6, topPx: 66, cardW: 430, cardH: 655, pad: 0 }),
  },

  {
    num: 15,
    date: "Thu Jan 14",
    chapter: "Chapter 3: Saving Links with Hold My Link",
    topic: "Page markings & screenshots",
    file: "15-jan-14-page-markings.png",
    copy: "With Hold My Link, you can mark up a page before you save it. Click to pin a spot or drag to highlight a section — it captures a screenshot and restores your marking when you go back. holdmymail.app",
    brand: "Hold My Link",
    headline: "Mark up<br>the page<br>first.",
    headlineClass: "",
    subtitle: "Pin a specific spot or highlight a section before saving — screenshot included.",
    visual: () => fitShot("chrome-extension/store/screenshots/02-mark-a-passage.png", { cardW: 615, bg: "#f6f5ee" }),
  },

  {
    num: 16,
    date: "Sat Jan 16",
    chapter: "Chapter 3: Saving Links with Hold My Link",
    topic: "Share pages for every saved link",
    file: "16-jan-16-share-pages.png",
    copy: "Every link you save can get its own share page with your note, an Open Graph social preview, and the screenshot you captured. Handier than dropping a bare URL in a group chat. holdmymail.app",
    brand: "Hold My Mail",
    headline: "A share<br>page for<br>every link.",
    headlineClass: "md",
    subtitle: "Every saved link gets its own page, social preview, and the screenshot you saved.",
    visual: () => tallCrop("chrome-extension/store/screenshots/04-single-link.png", { xPct: 16, wPct: 68, topPx: 88, cardW: 605, cardH: 575, pad: 10 }),
  },

  {
    num: 17,
    date: "Tue Jan 19",
    chapter: "Chapter 3: Saving Links with Hold My Link",
    topic: "Favorites & private sharing",
    file: "17-jan-19-favorites-and-private-sharing.png",
    copy: "You can heart your favorite saves to keep the best stuff close. And if a link isn't meant for your public feed, keep it hidden and share a private link instead. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Save favorites.<br>Share<br>privately.",
    headlineClass: "md",
    subtitle: "Heart your best saves to keep them handy, and share links privately when they aren't for everyone.",
    visual: () => tallCrop("social-assets/raw-captures/links-tags-open.png", { xPct: 5, wPct: 90, topPx: 82, cardW: 615, cardH: 530, pad: 10 }),
  },

  {
    num: 18,
    date: "Thu Jan 21",
    chapter: "Chapter 3: Saving Links with Hold My Link",
    topic: "Link detail view & YouTube embeds",
    file: "18-jan-21-youtube-embeds.png",
    copy: "Open any saved link for a distraction-free detail page — and if it's a YouTube video, it embeds and plays right on the page without pulling you into the sidebar rabbit hole. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Watch and<br>read right<br>on the page.",
    headlineClass: "md",
    subtitle: "Saved links open in a clean detail view — with YouTube videos playable right inline.",
    visual: () => tallCrop("social-assets/raw-captures/link-youtube.png", { xPct: 16, wPct: 75, topPx: 86, cardW: 605, cardH: 575, pad: 10 }),
  },

  // ================= CHAPTER 4: FEEDS & COMMUNITY (Weeks 7–8) =================
  {
    num: 19,
    date: "Sat Jan 23",
    chapter: "Chapter 4: Feeds & Community",
    topic: "Public link feeds",
    file: "19-jan-23-public-feeds.png",
    copy: "Turn on your public feed and your saved links become a clean reading page at holdmymail.app/feed/yourname. Easy way to share what you've been reading lately. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Your links,<br>as a public<br>feed.",
    headlineClass: "md",
    subtitle: "Share what you've been reading at holdmymail.app/feed/yourname.",
    visual: () => tallCrop("promo-video/public/app/feed.png", { xPct: 11, wPct: 78, topPx: 80, cardW: 615, cardH: 535, pad: 10 }),
  },

  {
    num: 20,
    date: "Tue Jan 26",
    chapter: "Chapter 4: Feeds & Community",
    topic: "Tag filtering & topic feeds",
    file: "20-jan-26-tag-filtering.png",
    copy: "You can filter your saved links by tag to pull up one topic fast, or click Share filtered feed to send someone a link to just that topic. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Filter your<br>links by<br>tag.",
    headlineClass: "md",
    subtitle: "Find a specific article fast, or share a feed filtered to just one topic.",
    visual: () => tallCrop("social-assets/raw-captures/links-tag-filtered.png", { xPct: 5, wPct: 90, topPx: 82, cardW: 615, cardH: 530, pad: 10 }),
  },

  {
    num: 21,
    date: "Thu Jan 28",
    chapter: "Chapter 4: Feeds & Community",
    topic: "Profiles with name and avatar",
    file: "21-jan-28-profiles.png",
    copy: "Add a display name and avatar in your profile settings. They show up across your public feed and whenever you leave a comment on someone's link. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Your name<br>and avatar,<br>everywhere.",
    headlineClass: "md",
    subtitle: "Set up your profile once. It shows up across your feeds and comments.",
    visual: () => tallCrop("promo-video/public/app/settings.png", { xPct: 16, wPct: 68, topPx: 112, cardW: 605, cardH: 305, pad: 16 }),
  },

  {
    num: 22,
    date: "Sat Jan 30",
    chapter: "Chapter 4: Feeds & Community",
    topic: "Filtered follows",
    file: "22-jan-30-filtered-follows.png",
    copy: "You can follow someone else's public feed and have their links show up in your digest — and with filtered follows, you can pick just the tags you care about. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Follow only<br>the tags<br>you want.",
    headlineClass: "md",
    subtitle: "Follow someone's feed without pulling in topics you don't care about.",
    visual: () => tallCrop("social-assets/raw-captures/feed-visitor.png", { xPct: 5, wPct: 90, topPx: 74, cardW: 615, cardH: 535, pad: 10 }),
  },

  {
    num: 23,
    date: "Tue Feb 2",
    chapter: "Chapter 4: Feeds & Community",
    topic: "Comments on shared links",
    file: "23-feb-02-comments.png",
    copy: "Shared links support comments too. If someone shares an article they liked, you can leave a note or reply right on the page. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Comments<br>on shared<br>links.",
    headlineClass: "",
    subtitle: "When someone shares a link, you can leave a comment right on the page.",
    visual: () => tallCrop("promo-video/public/app/link-0.png", { xPct: 21, wPct: 58, topPx: 590, cardW: 590, cardH: 435, pad: 16 }),
  },

  {
    num: 24,
    date: "Thu Feb 4",
    chapter: "Chapter 4: Feeds & Community",
    topic: "Putting it all together (free trial)",
    file: "24-feb-04-try-hold-my-mail.png",
    copy: "That's the full tour of Hold My Mail: one address for newsletters, a Chrome extension for articles, and everything bundled into a morning paper on your schedule. There's a free trial if you want to give it a shot. holdmymail.app",
    brand: "Hold My Mail",
    headline: "Everything<br>you read,<br>one issue.",
    headlineClass: "",
    subtitle: "Newsletters, saved links, and feeds you follow — delivered on your schedule.",
    visual: () => tallCrop("promo-video/public/app/digest.png", { xPct: 10, wPct: 80, topPx: 0, cardW: 610, cardH: 560, bg: "#fcfbf8", pad: 0 }),
  },
];

function buildHtml(p) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>${BASE_CSS}</style>
</head>
<body>
  <div class="canvas">
    <div class="left">
      <div class="brand">
        ${STAMP_SVG(44)}
        <span class="brand-name">${p.brand}</span>
      </div>
      <h1 class="headline ${p.headlineClass}">${p.headline}</h1>
      <p class="subtitle">${p.subtitle}</p>
    </div>
    <div class="right">
      ${p.visual()}
    </div>
  </div>
</body>
</html>`;
}

function writeScheduleMarkdown() {
  let md = `# Hold My Mail — 2-Month Posting Schedule\n\n`;
  md += `**Cadence:** 3 posts/week (Tue, Thu, Sat) for 8 weeks (Dec 12, 2026 – Feb 4, 2027) — 24 posts total.\n\n`;
  md += `**Arc:** Starts with the core problem and basic inbox/digest workflow, expands into source management and search, introduces the Hold My Link Chrome extension and saved links, and closes with public feeds, community features, and a free-trial wrap-up.\n\n`;
  md += `**Assets:** All 24 PNGs (1280×800) use real Hold My Mail app screenshots and live in [posts/](./posts/), with an overview in [contact-sheet.png](./contact-sheet.png).\n\n`;

  let currentChapter = "";
  for (const p of posts) {
    if (p.copy.length > 280) {
      throw new Error(`Post ${p.num} exceeds 280 chars (${p.copy.length})`);
    }
    if (p.chapter !== currentChapter) {
      currentChapter = p.chapter;
      md += `---\n\n## ${currentChapter}\n\n`;
    }
    md += `### ${String(p.num).padStart(2, "0")}. ${p.date} — ${p.topic}\n\n`;
    md += `> ${p.copy}\n\n`;
    md += `- **Length:** ${p.copy.length} chars\n`;
    md += `- **Asset:** [${p.file}](./posts/${p.file})\n\n`;
  }

  writeFileSync(path.join(here, "posting-schedule.md"), md, "utf8");
  console.log("Wrote: posting-schedule.md");
}

async function main() {
  writeScheduleMarkdown();

  const browser = await chromium.launch({
    executablePath,
    env: { ...process.env, LD_LIBRARY_PATH: `${libDir}:${process.env.LD_LIBRARY_PATH || ""}` },
    args: ["--font-render-hinting=none"],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: "light",
  });
  const page = await context.newPage();

  for (const p of posts) {
    await page.setContent(buildHtml(p), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const outPath = path.join(outDir, p.file);
    await page.screenshot({ path: outPath, type: "png" });
    console.log(`Rendered (${p.copy.length} chars): ${p.file}`);
  }

  // 4x6 contact sheet
  const thumbs = posts.map((p) => {
    const b64 = readFileSync(path.join(outDir, p.file)).toString("base64");
    const label = `${String(p.num).padStart(2, "0")} · ${p.date} · ${p.topic}`;
    return `<div class="cell"><img src="data:image/png;base64,${b64}" /><div class="cap">${label}</div></div>`;
  }).join("");

  await page.setViewportSize({ width: 1680, height: 1700 });
  await page.setContent(`<!DOCTYPE html><html><head><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #141414; padding: 24px; font-family: Inter, sans-serif; color: #f5f5f4; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
    .cell { display: flex; flex-direction: column; gap: 6px; }
    .cell img { width: 100%; border-radius: 8px; display: block; }
    .cap { font-size: 12px; color: #d6d3d1; font-family: monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  </style></head><body><div class="grid">${thumbs}</div></body></html>`);
  await page.screenshot({ path: path.join(here, "contact-sheet.png"), fullPage: true });
  console.log("Rendered: contact-sheet.png");

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
