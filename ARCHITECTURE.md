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

## 2. Data Model (MongoDB + Mongoose)

| Collection          | Purpose                         | Key Fields & Indexes                                                                                                                                                                                                             |
| ------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`             | Fan & admin accounts            | `email` (unique), `name`, `passwordHash` (`scrypt`), `role` (`fan` \| `admin`)                                                                                                                                                   |
| `matches`           | Live match state & atomic lock  | `_id` (`demo`), `cycle`, `currentInnings`, `latestSeq` (monotonic across cycles), `openPrediction: { cycle, innings, over, locked }`                                                                                             |
| `balls`             | Ball-by-ball deliveries         | `matchId`, `cycle`, `seq`, `innings`, `over`, `displayOver`, `runsBat`, `extrasType`, `isLegal`, `isWicket`, `commentary`, `createdAt`. **Unique:** `(matchId, seq)`. **TTL:** `createdAt` expires after **6 hours** (`21600s`). |
| `predictions`       | Fan over predictions            | `matchId`, `cycle`, `userId`, `innings`, `over`, `bucket` (`0-5`\|`6-10`\|`11+`), `status` (`pending`\|`scored`), `pointsAwarded`. **Unique:** `(matchId, cycle, userId, innings, over)`.                                        |
| `scored_overs`      | Idempotent scoring ledger       | `matchId`, `cycle`, `innings`, `over`, `actualRuns`, `actualBucket`. **Unique:** `(matchId, cycle, innings, over)`. Written **last** after updating `pending` predictions.                                                       |
| `chat_messages`     | Fan chat history                | `matchId`, `userId`, `userName`, `userRole`, `text`, `createdAt`. Indexed `(matchId, createdAt: -1)`.                                                                                                                            |
| `innings_summaries` | 3-highlight AI summaries        | `matchId`, `cycle`, `innings`, `headline`, `highlights[3]`, `source`. **Unique:** `(matchId, cycle, innings)`.                                                                                                                   |
| `simulator_leases`  | Multi-instance leader lock (G1) | `_id` (`demo`), `ownerId`, `leaseUntil` (`10s` TTL atomic `findOneAndUpdate`).                                                                                                                                                   |

---

## 3. Key Design Decisions & Trade-offs

1. **Monotonic `seq` Across Infinite Demo Cycles (`Ball` + `Match`):**
   - _Choice:_ When `demo` completes Innings 2 and loops to a new match, `match.cycle` increments (`1 -> 2`) while `match.latestSeq` never resets.
   - _Trade-off:_ Slightly larger `seq` numbers over time, but guarantees every connected or reconnecting `/ws?since=<seq>` client sees strictly increasing sequences without collisions or missed balls across loop boundaries. A 6-hour MongoDB TTL index bounds `balls` storage automatically.

2. **Buffer-During-Replay WebSocket Hub (`/ws`):**
   - _Choice:_ Without `since`, `/ws` streams live balls only (the frontend fetches `latestSeq` from REST first). With `?since=<seq>`, `/ws` buffers incoming live events while querying MongoDB for `seq > since`, then flushes buffered events strictly newer than the last replayed `seq`.
   - _Trade-off:_ Small per-connection memory buffer during the brief replay window in exchange for zero dropped and zero duplicated deliveries.

3. **Atomic Over Locking & Crash-Safe Prediction Scoring:**
   - _Choice:_ `Match.openPrediction.locked` is atomically set `true` _before_ ball 1 of that over is bowled, and `POST /predictions` only accepts the currently open `(cycle, innings, over)`. When an over finishes, `Prediction` rows (`status: "pending"`) are updated _first_, and `ScoredOver` is inserted _last_.
   - _Trade-off:_ Fans can predict only the next open over (not arbitrary future overs), eliminating race conditions on ball 1 and making mid-scoring crash retries idempotent.

4. **Non-Blocking Batched AI & Guardrails:**
   - _Choice:_ Balls broadcast over `/ws` immediately with template commentary; Gemini commentary runs asynchronously in batches of up to 6 balls **only while viewers > 0**, with per-feature `429` cooldowns so Ask and moderation keep working. `POST /ask` answers common stat queries directly from DB code first and validates any Gemini-returned numbers against the facts snapshot.
   - _Trade-off:_ Commentary upgrades from template to AI 1–2s after delivery rather than delaying the live score, preserving sub-second realtime delivery.

5. **Single-Origin Default + Optional Multi-Instance Scale-out (G1):**
   - _Choice:_ Express serves API, `/ws`, and `client/dist` on one origin by default with in-memory `EventBus` and rate limiter. Setting `REDIS_URL` switches both to Redis Pub/Sub and Redis sorted-set rate limiting, paired with `SimulatorLease` leader election.
   - _Trade-off:_ Zero external dependencies for local/single-instance runs while remaining horizontally scalable across 2+ instances.
