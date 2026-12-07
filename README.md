# Hold My Mail

Hold My Mail gives you a dedicated email address (`<username>@inbox.holdmymail.app`) for your newsletters. Instead of letting them pile up in your regular inbox, Hold My Mail collects them, combines them with links you've saved and feeds you follow, and sends everything to you on your schedule as a digest that feels like a morning newspaper.

## What it does

- **Scheduled digests**: Send newsletters to your Hold My Mail address and get them bundled up daily, weekly, monthly, or in real time, based on your timezone.
- **Newspaper layout**: Past digests live in a grid of folded newspapers, and each issue opens into a newspaper-style reading view with your held newsletters and saved links together.
- **Source controls**: Set a different delivery schedule for individual senders, organize them with tags and colors, filter your inbox by tag, and automatically pull in favicons for your sources.
- **Saved links & page markings**: Save articles from around the web with notes, tags, favorites, embedded YouTube videos, and Open Graph previews. With the **Hold My Link** Chrome extension, you can also mark up a page before you save it to pin or highlight a specific section.
- **Public feeds, sharing & comments**: Share individual links (publicly or privately), share all your links or specific tag-filtered views, set up a public profile with a name and avatar, follow other people's feeds, and leave comments.
- **Search**: Search across your saved links, emails, and sources right from the navigation bar.
- **Subscriptions**: Monthly and yearly plans handled through Stripe, with a free trial.

## Project layout

```
.
├── backend/                  # Hono + Bun API, MongoDB layer, digest scheduler, Postmark & Stripe webhooks
├── frontend/                 # SvelteKit 2 + Svelte 5 web app
├── chrome-extension/         # "Hold My Link" Manifest V3 Chrome extension
├── policies/                 # Privacy policy and terms & conditions
├── docker-compose.yml        # Production setup (MongoDB, API, frontend, Cloudflare Tunnel)
├── .env.example              # Environment variable template
├── CHANGELOG.md              # History of changes
└── LICENSE                   # MIT License
```

## Tech stack

- **Backend**: [Bun](https://bun.sh), [Hono](https://hono.dev) v4, TypeScript
- **Database**: [MongoDB](https://www.mongodb.com) (Node.js driver v6)
- **Email**: [Postmark](https://postmarkapp.com) for inbound webhooks and outbound mail
- **Billing**: [Stripe](https://stripe.com)
- **Frontend**: [SvelteKit](https://svelte.dev/docs/kit) v2, Svelte 5, Vite 7, Node 22
- **Chrome Extension**: Manifest V3 in `chrome-extension/` (more details in [chrome-extension/README.md](chrome-extension/README.md))
- **Hosting**: Docker Compose + Cloudflare Tunnel (`cloudflared`)

## Getting started

### What you'll need

- [Bun](https://bun.sh) 1.x (for the backend and tests)
- [Node.js](https://nodejs.org) 22+ (for the frontend and extension tests)
- [MongoDB](https://www.mongodb.com) running locally or in a container
- Docker and Docker Compose (if you want to run the containerized setup)

### Environment variables

Start by copying `.env.example` to `.env` and filling in your values:

```bash
cp .env.example .env
```

Here's what each variable is for:

| Variable | What it's for |
| --- | --- |
| `VITE_API_URL` | The browser-facing API URL baked into the frontend at build time (e.g. `https://api.example.com`) |
| `FRONTEND_URL` | Public web app URL used in auth/digest emails and SvelteKit's `ORIGIN` |
| `INTERNAL_API_URL` | Server-side API URL used by SvelteKit SSR inside Docker (e.g. `http://holdmymail-api:2910`) |
| `MONGODB_URI` | MongoDB connection string |
| `TRUSTED_PROXY_IPS` | Comma-separated proxy IPs or CIDRs trusted for per-client rate limiting (leave empty for direct connections) |
| `CHROME_EXTENSION_ID` | Chrome extension ID allowed by CORS |
| `POSTMARK_SERVER_TOKEN` | Postmark API token for sending auth and digest emails |
| `POSTMARK_INBOUND_USER` / `POSTMARK_INBOUND_PASS` | Basic Auth credentials for the Postmark inbound webhook (`POST /mail`) |
| `POSTMARK_INBOUND_SECRET` | Optional shared secret header (`X-Postmark-Webhook-Secret`) if you prefer that over Basic Auth |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY_ID`, `STRIPE_PRICE_YEARLY_ID`, `STRIPE_TRIAL_DAYS` | Stripe billing settings |
| `ADMIN_USERNAMES` / `ADMIN_EMAILS` | Comma-separated usernames or emails with admin access |
| `CLOUDFLARE_TUNNEL_TOKEN` | Required if you're running the `tunnel` service in `docker-compose.yml` |

### Running locally

#### Backend

```bash
cd backend
bun install
bun run dev
```

The API runs on `PORT` (`3000` by default locally, `2910` in Docker Compose). When you're not in production mode, you can preview the digest email template at `GET /preview/digest`.

Other backend scripts:

- `bun run dev`: Run the Hono server in watch mode
- `bun run start`: Start the server normally
- `bun run replay-inbound`: Replay inbound email payloads (`src/jobs/replayInbound.ts`)
- `bun run refresh-favicons`: Refresh saved source favicons (`src/jobs/refreshFavicons.ts`)

#### Frontend

```bash
cd frontend
npm install
npm run dev
```

The SvelteKit dev server starts on `http://localhost:5173`.

Other frontend scripts:

- `npm run dev`: Start the Vite dev server
- `npm run build`: Build the production Node server (`@sveltejs/adapter-node`)
- `npm run check`: Run `svelte-check` for TypeScript and Svelte errors
- `npm run format`: Format everything with Prettier

#### Chrome extension ("Hold My Link")

1. Open `chrome://extensions` in Chrome and turn on **Developer Mode**.
2. Click **Load unpacked** and pick the `chrome-extension/` folder.
3. Check [chrome-extension/README.md](chrome-extension/README.md) if you want to change the API URL or regenerate the extension icons.

### Self-hosting with Docker

`docker-compose.yml` builds and runs `mongodb`, `holdmymail-api` (port `2910`), `holdmymail` (port `2911`), and a `cloudflared` tunnel on a shared `holdmymail` network (with persistent MongoDB data in a named `mongodb_data` volume). Make sure your `.env` is filled out, then run:

```bash
docker compose up -d --build
```

## Running tests

```bash
# Backend unit, route, and cross-package parity tests
cd backend && bun test

# Frontend unit tests and type checking
cd frontend && bun test && npm run check

# Chrome extension tests
cd chrome-extension && node --test
```

## Policies & License

- [Privacy Policy](policies/privacy.md)
- [Terms and Conditions](policies/terms-and-conditions.md)
- [Changelog](CHANGELOG.md)

Licensed under the [MIT License](LICENSE).
