# Changelog

Here's a running log of the updates I've made to Hold My Mail.

If you're looking for the older deep-dive migration notes, those are still around in [CHANGELOG-convex-migration.md](CHANGELOG-convex-migration.md) and [frontend/SSR_AUTH_MIGRATION_CHANGELOG.md](frontend/SSR_AUTH_MIGRATION_CHANGELOG.md).

## 2026-12-06 — Cleanup, refactoring, and UI tweaks

### Changed

- Updated selected controls across the app to use the accent fill.
- Moved the action buttons on the single link page into a cleaner order to the right of the link info.
- Cleaned up a lot of duplicate code in the backend around auth, hydration, database helpers, and route tests.
- Extracted shared Svelte components, runes helpers, and base CSS in the frontend.
- Refactored the Chrome extension helpers and added cross-package parity tests to keep everything in sync.
- Made modals full-screen on mobile.
- Updated the product screenshots and removed digest view transitions.

### Fixed

- Fixed a few edge cases in the Chrome extension, the email HTML sanitizer, and CSS styling.

## 2026-12-05 — Search, favorites, private sharing, and YouTube embeds

### Added

- Added a search API (`/search`) and wired search into the app navigation so you can search across saved links, emails, and sources.
- Added favorites and private sharing for saved links, along with updated controls in the link list and detail pages.
- Added embedded YouTube players on saved link detail pages.
- Added email dialogs and transitions across the inbox, sources, and digests pages.
- Added shared icon, tooltip, and action button styles.

### Changed

- Improved how source favicons get refreshed and tightened up the newspaper views.
- Updated the home, profile, and auth page controls.

## 2026-12-04 — Newspaper redesign and source favicons

### Added

- Added automatic favicon fetching for sources and showed them across source and email views.
- Added a subtle newsprint SVG texture to the page background.

### Changed

- Redesigned the digest emails and digest archive with the newspaper layout.

## 2026-12-03 — Newspaper digest view and navigation

### Added

- Added date stamp styling and better navigation between digests.

### Changed

- Redesigned the single digest detail view so it reads like a morning newspaper instead of a plain list of emails and links.
- Polished profile settings and the Chrome extension UX.

## 2026-12-02 — Profiles, comments, filtered follows, and reliability

### Added

- Added profile names and avatars across feeds and comments.
- Added comments on shared items, filtered feed follows, and tag filtering in the inbox.

### Security & reliability

- Tightened up auth sessions, logout handling, avatar privacy, and rate limiting.
- Improved Stripe billing/webhook error handling and digest delivery reliability.
- Fixed auth redirects on user profiles, source edit redirects, and pin restoration in the Chrome extension.

## 2026-12-01 — Link detail images and modal polish

### Added

- Made images enlargeable on link detail pages.
- Showed saved screenshots on public link share pages.

### Fixed

- Stopped the background page from scrolling while a modal is open.

## 2026-11-29 – 2026-11-30 — Link markings, Stripe subscriptions, and a fresh look

### Added

- Added page markings in the Chrome extension so you can pin or highlight a section of a page, capture a screenshot, and share public link pages with social previews.
- Added Stripe subscriptions, signup checkout, and plan selection.
- Added digest summaries and improved Chrome extension sign-in (**Hold My Link** `1.0.16`).
- Added a copy button for your `@inbox.holdmymail.app` address and live username availability checks on signup.
- Added confirmation dialogs when deleting links and refreshed the homepage and mobile gallery screenshots.

### Changed

- Refreshed the branding, light theme, digest cards, link cards, and account/inbox navigation.
- Improved settings notifications, section tracking, and account deletion styling.

### Fixed

- Improved how markings get restored when you reopen a saved link, and brought back the digest card hover transition.

## 2026-10-22 — Public feeds and tag filtering

### Added

- Added public user feeds (`/feed/[username]`) and public API endpoints.
- Added tag filtering for saved links and extracted a shared link list component.
- Expanded the admin page.

## 2026-08-20 – 2026-08-21 — Stats bar and loading states

### Added

- Added a stats bar, an API latency reading, and NProgress loading indicators.

## 2026-08-17 – 2026-08-18 — Scheduler fixes and policy updates

### Changed

- Updated the digest scheduler and tweaked inbox toggle styling.
- Updated the privacy policy and terms & conditions.

### Removed

- Dropped Fathom analytics and dark mode.

## 2026-08-15 — Moving to MongoDB and Docker

### Added

- Added Dockerfiles for the backend and frontend plus a `docker-compose.yml` so it's easy to self-host.
- Added an inbound mail replay script (`bun run replay-inbound`).

### Changed

- Moved the database off Convex and onto self-hosted MongoDB.
- Changed the digest scheduler to check for due digests every minute instead of once an hour.

## 2026-03-22 — Digest scheduling tweak

### Changed

- Updated the interval for checking due emails.

## 2026-02-20 – 2026-02-23 — Landing page and SSR auth

### Added

- Added the landing page and moved auth routes to SSR.
- Redirected logged-in users from `/` straight to `/digests`.

### Changed

- Updated login and forgot-password forms to use SvelteKit's `applyAction`, and updated the email HTML sanitizer parser.
- Clarified cookie usage in the privacy policy and allowed scripts in the digest iframe.

## 2026-02-15 – 2026-02-18 — Email sanitization, digest iframes, and policies

### Added

- Added HTML sanitization for incoming emails.
- Put rendered digest emails inside an iframe so their styles don't clash with the rest of the app.
- Added privacy policy and terms pages, plus inbox alert live queries.

## 2026-02-07 – 2026-02-11 — First version

### Added

- Built the initial Hold My Mail backend (Hono + Bun), SvelteKit frontend, and Chrome extension.
- Added Postmark inbound email ingestion (matching on `OriginalRecipient`), cursor-based pagination, SEO metadata, and mobile-friendly layouts.

### Changed

- Renamed "subscriptions" to "sources" across the app.
- Replaced the old SSE polling setup with Convex live queries (before later moving to MongoDB).
