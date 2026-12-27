# Krikbuzz Live

A real-time, mobile-first cricket match centre with WebSocket ball-by-ball updates, over-by-over predictions & leaderboard, AI-moderated fan chat, grounded "Ask the Match" Q&A, and an always-live looping T10 match simulator.

- **Live App (Render Single Origin):** https://krikbuzz-abmw.onrender.com
- **Demo Admin Login:** `user123@gmail.com` / `user123` _(or sign up as a new fan in 1 click)_

---

## Features & Assignment Coverage

### Mandatory (M1–M7)

- **M1 · Auth & Roles:** Email/password signup & login (`scrypt` + HS256 JWT). Server-side role checks (`fan`, `admin`); signup always forces `role: "fan"`.
- **M2 · Live Feed & Data Model:** Sequenced deliveries (`seq` monotonically increasing across cycles, 6-hour MongoDB TTL index on `balls.createdAt`), accurate runs, wickets, legal-ball overs (`wide`/`noball` excluded), CRR, RRR, extras, batting/bowling scorecards, fall of wickets, and strike rotation.
- **M3 · Realtime WebSockets:** Native `ws` hub at `/ws?matchId=<id>&since=<seq>`. Without `since`, streams live balls only; with `since`, replays missed DB balls first while buffering incoming live balls (0 dropped, 0 duplicated).
- **M4 · Predictions & Leaderboard:** Predict `0-5`, `6-10`, or `11+` runs for the next open over only. Atomic `openPrediction` lock on `Match` closes before ball 1; unique per `(matchId, cycle, userId, innings, over)`; crash-safe scoring (`10` exact / `3` adjacent / `0` miss) updates `predictions` first and writes `scored_overs` last.
- **M5 · Fan Chat:** Realtime per-match chat with sliding-window rate limit (**5 messages / 10s → `429`**) followed by two-layer moderation (normalized filter + Gemini → **`422`**).
- **M6 · Grounded AI:**
  - **Commentary:** Batched up to 6 balls per Gemini call **only while viewers are connected** (template otherwise), never blocking live ball delivery, with isolated `429` quota cooldown.
  - **Ask the Match:** Bearer-auth protected; answers common stat questions directly from DB code first, and uses Gemini + strict facts JSON + number verifier + out-of-scope refusals for everything else.
- **M7 · Product Quality:** Mobile-first responsive UI + desktop broadcast grid, loading skeletons, empty/error states with retry, `aria-live` score updates, and keyboard accessibility.

### Good to Have (G1–G2) & Bonus

- **G1 · Multi-Instance Scale-out:** Optional Redis Pub/Sub (`REDIS_URL`) for cross-instance WS fan-out & shared chat rate limits, plus atomic MongoDB `SimulatorLease` leader election.
- **G2 · Innings Summary:** Generates 3 grounded highlights at the end of each innings and broadcasts them over WebSocket.
- **Bonus 1 · Offline PWA Scorecard:** `manifest.webmanifest` + Service Worker (`sw.js`) + `localStorage` snapshot cache so opening offline displays the last known scorecard with saved timestamp.
- **Bonus 2 · Wicket Alerts:** Opt-in browser `Notification` API alerts + in-app dismissible wicket banner triggered live over WebSocket.
- **Bonus 3 · Voice "Ask the Match":** Browser Web Speech API microphone input + optional spoken reply toggle.

---

## Tech Stack

- **Frontend (`client/`):** React 19, Vite, Tailwind CSS, Service Worker PWA
- **Backend (`server/`):** Node.js (ESM), Express, `ws`, Mongoose (MongoDB), `ioredis` (optional)
- **AI:** Google Gemini REST API (`gemini-3.6-flash`) with deterministic grounded fallbacks
- **Quality & Testing:** `node:test`, custom 50-client WS load & reconnect-replay test, ESLint, Prettier

---

## Local Setup

1. Clone and install dependencies:
   ```bash
   npm run install:all
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Fill in `.env`:
   - `MONGODB_URI` — MongoDB Atlas URI (include database name, e.g. `/krikbuzz?retryWrites=true&w=majority`)
   - `JWT_SECRET` — Long random string for HS256 JWTs
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD` — Seeded admin account credentials
   - `GEMINI_API_KEY` — Google AI Studio API key _(optional; deterministic fallbacks run if unset)_
   - `GEMINI_MODEL` — `gemini-3.6-flash`
   - `REDIS_URL` — Optional Redis URL for multi-instance G1 scaling
3. Build and run (single origin):
   ```bash
   npm run build
   npm start
   ```
   For development with hot reload, run `npm run dev:server` and `npm run dev:client` in two terminals.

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
- **Unit & Contract Suite (`npm test`):** **35 / 35 passing** across 14 suites (auth/roles, 6h TTL & unique indexes, cricket math, predictions/crash-safe scoring, chat rate-limit/moderation, Ask DB-first/verifier/refusal, Redis bus & leader lease)
- **50-Client WebSocket Load Test (`npm --prefix server run test:load`):** `p50=1.96ms`, `p95=3.93ms`, `max=4.15ms` across 50 concurrent clients x 5 balls (well under the 1,000 ms budget), with gap-free, duplicate-free `?since=` reconnect replay for disconnected clients.

---

## Deployment

### Render (Full-Stack Single Origin — Live)

- **Root Directory:** _(leave blank / `.`)_
- **Build Command:** `npm run install:all && npm run build`
- **Start Command:** `npm start`
- **Environment Variables:** `NODE_ENV=production`, `CORS_ORIGIN=*`, `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.6-flash` _(and optional `REDIS_URL`)_.

### Vercel (Optional Separate Frontend)

If deploying `client/` separately on Vercel while keeping the backend on Render:

- **Root Directory:** `client`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_API_URL=https://krikbuzz-abmw.onrender.com`
  - `VITE_WS_URL=wss://krikbuzz-abmw.onrender.com`

---

## API & WebSocket Contract

| Endpoint                                                   | Auth            | Purpose                                                                 |
| ---------------------------------------------------------- | --------------- | ----------------------------------------------------------------------- |
| `GET /api/health`                                          | Public          | `{ status: "ok", db, aiMode }`                                          |
| `POST /api/auth/signup`                                    | Public          | `{ email, password, name }` → `201 { token, user }` (role always `fan`) |
| `POST /api/auth/login`                                     | Public          | `{ email, password }` → `200 { token, user }`                           |
| `GET /api/matches` · `GET /api/matches/:id`                | Public          | Live match snapshots & innings summaries                                |
| `GET /api/matches/:id/balls?since=<seq>`                   | Public          | All balls with `seq > since` ordered ascending                          |
| `WS /ws?matchId=<id>&since=<seq>`                          | Public          | Live ball stream (with ordered replay when `since` is set)              |
| `POST /api/matches/:id/predictions`                        | Bearer          | `{ innings, over, bucket }` for next open over only (`409` on lock/dup) |
| `GET /api/matches/:id/leaderboard`                         | Public          | Ranked fan prediction leaderboard                                       |
| `GET /api/matches/:id/chat` · `POST /api/matches/:id/chat` | Public / Bearer | Realtime chat (`429` at >5/10s, `422` on abuse)                         |
| `POST /api/matches/:id/ask`                                | Bearer          | `{ question }` → `{ answer, grounded, refused, source }`                |
| `POST /api/matches/:id/simulate`                           | Admin Bearer    | Step, custom delivery, pause/resume, or reset                           |
