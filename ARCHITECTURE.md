# Krikbuzz Live — Architecture

## 1. System Diagram

```mermaid
flowchart LR
    subgraph Clients["Clients (Mobile-First React PWA)"]
        Web["React 19 + Vite + Tailwind + Motion<br/>Light Sports UI (Barlow / Barlow Condensed)"]
        SW["Service Worker (sw.js)<br/>Offline Shell + Cached Snapshot"]
    end

    subgraph Server["Node.js + Express + ws Server"]
        API["REST API (/api/*)<br/>Auth, Matches, Predictions, Chat, Ask, Simulate"]
        Hub["WebSocket Hub (/ws)<br/>Live Stream & Buffer-During-Replay"]
        Sim["T10 Simulator (<=3s cadence)<br/>Monotonic seq + Atomic Over Lock"]
        Engine["Cricket Engine<br/>Overs, CRR/RRR, Extras, Strike, Scoring"]
        AI["Async AI Pipeline<br/>Batched Commentary, Moderation, Ask, Summary"]
        Bus["EventBus<br/>In-Memory or Redis Pub/Sub (G1)"]
    end

    subgraph Storage["Persistence & External Services"]
        Mongo["MongoDB Atlas (Mongoose)<br/>users, matches, balls (6h TTL),<br/>predictions, scored_overs, chat, summaries, leases"]
        Redis["Redis (Optional, G1)<br/>Pub/Sub + Sliding-Window Rate Limit"]
        Gemini["Google Gemini API (gemini-2.5-flash + fallback)<br/>(+ Deterministic Grounded Fallbacks)"]
    end

    Web -->|"HTTPS REST"| API
    Web <-->|"WSS /ws?matchId=demo&since=seq"| Hub
    Web <--> SW
    Sim --> Engine
    API --> Engine
    Engine --> Mongo
    Engine --> Bus
    Bus --> Hub
    Bus -.->|"REDIS_URL set"| Redis
    Redis -.-> Bus
    API --> AI
    Engine -->|"Non-blocking"| AI
    AI --> Gemini
    AI --> Mongo
```

---

## 2. Database Collections, Indexes & Relationships

