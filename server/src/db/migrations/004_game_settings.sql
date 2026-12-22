-- Round timing that admins change from the Admin page (no redeploy needed).
-- Until an admin saves it, QUESTION_SECONDS and MEMORIZE_SECONDS from the environment apply.
CREATE TABLE game_settings (
  id                boolean PRIMARY KEY DEFAULT true CHECK (id),   -- exactly one row
  question_seconds  double precision NOT NULL CHECK (question_seconds BETWEEN 3 AND 120),
  memorize_seconds  double precision NOT NULL CHECK (memorize_seconds BETWEEN 1 AND 30),
  updated_by        uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- Each round keeps the time it started with, so a change never affects games in progress.
ALTER TABLE game_sessions ADD COLUMN question_seconds double precision;
