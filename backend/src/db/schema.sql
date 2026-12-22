-- Krikbuzz Live PostgreSQL Schema (Neon-compatible, idempotent)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  team_a TEXT NOT NULL,
  team_b TEXT NOT NULL,
  overs_limit INTEGER NOT NULL DEFAULT 20,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'live', 'completed')),
  innings INTEGER NOT NULL DEFAULT 1,
  runs INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  legal_balls INTEGER NOT NULL DEFAULT 0,
  last_seq INTEGER NOT NULL DEFAULT 0,
  loop_count INTEGER NOT NULL DEFAULT 1,
  inn1_runs INTEGER NOT NULL DEFAULT 0,
  inn1_wickets INTEGER NOT NULL DEFAULT 0,
  inn1_legal_balls INTEGER NOT NULL DEFAULT 0,
  inn2_runs INTEGER NOT NULL DEFAULT 0,
  inn2_wickets INTEGER NOT NULL DEFAULT 0,
  inn2_legal_balls INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe idempotent migration for existing databases
ALTER TABLE matches ADD COLUMN IF NOT EXISTS inn1_runs INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS inn1_wickets INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS inn1_legal_balls INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS inn2_runs INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS inn2_wickets INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS inn2_legal_balls INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS result TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS source_match_id TEXT;

CREATE TABLE IF NOT EXISTS balls (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  loop_count INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  ball_in_over INTEGER NOT NULL CHECK (ball_in_over >= 0),
  legal BOOLEAN NOT NULL DEFAULT TRUE,
  runs_off_bat INTEGER NOT NULL DEFAULT 0 CHECK (runs_off_bat >= 0),
  extras INTEGER NOT NULL DEFAULT 0 CHECK (extras >= 0),
  extra_type TEXT NOT NULL DEFAULT 'none'
    CHECK (extra_type IN ('none', 'wide', 'noball', 'bye', 'legbye')),
  total_runs INTEGER NOT NULL DEFAULT 0 CHECK (total_runs >= 0),
  is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
  wicket_type TEXT,
  batter TEXT NOT NULL,
  bowler TEXT NOT NULL,
  score_runs INTEGER NOT NULL,
  score_wickets INTEGER NOT NULL,
  score_overs TEXT NOT NULL,
  score_run_rate NUMERIC(6, 2) NOT NULL DEFAULT 0,
  commentary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_balls_match_seq
  ON balls (match_id, seq ASC);

CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over
  ON balls (match_id, loop_count, innings, over_number);

CREATE TABLE IF NOT EXISTS predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_count INTEGER NOT NULL DEFAULT 1,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  over_number INTEGER NOT NULL CHECK (over_number >= 1),
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  points_awarded INTEGER,
  scored_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, loop_count, user_id, innings, over_number)
);

-- Safe idempotent migration: scope predictions by loop_count so repeat demo loops stay playable
ALTER TABLE predictions ADD COLUMN IF NOT EXISTS loop_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE predictions DROP CONSTRAINT IF EXISTS predictions_match_id_user_id_innings_over_number_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_predictions_unique_loop
  ON predictions (match_id, loop_count, user_id, innings, over_number);

CREATE INDEX IF NOT EXISTS idx_predictions_lookup
  ON predictions (match_id, loop_count, innings, over_number);

CREATE INDEX IF NOT EXISTS idx_predictions_leaderboard
  ON predictions (match_id, user_id)
  WHERE points_awarded IS NOT NULL;

CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_match_created
  ON chat_messages (match_id, created_at DESC);

CREATE TABLE IF NOT EXISTS innings_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_count INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL CHECK (innings IN (1, 2)),
  summary TEXT NOT NULL,
  highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, loop_count, innings)
);

CREATE TABLE IF NOT EXISTS match_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_count INTEGER NOT NULL DEFAULT 1,
  archive_match_id TEXT,
  report JSONB NOT NULL,
  ai_summary TEXT,
  ai_highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_source TEXT NOT NULL DEFAULT 'deterministic' CHECK (ai_source IN ('ai', 'deterministic')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, loop_count)
);

CREATE INDEX IF NOT EXISTS idx_match_reports_archive
  ON match_reports (archive_match_id)
  WHERE archive_match_id IS NOT NULL;
