-- A player never gets the same question twice.

-- Every question a player has been given. Kept apart from game_sessions so that
-- "Reset progress" (which deletes game history) does not bring old questions back.
CREATE TABLE user_seen_questions (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id  text NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  session_id   uuid,                       -- round that served it; NULL = from before this table existed
  seen_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, question_id)
);
CREATE INDEX user_seen_questions_question_idx ON user_seen_questions (question_id);

-- Carry over the games already played. An abandoned round only showed the questions up to where it stopped.
INSERT INTO user_seen_questions (user_id, question_id)
SELECT DISTINCT s.user_id, q.id
FROM game_sessions s
CROSS JOIN LATERAL unnest(s.question_ids) WITH ORDINALITY AS served(question_id, n)
JOIN questions q ON q.id = served.question_id
WHERE s.status <> 'abandoned' OR served.n <= s.correct + s.incorrect + s.unanswered + 1;

-- The daily challenge is stored, because the bank can now grow during the day.
CREATE TABLE daily_sets (
  date_key      date PRIMARY KEY,
  question_ids  text[] NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
