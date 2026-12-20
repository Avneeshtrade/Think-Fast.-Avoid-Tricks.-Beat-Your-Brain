-- Don't Trust Your Brain — initial schema
-- gen_random_uuid() is built into PostgreSQL 13+.

-- ---------------------------------------------------------------------------
-- Users & authentication
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text NOT NULL CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  display_name   text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 30),
  password_hash  text,                       -- NULL for Google-only accounts
  google_sub     text UNIQUE,                -- Google account id ("sub" claim)
  avatar_url     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  last_login_at  timestamptz,
  CONSTRAINT users_has_login CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL)
);
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));

-- Refresh tokens are stored hashed and rotated on every use.
CREATE TABLE refresh_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   text NOT NULL UNIQUE,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  replaced_by  uuid REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

-- ---------------------------------------------------------------------------
-- Player profile
-- ---------------------------------------------------------------------------
CREATE TABLE user_settings (
  user_id             uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sound_enabled       boolean NOT NULL DEFAULT true,
  music_enabled       boolean NOT NULL DEFAULT false,
  animations_enabled  boolean NOT NULL DEFAULT true,
  difficulty          text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_stats (
  user_id                 uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  games_played            integer NOT NULL DEFAULT 0 CHECK (games_played >= 0),
  highest_score           integer NOT NULL DEFAULT 0 CHECK (highest_score >= 0),
  total_correct           integer NOT NULL DEFAULT 0 CHECK (total_correct >= 0),
  total_answered          integer NOT NULL DEFAULT 0 CHECK (total_answered >= 0),
  total_questions_played  integer NOT NULL DEFAULT 0 CHECK (total_questions_played >= 0),
  best_streak             integer NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  consecutive_wins        integer NOT NULL DEFAULT 0 CHECK (consecutive_wins >= 0),
  total_achievements      integer NOT NULL DEFAULT 0 CHECK (total_achievements >= 0),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_stats_highest_score_idx ON user_stats (highest_score DESC);

CREATE TABLE user_achievements (
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id  text NOT NULL CHECK (achievement_id IN
                    ('first_game', 'perfect_score', 'speed_master', 'brain_champion',
                     'three_wins', 'hundred_questions', 'daily_devotee')),
  unlocked_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, achievement_id)
);

CREATE TABLE daily_challenges (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date_key    date NOT NULL,
  completed   boolean NOT NULL DEFAULT true,
  best_score  integer NOT NULL DEFAULT 0 CHECK (best_score >= 0),
  last_score  integer NOT NULL DEFAULT 0 CHECK (last_score >= 0),
  attempts    integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, date_key)
);
CREATE INDEX daily_challenges_leaderboard_idx ON daily_challenges (date_key, best_score DESC);

-- ---------------------------------------------------------------------------
-- Question bank
-- ---------------------------------------------------------------------------
CREATE TABLE questions (
  id              text PRIMARY KEY,
  category        text NOT NULL CHECK (category IN
                    ('math', 'logic', 'visual', 'memory', 'knowledge', 'word', 'illusion', 'unexpected')),
  difficulty      text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  text            text NOT NULL CHECK (char_length(text) > 0),
  options         jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4),
  correct_answer  text NOT NULL,
  explanation     text NOT NULL CHECK (char_length(explanation) > 0),
  visual          jsonb,
  memorize        jsonb,
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- The answer key must be one of the four options.
  CONSTRAINT questions_answer_in_options CHECK (options ? correct_answer)
);
CREATE INDEX questions_active_difficulty_idx ON questions (difficulty) WHERE is_active;

-- ---------------------------------------------------------------------------
-- Games: one session per round, one row per answered question
-- ---------------------------------------------------------------------------
CREATE TABLE game_sessions (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode                 text NOT NULL CHECK (mode IN ('classic', 'daily')),
  difficulty           text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  date_key             date,
  question_ids         text[] NOT NULL,
  served_options       jsonb NOT NULL,          -- options in the order shown to the player
  status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  score                integer NOT NULL DEFAULT 0,
  streak               integer NOT NULL DEFAULT 0,
  highest_streak       integer NOT NULL DEFAULT 0,
  correct              integer NOT NULL DEFAULT 0,
  incorrect            integer NOT NULL DEFAULT 0,
  unanswered           integer NOT NULL DEFAULT 0,
  accuracy             integer,
  average_response_ms  integer,
  started_at           timestamptz NOT NULL DEFAULT now(),
  completed_at         timestamptz,
  CONSTRAINT game_sessions_daily_date CHECK (mode <> 'daily' OR date_key IS NOT NULL)
);
CREATE INDEX game_sessions_user_idx ON game_sessions (user_id, started_at DESC);
CREATE INDEX game_sessions_completed_score_idx ON game_sessions (score DESC) WHERE status = 'completed';

CREATE TABLE game_answers (
  session_id        uuid NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  position          smallint NOT NULL CHECK (position >= 0),
  question_id       text NOT NULL REFERENCES questions(id),
  selected          text,                       -- NULL = timed out
  is_correct        boolean NOT NULL,
  response_time_ms  integer CHECK (response_time_ms IS NULL OR response_time_ms >= 0),
  points_awarded    integer NOT NULL DEFAULT 0,
  bonus_points      integer NOT NULL DEFAULT 0,
  answered_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, position)
);
CREATE INDEX game_answers_question_idx ON game_answers (question_id);
