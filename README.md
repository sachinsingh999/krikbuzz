# Krikbuzz Live

Real-time cricket match centre with AI commentary, predictions, leaderboard, fan chat, and grounded match Q&A.

## Structure

- `backend/` — Node.js + TypeScript + Express + `ws` API and WebSocket hub
- `frontend/` — React + Vite + TypeScript + Tailwind CSS mobile-first client
- `docker-compose.yml` — PostgreSQL 16 and Redis 7 for local development

## Quick Start

1. Start Postgres and Redis (optional while scaffolding):
   ```bash
   docker compose up -d
   ```

2. Backend:
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm run dev
   ```
   - Health check: `GET http://localhost:4000/api/health`
   - WebSocket: `ws://localhost:4000/ws?matchId=demo&since=0`

3. Frontend:
   ```bash
   cd frontend
   cp .env.example .env
   npm install
   npm run dev
   ```
   - Opens on `http://localhost:5173` (proxies `/api` and `/ws` to `http://localhost:4000`).
