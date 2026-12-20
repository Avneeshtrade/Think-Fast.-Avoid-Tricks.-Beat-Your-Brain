-- CrazyGames account integration + guest play.

-- CrazyGames accounts are identified only by their CrazyGames userId (no email, no password).
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN crazygames_user_id text UNIQUE;
ALTER TABLE users DROP CONSTRAINT users_has_login;
ALTER TABLE users ADD CONSTRAINT users_has_login
  CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL OR crazygames_user_id IS NOT NULL);

-- Guests (not logged in) can play: their rounds are stored without a user.
-- Whoever holds the (random, unguessable) session id may answer and finish that round.
ALTER TABLE game_sessions ALTER COLUMN user_id DROP NOT NULL;
CREATE INDEX game_sessions_guest_idx ON game_sessions (started_at) WHERE user_id IS NULL;
