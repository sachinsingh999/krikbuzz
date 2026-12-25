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

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  team_a TEXT NOT NULL,
  team_b TEXT NOT NULL,
  overs_limit INTEGER NOT NULL DEFAULT 20,
  status TEXT NOT NULL DEFAULT 'upcoming'
    CHECK (status IN ('upcoming', 'scheduled', 'live', 'paused', 'innings_break', 'completed', 'abandoned', 'cancelled')),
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
  view_count INTEGER NOT NULL DEFAULT 0,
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
ALTER TABLE matches ADD COLUMN IF NOT EXISTS match_cycle_id TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS venue TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS toss_winner TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS toss_decision TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS toss_summary TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS format TEXT NOT NULL DEFAULT 'T20';
ALTER TABLE matches ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS status_reason TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS simulation_mode TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE matches ADD COLUMN IF NOT EXISTS simulation_interval_ms INTEGER NOT NULL DEFAULT 2500;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS fixture_scheduling_mode TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE matches ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'matches_fixture_scheduling_mode_check') THEN
    ALTER TABLE matches ADD CONSTRAINT matches_fixture_scheduling_mode_check
      CHECK (fixture_scheduling_mode IN ('auto', 'manual'));
  END IF;
END $$;

-- Expand status CHECK constraint safely on existing databases
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'matches_status_check') THEN
    ALTER TABLE matches DROP CONSTRAINT matches_status_check;
  END IF;
  ALTER TABLE matches ADD CONSTRAINT matches_status_check
    CHECK (status IN ('upcoming', 'scheduled', 'live', 'paused', 'innings_break', 'completed', 'abandoned', 'cancelled'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'matches_simulation_mode_check') THEN
    ALTER TABLE matches ADD CONSTRAINT matches_simulation_mode_check
      CHECK (simulation_mode IN ('auto', 'manual'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS upcoming_fixtures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id TEXT NOT NULL DEFAULT 'demo',
  position INTEGER NOT NULL,
  team_a TEXT NOT NULL,
  team_b TEXT NOT NULL,
  venue TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'T20',
  overs_limit INTEGER NOT NULL DEFAULT 20,
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  toss_winner TEXT,
  toss_decision TEXT,
  team_a_captain TEXT,
  team_b_captain TEXT,
  team_a_xi JSONB,
  team_b_xi JSONB,
  team_a_bowlers JSONB,
  team_b_bowlers JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, position)
);

ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS format TEXT NOT NULL DEFAULT 'T20';
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS overs_limit INTEGER NOT NULL DEFAULT 20;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'scheduled';
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS toss_winner TEXT;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS toss_decision TEXT;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS team_a_captain TEXT;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS team_b_captain TEXT;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS team_a_xi JSONB;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS team_b_xi JSONB;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS team_a_bowlers JSONB;
ALTER TABLE upcoming_fixtures ADD COLUMN IF NOT EXISTS team_b_bowlers JSONB;

CREATE TABLE IF NOT EXISTS teams_config (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  membership TEXT NOT NULL DEFAULT 'full' CHECK (membership IN ('full', 'associate')),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  logo_url TEXT,
  colors JSONB NOT NULL DEFAULT '{}'::jsonb,
  captain TEXT NOT NULL,
  wicketkeeper TEXT NOT NULL,
  home_venues JSONB NOT NULL DEFAULT '[]'::jsonb,
  players JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE teams_config ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
  ON admin_audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS news_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT NOT NULL UNIQUE,
  headline TEXT NOT NULL,
  summary TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('batting', 'bowling', 'team', 'record', 'report')),
  milestone_type TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 1 CHECK (priority BETWEEN 1 AND 4),
  match_id TEXT NOT NULL,
  archive_match_id TEXT,
  match_cycle_id TEXT,
  loop_count INTEGER NOT NULL DEFAULT 1,
  trigger_seq INTEGER,
  player_name TEXT,
  team_code TEXT,
  opponent_code TEXT,
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  source TEXT NOT NULL DEFAULT 'template' CHECK (source IN ('ai', 'template')),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_news_published
  ON news_articles (published_at DESC);

CREATE INDEX IF NOT EXISTS idx_news_category_published
  ON news_articles (category, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_news_priority_published
  ON news_articles (priority DESC, published_at DESC);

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
  loop_count INTEGER NOT NULL DEFAULT 1,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS loop_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS is_reported BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS report_reason TEXT;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS reported_by UUID;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS reported_at TIMESTAMPTZ;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS moderated_by UUID;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_chat_match_created
  ON chat_messages (match_id, loop_count, created_at DESC);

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

CREATE TABLE IF NOT EXISTS seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS team_standings (
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  team_code TEXT NOT NULL,
  played INTEGER NOT NULL DEFAULT 0,
  won INTEGER NOT NULL DEFAULT 0,
  lost INTEGER NOT NULL DEFAULT 0,
  tied INTEGER NOT NULL DEFAULT 0,
  no_result INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  runs_for INTEGER NOT NULL DEFAULT 0,
  legal_balls_for INTEGER NOT NULL DEFAULT 0,
  runs_against INTEGER NOT NULL DEFAULT 0,
  legal_balls_against INTEGER NOT NULL DEFAULT 0,
  nrr NUMERIC(8, 3) NOT NULL DEFAULT 0,
  win_pct NUMERIC(6, 2) NOT NULL DEFAULT 0,
  last_five JSONB NOT NULL DEFAULT '[]'::jsonb,
  streak_type TEXT NOT NULL DEFAULT '',
  streak_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (season_id, team_code)
);

CREATE TABLE IF NOT EXISTS standings_match_ledger (
  match_key TEXT PRIMARY KEY,
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  team_a TEXT NOT NULL,
  team_b TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('team_a', 'team_b', 'tie', 'no_result')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS standings_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  team_code TEXT NOT NULL,
  points_delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- DYNAMIC CRICKET PREDICTION ENGINE (Additive, preserves legacy `predictions`)
-- ============================================================

CREATE TABLE IF NOT EXISTS prediction_templates (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('over', 'player', 'team', 'milestone', 'match')),
  title TEXT NOT NULL,
  prompt_template TEXT NOT NULL,
  settlement_rule TEXT NOT NULL,
  base_difficulty TEXT NOT NULL CHECK (base_difficulty IN ('easy', 'medium', 'hard', 'expert')),
  base_points INTEGER NOT NULL CHECK (base_points IN (10, 20, 30, 50)),
  supported_formats JSONB NOT NULL DEFAULT '["T10","T20","ODI","TEST"]'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dynamic_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT NOT NULL UNIQUE,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_count INTEGER NOT NULL DEFAULT 1,
  innings INTEGER NOT NULL DEFAULT 1 CHECK (innings IN (1, 2)),
  template_id TEXT NOT NULL REFERENCES prediction_templates(id) ON DELETE RESTRICT,
  category TEXT NOT NULL CHECK (category IN ('over', 'player', 'team', 'milestone', 'match')),
  format TEXT NOT NULL DEFAULT 'T20',
  question_text TEXT NOT NULL,
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  settlement_rule JSONB NOT NULL DEFAULT '{}'::jsonb,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard', 'expert')),
  reward_points INTEGER NOT NULL CHECK (reward_points IN (10, 20, 30, 50)),
  player_name TEXT,
  team_code TEXT,
  opponent_code TEXT,
  event_ref TEXT,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('created', 'open', 'locked', 'settled', 'void', 'cancelled')),
  opens_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locks_at TIMESTAMPTZ,
  lock_over INTEGER,
  lock_innings INTEGER,
  settled_at TIMESTAMPTZ,
  winning_option_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dyn_pred_match_status
  ON dynamic_predictions (match_id, loop_count, status);

CREATE INDEX IF NOT EXISTS idx_dyn_pred_category
  ON dynamic_predictions (match_id, loop_count, category, status);

CREATE TABLE IF NOT EXISTS prediction_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prediction_id UUID NOT NULL REFERENCES dynamic_predictions(id) ON DELETE CASCADE,
  option_key TEXT NOT NULL,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (prediction_id, option_key)
);

CREATE TABLE IF NOT EXISTS user_prediction_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_count INTEGER NOT NULL DEFAULT 1,
  prediction_id UUID NOT NULL REFERENCES dynamic_predictions(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, prediction_id)
);