| Collection          | Purpose                         | Key Fields & Indexes                                                                                                                                                                                                             |
| ------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`             | Fan & admin accounts            | `email` (unique), `name`, `passwordHash` (`scrypt`), `role` (`fan` \| `admin`)                                                                                                                                                   |
| `matches`           | Live match state & atomic lock  | `_id` (`demo`), `cycle`, `currentInnings`, `latestSeq` (monotonic across cycles), `openPrediction: { cycle, innings, over, locked }`                                                                                             |
| `balls`             | Ball-by-ball deliveries         | `matchId`, `cycle`, `seq`, `innings`, `over`, `displayOver`, `runsBat`, `extrasType`, `isLegal`, `isWicket`, `commentary`, `createdAt`. **Unique:** `(matchId, seq)`. **TTL:** `createdAt` expires after **6 hours** (`21600s`). |
| `predictions`       | Fan over predictions            | `matchId`, `cycle`, `userId` (`ref: User`), `innings`, `over`, `bucket` (`0-5`\|`6-10`\|`11+`), `status` (`pending`\|`scored`), `pointsAwarded`. **Unique:** `(matchId, cycle, userId, innings, over)`.                          |
| `scored_overs`      | Idempotent scoring ledger       | `matchId`, `cycle`, `innings`, `over`, `actualRuns`, `actualBucket`. **Unique:** `(matchId, cycle, innings, over)`. Written **last** after updating `pending` predictions.                                                       |
| `chat_messages`     | Cycle-scoped fan chat           | `matchId`, `cycle`, `userId` (`ref: User`), `userName`, `userRole`, `text`, `createdAt`. Indexed `(matchId, cycle, createdAt: -1)`.                                                                                              |
| `innings_summaries` | 3-highlight AI summaries        | `matchId`, `cycle`, `innings`, `headline`, `highlights[3]`, `source`. **Unique:** `(matchId, cycle, innings)`.                                                                                                                   |
| `simulator_leases`  | Multi-instance leader lock (G1) | `_id` (`demo`), `ownerId`, `leaseUntil` (`10s` TTL atomic `findOneAndUpdate`).                                                                                                                                                   |

---

## 3. WebSocket Connection, Fan-Out & Reconnect-Replay Flow

1. **Initial Client Sync:** The React client calls `GET /api/matches/demo` (for `latestSeq` and scorecard) and `GET /api/matches/demo/balls?since=max(0, latestSeq - 160)` (for all deliveries, wickets, and boundaries of the current cycle).
2. **WebSocket Connection (`/ws?matchId=demo&since=<seq>`):**
   - Without `since`: streams live events only.
   - With `since`: enters `replaying` state and subscribes to `eventBus` immediately, pushing any incoming live balls into a per-socket `pendingBuffer` while querying MongoDB for `Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 })`.
   - Once DB replay finishes, `wsHub` flushes `pendingBuffer` items with `seq > lastSentSeq` in strict ascending order, then transitions to `live` streaming.
3. **Reconnect:** `useMatchSocket` tracks `lastSeqRef` on every ball, reconnects on drop with exponential backoff + jitter using `?since=<lastSeq>`, and deduplicates frames by `seq`.
4. **Heartbeat & Bounds:** Server pings every 25 s to prune dead sockets; `maxPayload` is capped at 16 KB.

---

## 4. Simulator & Match-Cycle Lifecycle

- The `demo` T10 simulator ticks every `2500 ms` (`<= 3000 ms`, configurable via `SIM_INTERVAL_MS`), with zero pauses >3 s across innings breaks or match loops.
- `Match.latestSeq` increments atomically (`$inc: { latestSeq: 1 }`) and **never resets** when `cycle` increments (`1 -> 2`), so connected clients never see `seq` go backwards.
- When Innings 1 ends (10 overs, 10 wickets): `currentInnings` switches to `2`, `target` is set, and `InningsSummary` generates 3 highlights asynchronously.
- When Innings 2 ends (target chased or 10 overs/wickets): `cycle` increments, `currentInnings` resets to `1`, `openPrediction` opens for `(nextCycle, 1, 1)`, and `match_cycle` broadcasts over WS so all clients start a fresh cycle chat and leaderboard while archiving previous-cycle data in MongoDB.

---

## 5. Prediction Locking & Scoring Logic

- **Atomic Lock:** `Match.openPrediction` tracks `{ cycle, innings, over, locked }`. Before bowling ball 1 of an over, the simulator atomically sets `openPrediction.locked = true` on `Match` and then opens `over + 1` once ball 1 is committed.
- **Submission:** `POST /api/matches/:id/predictions` accepts only the currently open, unlocked `(cycle, innings, over)`. A unique compound index `{ matchId, cycle, userId, innings, over }` rejects concurrent duplicates with `409 Conflict`.
- **Crash-Safe Scoring:** On over completion, `scoreCompletedOver` updates matching `Prediction` docs (`status: "pending"`) **first** (`10` exact, `3` adjacent, `0` miss), and inserts into `ScoredOver` **last**. If a crash occurs mid-scoring, retrying only touches remaining `pending` rows. The active leaderboard is aggregated from `scored` predictions for the current `cycle`.

---

## 6. AI Grounding, Moderation & Fallback Architecture

- **Gemini Client (`geminiClient.js`):** Calls `gemini-2.5-flash` with automatic fallback to `gemini-3.5-flash-lite` and `gemini-3.8-flash` on `429`/`404`, per-`(feature, model)` 60 s cooldowns, and `thinkingBudget: 0` for fast Q&A.
- **Commentary (`commentaryBatcher.js`):** Never blocks live ball delivery; batches up to 6 balls per Gemini call **only while WS viewers > 0**, otherwise keeping the deterministic template line.
- **Ask the Match (`askEngine.js`):**
  1. Isolates balls strictly to `match.cycle` and marks `matchStatus: "LIVE - IN PROGRESS"` (omitting previous-cycle results).
  2. Pre-computes deterministic analytics (`powerplay`, `overByOver`, `lastThreeOvers`, `partnerships`, `extremes`, `matchTotals`, `runsNeeded`).
  3. Rejects prompt injections and off-topic questions before calling Gemini (`"I'm Krikbuzz's match assistant..."`), and rejects untracked metrics (`kmph`, `DRS`, `weather`).
  4. Validates every number in Gemini's response against `MATCH_DATA` (`verifyNumbersAgainstFacts`); falls back to deterministic stats or a clear temporary-unavailable notice on failure.
- **Moderation (`moderation.js`):** Runs after the `5 msgs / 10s` rate limit (`429`). Layer 1 normalized profanity/slur filter (`0 ms`) + Layer 2 Gemini classifier → `422 Unprocessable Entity`.

---

## 7. Security Mechanisms & Trade-offs

- **Auth & Roles:** `scrypt` per-user salted password hashes + HS256 JWT; signup always forces `role: "fan"`; `requireRole('admin')` protects `/simulate`.
- **Hardening:** `x-powered-by` disabled, `nosniff` / `X-Frame-Options: DENY` / `Referrer-Policy` / `Permissions-Policy` / `HSTS` headers, `1mb` JSON limit (`413`), string-type checks blocking NoSQL `$ne`/`$gt` objects (`400`), and sliding-window rate limiters on chat (`5/10s`), auth (`30/min`), and ask (`30/min`).
- **Trade-offs:**
  - _6-hour TTL on `balls`:_ Keeps MongoDB Atlas M0 free tier bounded while preserving replay for any realistic match window.
  - _Async batched commentary:_ Saves Gemini quota and guarantees `<1s` score updates, at the cost of AI commentary arriving ~1.5s after the ball.

---

## 8. Scaling Limitations & Path to 100,000 Concurrent Fans

- **Current Production Bottleneck:** Single Render free instance holds all WS sockets in one Node process (memory + event-loop fan-out limit ~5k–15k sockets) and sleeps after 15 minutes idle.
- **Scaling to 100,000 Concurrent Fans:**
  1. **Horizontal WS Gateway Tier:** Run 10–20 stateless WS/API instances behind an L7 load balancer (Cloudflare / ALB) with `REDIS_URL` pointing to a clustered Redis Pub/Sub (sharded channels by `matchId`) so balls publish once and fan out across all nodes.
  2. **Edge / Fan-Out Offload:** For 100k+ read-only viewers, push match snapshots/balls to an edge pub/sub or CDN-backed SSE/WS edge layer (e.g., Cloudflare Durable Objects per match room) so origin Node servers only handle authenticated writes (predictions, chat, Ask).
  3. **Leader Election & Read Replicas:** Keep `SimulatorLease` on MongoDB (or Redis Redlock) so exactly one worker bowls; route `GET /matches` and `GET /balls` to MongoDB read replicas or short-TTL (1 s) Redis cache.
  4. **Async Queues for AI & Scoring:** Offload `commentaryBatcher` and `scoreCompletedOver` to a background worker queue (BullMQ / Redis Streams) so HTTP/WS event loops stay dedicated to low-latency I/O.
