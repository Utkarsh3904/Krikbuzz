# Krikbuzz Live

A real-time, mobile-first cricket match centre with live WebSocket ball-by-ball updates, over-by-over predictions & leaderboard, AI-moderated fan chat, grounded "Ask the Match" Q&A, and an always-live looping T10 match simulator.

## Features

- **Auth & Roles (M1):** Email/password signup & login (`scrypt` + HS256 JWT). Roles (`fan`, `admin`) enforced server-side; signup always assigns `fan`.
- **Live Cricket Engine (M2):** Accurate runs, wickets, legal-ball overs (`wide` / `noball` do not increment overs), CRR, RRR, extras, batting/bowling tables, fall of wickets, and strike rotation.
- **Always-Live Demo Simulator:** Loops a T10 match (`id: "demo"`) continuously at `<= 3s` per ball (with no pauses >3s across innings breaks or match loops) and strictly monotonic `seq`. `balls` carry a 6-hour MongoDB TTL index.
- **Realtime WebSocket Hub (M3):** `/ws?matchId=<id>&since=<seq>`. Without `since`, streams live balls only; with `since`, replays missed DB balls first while buffering live balls (0 dropped, 0 duplicated).
- **Predictions & Leaderboard (M4):** Predict `0-5`, `6-10`, or `11+` runs for the next open over only. Atomic lock field on `Match` closes before ball 1; unique per cycle; crash-safe scoring (`10` exact / `3` adjacent / `0` miss) updates `predictions` first and writes `scored_overs` last.
- **Fan Chat (M5):** Realtime match chat with a sliding-window rate limit (**5 messages / 10s → `429`**) and two-layer moderation (fast normalized filter + Gemini → **`422`**).
- **Grounded AI (M6 & G2):**
  - **Commentary:** Batched up to 6 balls per Gemini call **only while viewers are connected**, never blocking the live feed, with isolated `429` quota cooldown.
  - **Ask the Match:** Bearer-auth protected; answers common stat questions directly from DB code first, and uses Gemini + strict facts JSON + number verifier + out-of-scope refusals for everything else.
  - **Innings Summary:** Generates 3 grounded highlights at the end of each innings.
- **Multi-Instance Scale-out (G1):** Optional Redis Pub/Sub (`REDIS_URL`) for cross-instance WS fan-out & shared chat rate limits, plus atomic MongoDB `SimulatorLease` leader election so only one instance bowls for `demo`.
- **Bonus:** **Offline PWA Scorecard** (manifest + Service Worker + local snapshot cache) and **Voice "Ask the match"** (Web Speech API).

## Tech Stack

- **Frontend (`client/`):** React 19, Vite, Tailwind CSS, Service Worker PWA
- **Backend (`server/`):** Node.js (ESM), Express, `ws`, Mongoose (MongoDB), `ioredis` (optional)
- **AI:** Google Gemini REST API (`GEMINI_API_KEY`) with deterministic grounded fallbacks
- **Testing & Quality:** Node built-in `node:test`, custom 50-client WS load test, ESLint, Prettier

## Setup & Environment Variables

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your values in `.env`:
   - `MONGODB_URI` — MongoDB Atlas M0 URI (or local MongoDB)
   - `JWT_SECRET` — Long random string for signing JWTs
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD` — Seeded admin account credentials
   - `GEMINI_API_KEY` — Google AI Studio Gemini API key _(optional; deterministic fallbacks run if unset)_
   - `REDIS_URL` — Redis URL _(optional; in-memory bus & limiter run if unset)_
3. Install dependencies and build:
   ```bash
   npm run install:all
   npm run build
   ```
4. Start the server (serves API, `/ws`, and built `client/dist` on one origin):
   ```bash
   npm start
   ```
   For local frontend hot-reload dev, run `npm run dev:server` and `npm run dev:client` in separate terminals.

## Testing & Verification

```bash
npm run lint
npm run build
npm test
npm --prefix server run test:load
```

## Deploying to Render (Single Origin)

- **Root Directory:** `.` (repo root)
- **Build Command:** `npm run install:all && npm run build`
- **Start Command:** `npm start`
- **Environment Variables:** `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY` (and optional `REDIS_URL`).

## API & WebSocket Contract

- `GET /api/health` → `{ status: "ok", db, aiMode }`
- `POST /api/auth/signup` `{ email, password, name }` → `201 { token, user }` (role always `fan`)
- `POST /api/auth/login` `{ email, password }` → `200 { token, user }`
- `GET /api/matches` · `GET /api/matches/:id`
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls: [...] }`
- `WS /ws?matchId=<id>&since=<seq>` → `{ type: "ball", seq, ... }`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (Bearer)
- `GET /api/matches/:id/leaderboard`
- `GET /api/matches/:id/chat` · `POST /api/matches/:id/chat` `{ text }` (Bearer)
- `POST /api/matches/:id/ask` `{ question }` → `{ answer, grounded, refused, source }` (Bearer)
- `POST /api/matches/:id/simulate` (Admin Bearer only)
