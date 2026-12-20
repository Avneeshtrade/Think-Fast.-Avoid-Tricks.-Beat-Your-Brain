-- Admin role + AI-generated question review workflow

ALTER TABLE users
  ADD COLUMN role text NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin'));

ALTER TABLE questions
  ADD COLUMN source          text NOT NULL DEFAULT 'seed' CHECK (source IN ('seed', 'ai', 'manual')),
  ADD COLUMN review_status   text NOT NULL DEFAULT 'approved' CHECK (review_status IN ('pending', 'approved')),
  ADD COLUMN ai_model        text,
  ADD COLUMN created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  -- Set when an admin edits a question, so re-seeding never overwrites their changes.
  ADD COLUMN edited_by_admin boolean NOT NULL DEFAULT false,
  -- Drafts waiting for review can never be served to players.
  ADD CONSTRAINT questions_pending_inactive CHECK (review_status = 'approved' OR NOT is_active);

CREATE INDEX questions_review_idx ON questions (review_status, created_at DESC);
CREATE INDEX questions_category_idx ON questions (category);
