# Krikbuzz Live — Architecture

This document describes the system architecture, data model, real-time delivery flow, AI guardrails, and engineering trade-offs behind **Krikbuzz Live**.

---

## 1. System Diagram

```mermaid
flowchart TB
  subgraph Client["Web / Mobile PWA (Vercel)"]
    UI["React 18 + Vite 6 + Tailwind"]
    Cache["SWR Cache (RAM + localStorage) + Code Splitting"]
    SW["Service Worker v3 (Offline Scorecard + Push Handler)"]
    UI --- Cache
    UI --- SW
  end

  subgraph Server["Backend API & WS Hub (Render / Node 22)"]
    API["Express REST API (/api/*)"]
    Auth["JWT Auth + RBAC (fan / admin)"]
    Sim["T20 Ball Simulator (auto/manual, <= 3s)"]
    Engine["CricketEngine + matchEngine"]
    Hub["WebSocket Hub (/ws) + 500-ball Hot Ring Buffer"]
    AI["AI Service (Gemini 3.5 Flash-Lite <-> Groq Qwen 3.8 27B)"]
    Guards["Deterministic Guardrails (Scope Filter + Number Verifier)"]

    API --> Auth
    Sim --> Engine
    API --> Engine
    Engine --> Hub
    Engine -. async non-blocking .-> AI
    AI --> Guards
    Guards --> Hub
  end

  subgraph Data["Persistence & Scaling"]
    PG["PostgreSQL (Neon Serverless)"]
    Redis["Redis Pub/Sub (optional G1 multi-instance)"]
  end

  UI -- "HTTPS REST" --> API
  UI <-- "WSS /ws?matchId=demo&since=seq" --> Hub
  Engine -- "ACID Tx (FOR UPDATE)" --> PG
  API --> PG
  Hub <-- "krikbuzz:match:*" --> Redis
```

---

## 2. Core Data Flow

### A. Live Delivery & Monotonic Sequencing
1. `simulator.ts` (or admin `POST /api/matches/:id/simulate`) generates a rule-valid T20 delivery via `cricketEngine.ts`.
2. `matchEngine.recordBall()` opens a PostgreSQL transaction and locks the match row (`SELECT ... FROM matches WHERE id = $1 FOR UPDATE`).
3. It increments `last_seq` monotonically across all match cycles, updates score/wickets/legal balls/innings state, and inserts the row into `balls` atomically.
4. Immediately after commit, the ball is broadcast over WebSocket (`type: "ball"`). **AI commentary never blocks the live ball fan-out.**
5. Asynchronous post-commit hooks generate AI commentary, detect news milestones, evaluate dynamic predictions, score completed overs, generate 3-highlight innings summaries, and finalize post-match reports + team standings in idempotent transactions.

### B. Gap-Free Reconnect Replay
Clients persist `lastSeq` in `localStorage` and reconnect to `/ws?matchId=demo&since=<lastSeq>`.
1. New socket enters `replaying` mode; any live events arriving during replay are appended to `client.buffer`.
2. Missed deliveries (`seq > since`) are fetched from the **500-ball in-memory ring buffer** (falling back to PostgreSQL `balls` if older).
3. Missed balls are flushed in ascending `seq` order, then `client.buffer` is drained while dropping duplicates (`event.seq <= client.lastSentSeq`).
4. Socket transitions to `live` mode with zero missed or duplicated deliveries.

### C. AI Pipeline & Hallucination Guardrails
- **Primary + Failover:** `backend/src/services/ai.ts` uses `gemini-3.5-flash-lite` and automatically fails over to Groq `qwen/qwen3.8-27b` (~400ms latency) with a **30-second cooldown circuit breaker** whenever a provider errors or times out.
- **No fabricated math:** All scores, strike rates, economies, NRR, awards, partnerships, and historical comparisons are computed strictly in TypeScript/SQL.
- **Ask the Match (`askMatch.ts`):**
  1. `isOutOfScopeQuestion()` refuses weather, toss, venue, career stats, and predictions before calling the LLM.
  2. `areNumbersGrounded()` validates every numeric token in the LLM output against the exact match JSON snapshot.
  3. Any ungrounded response falls back cleanly to a deterministic factual answer or refusal.
- **Chat Moderation (`moderation.ts`):** Fast deterministic profanity/slur/threat filter runs first, followed by AI classification (`HTTP 422` when blocked), after a `5 msgs / 10s` per-user rate limit (`HTTP 429`).

---

## 3. Data Model (PostgreSQL / Neon)

