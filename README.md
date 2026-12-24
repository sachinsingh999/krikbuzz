<p align="center">
  <img src="./frontend/public/krikbuzz-logo-light.png" alt="Krikbuzz Live" width="320" />
</p>

# Krikbuzz Live

A real-time T20 cricket match centre built with **Node.js + TypeScript + Express + `ws` + PostgreSQL (Neon) + Redis pub/sub** and **React + Vite + Tailwind CSS**.

**Live Deployment:**
- **Frontend (Vercel):** https://krikbuzz-zeta.vercel.app
- **Backend API & WS (Render):** https://krikbuzz-o2na.onrender.com (`GET /api/health` → `{"status":"ok"}`)

> See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram, data model, and scaling trade-offs.

---

## Feature Status

| Area | Status | Notes |
| :--- | :--- | :--- |
| **M1** Auth & RBAC (`fan` / `admin`) | ✅ Done | bcrypt + JWT Bearer, signup forces `fan`, server-side `requireAdmin` |
| **M2** Live feed & T20 scorecard | ✅ Done | Monotonic `seq`, legal-ball overs, runs, wickets, CRR, REQ, Postgres persistence |
| **M3** Realtime WS & replay | ✅ Done | Hot 500-ball ring buffer + Postgres replay + dedupe + serialized-once broadcast |
| **M4** Over predictions & leaderboard | ✅ Done | `FOR SHARE` over-lock, unique constraint, `10`/`3`/`0` scoring, live leaderboard |
| **M4+** Dynamic Cricket Prediction Engine | ✅ Done | Format-aware templates (`T10/T20/ODI/TEST`), personalized 3–5 picks, idempotent settlement, multi-scope leaderboards |
| **M5** Fan chat, rate limit & moderation | ✅ Done | Realtime WS, `5 msgs / 10s` (`429`), deterministic + AI moderation (`422`) |
| **M6** Grounded AI commentary & Ask AI | ✅ Done | Gemini `3.5-flash-lite` ↔ Groq `qwen/qwen3.8-27b` failover; scope filter + `areNumbersGrounded()` verifier |
| **M7** Responsive UI, UX & a11y | ✅ Done | Mobile-first, dual themes (White/Graphite & Crimson), SWR cache, `React.lazy` code splitting |
| **G1** Redis pub/sub multi-instance hub | ✅ Done | Active when `REDIS_URL` is configured (`backend/src/ws/hub.ts`) |
| **G2** AI innings summary (3 highlights) | ✅ Done | Persisted per innings with deterministic fallback |
| **Bonus** Offline PWA scorecard | ✅ Done | `manifest.webmanifest`, `sw.js` (`v3`), `localStorage` fallback snapshot |
| **Bonus** Voice "Ask the match" | ✅ Done | Web Speech API mic + interim transcript + spoken replies |
| **Bonus** Wicket notifications | ⚠️ Partial | Works via Notification API + `sw.js` `showNotification` + toast while tab/PWA is open; closed-tab VAPID Web Push sender not yet added |
| **Extra** Admin Dashboard, Standings, News & Player Profiles | ✅ Done | `/admin`, `/rankings`, `/news`, `/archives`, `/players/:id` |

### Test Logins
- **Fan account:** Register any account via **Sign In → Sign Up** in the app (all new signups receive `role: "fan"`).
- **Admin account (local/self-hosted):** Seeded idempotently by `npm run db:setup` using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env` (see `backend/.env.example`; never commit real credentials).

---

## Architecture

```mermaid
flowchart LR
  Sim["T20 Ball Simulator (2.5s)"] --> Engine["CricketEngine + matchEngine"]
  Engine --> DB["PostgreSQL (Neon)"]
  Engine --> Hub["WebSocket Hub + Hot Ring Buffer (500 balls)"]
  Hub <--> Redis["Redis Pub/Sub (optional G1 multi-instance)"]
  Hub --> Clients["Web / Mobile PWA Clients"]
  Engine -. non-blocking .-> AI["AI Commentary / Summary / Ask AI (Gemini or Groq + Guardrails)"]
  AI --> DB
  AI --> Hub