CREATE INDEX IF NOT EXISTS idx_user_pred_assign_lookup
  ON user_prediction_assignments (user_id, match_id, loop_count);

CREATE TABLE IF NOT EXISTS user_predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prediction_id UUID NOT NULL REFERENCES dynamic_predictions(id) ON DELETE CASCADE,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_count INTEGER NOT NULL DEFAULT 1,
  selected_option_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'won', 'lost', 'void', 'cancelled')),
  points_awarded INTEGER NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at TIMESTAMPTZ,
  UNIQUE (user_id, prediction_id)
);

CREATE INDEX IF NOT EXISTS idx_user_predictions_match
  ON user_predictions (match_id, loop_count, user_id);

CREATE INDEX IF NOT EXISTS idx_user_predictions_settled_at
  ON user_predictions (settled_at DESC)
  WHERE settled_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS prediction_results (
  prediction_id UUID PRIMARY KEY REFERENCES dynamic_predictions(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL CHECK (outcome IN ('settled', 'void', 'cancelled')),
  winning_option_key TEXT,
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  detail TEXT NOT NULL,
  settled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prediction_points_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  prediction_id UUID NOT NULL REFERENCES dynamic_predictions(id) ON DELETE CASCADE,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  loop_count INTEGER NOT NULL DEFAULT 1,
  points_delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, prediction_id)
);

CREATE INDEX IF NOT EXISTS idx_pred_ledger_user_time
  ON prediction_points_ledger (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pred_ledger_time
  ON prediction_points_ledger (created_at DESC);

CREATE TABLE IF NOT EXISTS user_prediction_stats (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  total_points INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  incorrect_count INTEGER NOT NULL DEFAULT 0,
  void_count INTEGER NOT NULL DEFAULT 0,
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
