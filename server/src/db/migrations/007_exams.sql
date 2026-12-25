-- Exam and subject tests. The list of exams lives in src/shared/exams.ts.

ALTER TABLE questions DROP CONSTRAINT IF EXISTS questions_category_check;
ALTER TABLE questions ADD CONSTRAINT questions_category_check CHECK (category IN
  ('math', 'logic', 'visual', 'memory', 'knowledge', 'word', 'illusion', 'unexpected',
   'science', 'history', 'geography', 'sports', 'technology', 'entertainment', 'nature', 'food', 'exam'));

ALTER TABLE questions
  ADD COLUMN exam_id  text,
  ADD COLUMN section  text,
  ADD CONSTRAINT questions_exam_fields CHECK
    ((category = 'exam') = (exam_id IS NOT NULL) AND (exam_id IS NULL) = (section IS NULL));
CREATE INDEX questions_exam_idx ON questions (exam_id) WHERE exam_id IS NOT NULL;

ALTER TABLE game_sessions DROP CONSTRAINT IF EXISTS game_sessions_mode_check;
ALTER TABLE game_sessions
  ADD COLUMN exam_id text,
  ADD CONSTRAINT game_sessions_mode_check CHECK (mode IN ('classic', 'daily', 'exam')),
  ADD CONSTRAINT game_sessions_exam_id CHECK ((mode = 'exam') = (exam_id IS NOT NULL));
CREATE INDEX game_sessions_exam_idx ON game_sessions (user_id, exam_id, completed_at DESC) WHERE exam_id IS NOT NULL;
