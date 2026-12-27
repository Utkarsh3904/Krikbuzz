# Krikbuzz Live

A real-time, mobile-first cricket match centre with WebSocket ball-by-ball updates, over-by-over predictions & leaderboard, AI-moderated fan chat, grounded "Ask the Match" Q&A, and an always-live looping T10 match simulator.

- **Live Web App (Vercel + Render):** https://krikbuzz-sand-sigma.vercel.app
- **Live Full-Stack Single Origin (Render):** https://krikbuzz-abmw.onrender.com
- **Architecture & Data Model:** [ARCHITECTURE.md](./ARCHITECTURE.md)

---

## Test Logins

- **Admin Account (seeded automatically):**
  - Email: `user123@gmail.com`
  - Password: `user123`
  - Unlocks Admin Simulator Controls (`+1 Ball`, `Sim 6`, `Sim Wicket`, `Sim Wide`, `Pause/Resume`) and `POST /api/matches/:id/simulate`.
- **Fan Account:**
  - Click **Sign In → Sign Up** in the UI (or `POST /api/auth/signup`) to create a fan account in 1 click (server always enforces `role: "fan"`).

---

## Feature Status

| ID        | Requirement                                                             | Status                       | Implementation                                                                                                                                                      |
| --------- | ----------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1**    | Auth & server-enforced roles (`fan`, `admin`)                           | Done                         | `scrypt` hashing + HS256 JWT; `requireAuth` / `requireRole('admin')`                                                                                                |
| **M2**    | Sequenced deliveries, legal-ball overs, CRR/RRR, scorecard              | Done                         | Pure cricket engine + MongoDB `balls` with `(matchId, seq)` unique + 6h TTL                                                                                         |
| **M3**    | `<1s` WS fan-out + ordered `?since=` reconnect replay                   | Done                         | `/ws` buffer-during-replay hub; verified `<5ms` max across 50 clients                                                                                               |
| **M4**    | Next-over predictions, atomic lock, scoring (`10`/`3`/`0`), leaderboard | Done                         | `Match.openPrediction` lock before ball 1; prediction-first / `scored_overs`-last                                                                                   |
| **M5**    | Realtime fan chat, `5/10s` rate limit (`429`), AI moderation (`422`)    | Done                         | Sliding-window limiter + 2-layer filter/Gemini moderation                                                                                                           |
| **M6**    | Non-blocking AI commentary + grounded Ask with refusals                 | Done                         | Batched commentary (<=6 balls, viewers > 0); DB-first Ask + number verifier                                                                                         |
| **M7**    | Mobile-first responsive UI, loading/empty/error/offline/a11y states     | Done                         | React 19 + Tailwind PWA, bottom tabs, `aria-live`, reconnect & offline banners                                                                                      |
| **G1**    | 2-instance WS scale-out with Redis Pub/Sub                              | Partial (Code + Unit Tested) | Optional `REDIS_URL` EventBus + Redis rate limit + `SimulatorLease`; production runs 1 Render instance                                                              |
| **G2**    | 3-highlight AI innings summary on innings end                           | Done                         | `innings_summaries` collection + live WS broadcast                                                                                                                  |
| **Bonus** | Offline PWA scorecard, Wicket Alerts, Voice Ask                         | Partial / Done               | Offline PWA (`sw.js` + `localStorage`), Voice Ask (`Web Speech API`), and in-page/Notification API **Wicket Alerts** (requires open page; no background VAPID push) |

---

## Tech Stack

- **Frontend (`client/`):** React 19, Vite, Tailwind CSS, `motion` (Framer Motion), `lucide-react`, Service Worker PWA (`Barlow` & `Barlow Condensed`)
- **Backend (`server/`):** Node.js (ESM), Express, `ws`, Mongoose (MongoDB), `ioredis` (optional)
- **AI:** Google Gemini REST API (`gemini-2.5-flash` with fallback to `gemini-3.5-flash-lite` / `gemini-3.8-flash`) + deterministic grounded fallbacks
- **Quality & Testing:** `node:test`, custom 50-client WS load & reconnect-replay test, ESLint, Prettier