```

### Structure
- `backend/` — Express API, `ws` hub (+ optional Redis pub/sub), T20 `CricketEngine`, `postMatchEngine`, simulator, AI services, unit & contract tests
- `frontend/` — Mobile-first React 18 + Vite 6 + Tailwind CSS PWA with dual themes (**White & Crimson** / **Graphite & Crimson**)
- `docker-compose.yml` — Optional local PostgreSQL 16 and Redis 7

---

## Required API & WebSocket Contract

| Endpoint | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Exact `{ "status": "ok" }` (`GET /api/health/db` checks Postgres) |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (forces `role: "fan"`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` (Bearer JWT) |
| `GET /api/auth/me` | Bearer | Current authenticated user |
| `GET /api/matches` | Public | Live `demo` match + all archived completed matches |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` strictly after `seq` (`?currentLoop=true` for full active match) |
| `GET /api/matches/:id/stats` | Public | Deterministic scorecard, batting lineup order, bowling maidens, powerplay & overs |
| `GET /api/matches/:id/summaries` | Public | Persisted 3-highlight innings summaries (`G2`) |
| `GET /api/matches/:id/report` | Public | Post-Match Summary, Player of the Match, awards, highlights & historical comparison |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`), locked on first ball, scoped by `loop_count` |
| `GET /api/matches/:id/leaderboard` | Public | Live fan prediction leaderboard (`10` exact, `3` adjacent, `0` opposite) |
| `GET /api/matches/:id/chat` | Public | Recent fan chat messages |
| `POST /api/matches/:id/chat` | Bearer | Rate limit `5 msgs / 10s` (`429`), moderation filter (`422`), live WS broadcast |
| `POST /api/matches/:id/ask` | Bearer | `{ question }` → `{ answer, grounded, refused, source }` |
| `POST /api/matches/:id/simulate` | Admin | Injects a delivery (server-enforced `role === "admin"`) |
| `WS /ws?matchId=<id>&since=<seq>` | Public | JSON frames (`ball` with monotonic `seq`, `commentary`, `chat`, `leaderboard`, `innings_summary`, `match_completed`, `match_reset`) |

---

## Core, Good-to-Have & Bonus Features

- **T20 Rules Engine (`M2`):** Legal vs. extra deliveries, overs as `X.Y` legal balls, strike rotation on `completedRuns`, free-hit activation & dismissal restrictions, bowler 4-over cap & no consecutive overs, maidens, run-outs excluded from bowler wickets, powerplay/middle/death phases, and mid-over chase completion.
- **Post-Match Summary & Awards:** Deterministic Player of the Match impact formula, 7 fair tie-handling awards (hidden if nobody qualifies), single-match figures vs. verified historical comparisons across stored completed matches, `match_completed` WS event, and permanent archived reports (`demo-match-XXX`).
- **Multi-instance Scaling (`G1`):** `backend/src/ws/hub.ts` includes an `ioredis` pub/sub adapter (`krikbuzz:match:*`) with instance origin deduplication. Runs in single-instance mode when `REDIS_URL` is unset; set `REDIS_URL` and launch 2 backend ports to scale horizontally.
- **Bonus Features (`+30 pts`):**
  - **Voice "Ask the match":** Microphone button in `Ask AI` using the Web Speech API (`en-IN`, graceful fallback when unsupported).
  - **Wicket Notifications:** Navbar toggle using the Browser Notification API (fires on live wickets, skips catch-up replay).
  - **PWA Offline Scorecard:** `manifest.webmanifest`, `icon.svg`, `sw.js` service worker, and `localStorage` fallback snapshot so the latest scorecard loads offline.

---

## Quick Start

1. **Optional local Postgres & Redis:**
   ```bash
   docker compose up -d
   ```

2. **Backend:**
   ```bash
   cd backend
   cp .env.example .env   # Set DATABASE_URL (and optionally GEMINI_API_KEY / GROQ_API_KEY / REDIS_URL)
   npm install
   npm run db:setup       # Idempotent schema migration + seeds demo match & admin user
   npm run dev            # Runs on http://localhost:4000
   ```
   > Without `GEMINI_API_KEY` or `GROQ_API_KEY`, commentary, moderation, innings summaries, Ask AI, and post-match summaries gracefully fall back to deterministic rule-based outputs. Add either key to enable live LLM generation.

3. **Frontend:**
   ```bash
   cd frontend
   cp .env.example .env
   npm install
   npm run dev            # Runs on http://localhost:5173 (proxies /api and /ws to :4000)
   ```

4. **Tests & Verification:**
   ```bash
   cd backend
   npm run typecheck
   npm test               # 44 unit tests (CricketEngine, predictions, standings, news, postMatch, admin)
   npm run test:contract  # Live contract + RBAC + chat 429/422 + Ask AI + 50-client WS fan-out test

   cd ../frontend
   npm run typecheck && npm run build
   ```