| Table | Purpose | Key Constraints / Notes |
| :--- | :--- | :--- |
| `users` | Registered fan & admin accounts | `UNIQUE(email)`, bcrypt `password_hash`, `role IN ('fan','admin')` |
| `matches` | Live `demo` row + archived completed matches (`demo-match-XXX`) | Tracks `status` (`scheduled/live/paused/innings_break/completed/abandoned/cancelled`), `loop_count`, `last_seq`, `innings`, `legal_balls`, team scores |
| `balls` | Append-only ball-by-ball event log | `UNIQUE(match_id, seq)` — permanent history across all cycles |
| `predictions` | Classic over-bucket predictions (`0-5`, `6-10`, `11+`) | `UNIQUE(match_id, loop_count, user_id, innings, over_number)` |
| `prediction_templates` | Reusable format-aware question templates | Supports `T10`, `T20`, `ODI`, `TEST` |
| `dynamic_predictions` | Generated match-context prediction questions | Server-side open/lock/settle lifecycle |
| `prediction_options` | Mutually exclusive answer choices per question | FK to `dynamic_predictions` |
| `user_prediction_assignments` | Stable personalized 3–5 picks per user | Deterministic FNV-1a assignment |
| `user_predictions` | User submissions for dynamic predictions | Unique per `(prediction_id, user_id)` |
| `prediction_results` | Verified settlement results from ball data | Idempotent settlement |
| `prediction_points_ledger` | Immutable virtual points audit trail | Prevents double awarding |
| `user_prediction_stats` | Aggregated accuracy, points & streaks | Excludes voided predictions |
| `chat_messages` | Per-match realtime fan chat | Scoped by `loop_count`; moderation fields (`is_hidden`, `is_reported`) |
| `innings_summaries` | Persisted 3-highlight innings recaps (`G2`) | `UNIQUE(match_id, loop_count, innings)` |
| `match_reports` | Post-match awards, POTM & historical records | Archived alongside `demo-match-XXX` |
| `news_articles` | Auto-published milestone, record & report articles | Deduplicated via `event_key` |
| `seasons` / `team_standings` / `standings_match_ledger` | Dynamic points table, cumulative NRR & form | Idempotent ledger prevents double counting |
| `standings_corrections` | Audited admin points adjustments | Requires reason + `admin_id` |
| `upcoming_fixtures` | Balanced round-robin queue of upcoming fixtures | Editable/reorderable by admins |
| `team_overrides` | Admin team & squad overrides (incl. player `imageUrl`) | Loaded on boot |
| `admin_audit_logs` | Immutable log of administrative actions | `admin_id`, action, target, details, timestamp |

---

## 4. Key Trade-Offs & Decisions

| Decision | Benefit | Trade-Off |
| :--- | :--- | :--- |
| **PostgreSQL single source of truth + RAM ring buffer** | Strong ACID consistency for `seq`, over-locks, and idempotent settlement; fast reconnects without hitting DB for recent balls. | Hot buffer is per-instance unless paired with Redis Streams at very large scale. |
| **Serialize WS payload once per event** | Eliminates repeated `JSON.stringify` CPU cost when fanning out to 50–10,000+ sockets. | Single Node process still caps around ~10–50k open sockets. |
| **Non-blocking async AI with deterministic fallbacks** | Live ball latency stays unaffected by LLM spikes/rate limits; app stays 100% usable even without AI keys. | Commentary arrives slightly after the ball frame (~400ms–1.5s) as a `type: "commentary"` patch. |
| **In-memory + `localStorage` SWR cache + `React.lazy` chunks** | ~3× smaller initial JS bundle (`176 kB` core vs `544 kB`), instant tab/page re-visits, smoother UX over slow links. | Requires explicit cache invalidation on WS events (`match_started`, `standings_updated`, `news_created`). |
| **Client-side Notification API + SW `push` handler (no VAPID server yet)** | Zero extra keys/infra; works reliably when tab or installed PWA is open/backgrounded. | Fully closed browser tabs do not receive background pushes without adding `web-push` + VAPID keys. |
| **Render free tier + Neon serverless Postgres** | Zero-cost live public deployment with real Postgres persistence. | Render free tier sleeps after ~15 min idle (~30–50s cold start on first wake request). |

---

## 5. What Breaks First at 100,000 Concurrent Fans?

1. **Single-node WebSocket hub & OS file descriptors:** Mitigated by deploying multiple stateless WS gateway nodes behind a load balancer connected via **Redis pub/sub** (already implemented in `backend/src/ws/hub.ts` via `REDIS_URL`).
2. **Reconnect replay storm hitting Postgres (`pool max: 10`):** A brief network drop causes thousands of simultaneous `?since=` queries. Mitigate with Redis Streams / shared hot cache for replays + PgBouncer + Postgres read replicas.
3. **Hot-path HTTP reads & rate limiting:** At 100k fans, `/api/matches` and `/api/matches/:id/stats` should sit behind a CDN/edge cache with short TTLs (`1–3s`), and the in-memory chat rate limiter (`rateLimit.ts`) should move to Redis sliding-window counters so limits stay global across instances.
4. **Broadcast fan-out CPU:** Already mitigated per-node by single serialization (`broadcastLocal`); shard sockets horizontally across gateway pods and batch leaderboard broadcasts during peak over-end bursts.