---

## Local Setup

1. Clone and install dependencies:
   ```bash
   npm run install:all
   ```
2. Configure environment variables using [`.env.example`](./.env.example):
   ```bash
   cp .env.example .env
   ```
   Variables:
   - `MONGODB_URI` — MongoDB Atlas URI (include DB name, e.g. `/krikbuzz?retryWrites=true&w=majority`)
   - `JWT_SECRET` — Long random secret for HS256 JWTs
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` — Seeded admin account credentials
   - `DEMO_MAX_OVERS` / `SIM_INTERVAL_MS` / `BALL_TTL_SECONDS` — Simulator cadence (`<= 3000ms`) & 6h TTL
   - `GEMINI_API_KEY` / `GEMINI_MODEL` — Google AI Studio key (`gemini-2.5-flash` with fallback to `gemini-3.5-flash-lite` / `gemini-3.8-flash`) _(optional; deterministic fallbacks run if unset)_
   - `REDIS_URL` — Optional Redis URL for multi-instance G1 scaling
3. Build and start (single origin):
   ```bash
   npm run build
   npm start
   ```
   For local development with hot reload, run `npm run dev:server` and `npm run dev:client` in separate terminals.

---

## Verification & Test Results

```bash
npm run lint
npm run build
npm test
npm --prefix server run test:load
```

- **ESLint + Prettier:** 0 errors, 0 warnings across `server/` and `client/`
- **Production Client Build (`npm run build`):** `vite build` succeeded cleanly
- **Unit & Contract Suite (`npm test`):** **39 / 39 passing** across 15 suites (auth/roles, 6h TTL & unique indexes, cricket math, predictions/crash-safe scoring, chat rate-limit/moderation, Ask Gemini/DB-first/verifier/refusal, Redis bus & leader lease, security headers, NoSQL-injection & oversized-payload guards)
- **50-Client WebSocket Load Test (Local `test:load`):** `p50=1.62ms`, `p95=3.12ms`, `max=3.31ms` across 50 concurrent clients x 5 balls (under 1,000 ms), with gap-free, duplicate-free `?since=` reconnect replay.
- **Live Render & Vercel Production Verification (`https://krikbuzz-abmw.onrender.com` & `https://krikbuzz-sand-sigma.vercel.app`):**
  - Vercel frontend (`200 OK`, `Barlow` + `#F5F6F7` light theme, green `K` logo & `sw.js` `krikbuzz-shell-v4`) & Render security headers (`x-powered-by` omitted, `X-Content-Type-Options: nosniff`).
  - 50 concurrent live WebSocket connections (`wss://krikbuzz-abmw.onrender.com/ws?matchId=demo`): **50 / 50** connected and received live deliveries (`seq=2948`: `p50=1.85ms`, `p95=4.24ms`, `max=4.48ms`; `seq=2951`: `p50=8.58ms`, `p95=40.06ms`, `max=50.12ms`); `?since=2948` replayed `[2949, 2950, 2951, 2952]` in exact ascending order with zero gaps or duplicates.
  - Signup role forcing (`201`, `role: "fan"`), fan `/simulate` block (`403`), admin bad payload (`400`), prediction lock & duplicate prevention (`201` then `409`), cycle-scoped leaderboard (`200`) & chat (`200`), chat abuse block (`422`), chat rate limit (`[201, 201, 201, 201, 429]`), and Ask (`401` unauthenticated, live Gemini `source: "gemini"` ongoing-match & powerplay answers, and `"I'm Krikbuzz's match assistant..."` guardrail refusal).

### Known Limitations