---

## AI Usage Log

### Runtime AI (in-app features)
- **Providers & automatic failover:** `gemini-3.5-flash-lite` (primary) ↔ Groq `qwen/qwen3.8-27b` (failover, ~400ms), with a 30s cooldown circuit breaker (`backend/src/services/ai.ts`).
- **Live Commentary:** Non-blocking one-line commentary generated strictly from each delivery's JSON facts (`commentary.ts`).
- **Ask the Match:** Answers match-stat questions using `matchStats` JSON only; pre-LLM scope refusal (`isOutOfScopeQuestion`) + post-LLM numeric verifier (`areNumbersGrounded`) prevent hallucinated stats (`askMatch.ts`).
- **Chat Moderation:** Deterministic profanity/slur rules followed by JSON-mode LLM classification (`HTTP 422` when abusive) (`moderation.ts`).
- **Innings & Post-Match Summaries / News:** Structured JSON recaps with deterministic factual fallbacks (`inningsSummary.ts`, `postMatchService.ts`, `newsService.ts`).

### Development AI Disclosure
- Built with AI coding assistance (Antigravity / Gemini) for scaffolding, TypeScript refactoring, debugging deployment/CORS/SW issues, model failover fixes, documentation, and test generation; all logic, contracts, security checks, and live endpoints were verified via automated tests and live checks.

5. **Two-instance Redis Pub/Sub demo (`G1`):**
   ```bash
   # With Redis running and REDIS_URL=redis://localhost:6379 in backend/.env:
   PORT=4000 SIMULATOR_ENABLED=true npm --prefix backend run start
   PORT=4001 SIMULATOR_ENABLED=false npm --prefix backend run start
   ```

---

## Walkthrough Answers

### 1. How does a reconnecting fan get missed balls without gaps or duplicates?
Every delivery is persisted atomically inside a Postgres transaction (`FOR UPDATE` row lock on `matches`) with a strictly increasing integer `seq` that never resets across demo loops. On WebSocket connect (`/ws?matchId=demo&since=<lastSeq>`), the hub puts the client into `replaying` mode:
1. Any live events arriving while replay runs are appended to the client's in-memory `buffer`.
2. Missed balls (`seq > since`) are served from the **500-ball hot ring buffer** in RAM (or Postgres `getBallsSince` if older than 500 balls) and sent in ascending `seq` order.
3. Buffered events are drained sorted by `seq`, and `sendEventToClient` drops any ball with `seq <= client.lastSentSeq`.
4. The client is then promoted to `live` mode.

### 2. How do you stop the AI from inventing stats?
Three deterministic layers keep AI strictly grounded:
1. **Closed-world data & backend math:** All scores, strike rates, economies, maidens, partnerships, awards, and historical comparisons are computed exclusively by TypeScript/SQL from persisted `balls` rows—AI never calculates stats.
2. **Pre-LLM scope refusal:** `Ask AI` intercepts out-of-scope topics (toss, weather, pitch, venue, career stats, future outcomes) before calling an LLM and returns `refused: true`.
3. **Post-LLM numeric verifier:** Both `askMatch.ts` (`areNumbersGrounded`) and `postMatchService.ts` (`areReportNumbersGrounded`) parse every number in the AI's output and verify it exists in the match JSON. Any ungrounded number triggers an automatic fallback to a deterministic factual response.

### 3. What breaks first at 100,000 concurrent fans?
1. **Single-node WebSocket hub & Postgres replay storm:** One Node process can hold ~10–50k sockets depending on memory/OS limits, and thousands of clients reconnecting simultaneously after a blip would saturate the Postgres pool (`max: 10`). *Mitigation:* multiple stateless WS gateway nodes fanned out via **Redis pub/sub** (already implemented in `hub.ts`) + serving hot replays from RAM/Redis Streams instead of Postgres.
2. **Write contention on `matches` & `balls`:** In this app writes are per-match (only 1 ball every 2.5s for `demo`), so fan reads vastly outnumber writes. *Mitigation:* read replicas/CDN caching for `GET /api/matches` and `/stats`, and Redis-backed sliding-window rate limiting + batched leaderboard refreshes when thousands of fans submit chat/predictions at the same over break.
3. **Outbound broadcast CPU:** Serializing JSON per client would burn CPU. *Mitigation:* already mitigated by serializing once per broadcast event; at 100k fans, shard clients across WS gateway pods behind a load balancer.