- **G1 (2-instance Redis scale-out):** Implemented and unit-tested locally (`phase7.test.js`), but production runs on a single Render instance without `REDIS_URL`.
- **Wicket Notifications:** Uses the browser `Notification` API + in-app toast while the page is open; background Web Push (VAPID server push when the browser tab is closed) is not implemented.
- **`server/` `npm audit`:** `mongoose@^8.10.1` has 2 critical advisories in the underlying `mongodb` `< 7.9` driver (requires a major upgrade to `mongoose@9`). `root` and `client/` have **0 vulnerabilities**.
- **Render free tier:** Sleeps after 15 minutes of inactivity (~30–50 s cold start on first request).
- **Browser UI checks:** Headless browser / `chrome_devtools` MCP is unavailable in this workspace environment, so 360–1440 px visual checks, Voice Ask mic, and DevTools Offline PWA toggle require manual browser verification.

---

## Deployment

### Render (Backend / Full-Stack Single Origin)

- **Root Directory:** _(leave blank / `.`)_
- **Build Command:** `npm run install:all && npm run build`
- **Start Command:** `npm start`
- **Environment Variables:** `NODE_ENV=production`, `CORS_ORIGIN=*`, `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash` _(and optional `REDIS_URL`)_.

### Vercel (Frontend)

- **Root Directory:** `client`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:** `VITE_API_URL=https://krikbuzz-abmw.onrender.com`, `VITE_WS_URL=wss://krikbuzz-abmw.onrender.com`

---

## Required API & WebSocket Contract

| Endpoint                                                   | Auth            | Purpose                                                                 |
| ---------------------------------------------------------- | --------------- | ----------------------------------------------------------------------- |
| `GET /api/health`                                          | Public          | `{ "status": "ok", db, aiMode }`                                        |
| `POST /api/auth/signup`                                    | Public          | `{ email, password, name }` → `201 { token, user }` (role always `fan`) |
| `POST /api/auth/login`                                     | Public          | `{ email, password }` → `200 { token, user }`                           |
| `GET /api/matches` · `GET /api/matches/:id`                | Public          | Live match snapshots & innings summaries                                |
| `GET /api/matches/:id/balls?since=<seq>`                   | Public          | `{ "balls": [...] }` every ball with `seq > since`                      |
| `WS /ws?matchId=<id>&since=<seq>`                          | Public          | `{ "type": "ball", "seq": N, ... }` live stream + ordered replay        |
| `POST /api/matches/:id/predictions`                        | Bearer          | `{ innings, over, bucket }` for next open over only (`409` on lock/dup) |
| `GET /api/matches/:id/leaderboard`                         | Public          | Ranked fan prediction leaderboard                                       |
| `GET /api/matches/:id/chat` · `POST /api/matches/:id/chat` | Public / Bearer | `{ text }` realtime chat (`429` at >5/10s, `422` on abuse)              |
| `POST /api/matches/:id/ask`                                | Bearer          | `{ question }` → `{ "answer": "...", grounded, refused, source }`       |
| `POST /api/matches/:id/simulate`                           | Admin Bearer    | Step, custom delivery, pause/resume, or reset                           |

---

## AI Usage Log

- **In-App AI (Runtime):**
  - **Commentary (`commentaryBatcher.js`):** Batches up to 6 balls per Gemini call only while WS viewers are connected; falls back to deterministic templates if no key or quota cooldown (`429`) is active.
  - **Ask the Match (`askEngine.js`):** Answers common stat queries directly from DB code first; sends structured `MATCH_DATA` JSON to Gemini for other questions, verifies all returned numbers against `MATCH_DATA`, and refuses out-of-scope queries.
  - **Moderation (`moderation.js`):** Fast normalized profanity/slur filter followed by Gemini classification (`422` on abuse).
  - **Innings Summary (`inningsSummary.js`):** Generates 3 grounded highlights at innings end with deterministic fallback.
- **Development Workflow:**
  - Used AI coding assistance (Antigravity / Gemini) for architecture planning, boilerplate scaffolding, UI refinement, unit/contract/load test authoring, and documentation — with every endpoint, test suite, production build, and live Render/Vercel deployment manually verified.
