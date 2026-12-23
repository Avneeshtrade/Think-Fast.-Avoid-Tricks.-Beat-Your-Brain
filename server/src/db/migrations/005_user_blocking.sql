-- Admins can block accounts, and can delete an account while keeping its owner from registering again.

ALTER TABLE users ADD COLUMN blocked_at timestamptz;   -- NULL = allowed to sign in

-- Sign-in identities of DELETED accounts that may not come back. Nothing else about the person is kept.
CREATE TABLE blocked_logins (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text NOT NULL,
  google_sub  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX blocked_logins_email_idx ON blocked_logins (lower(email));
CREATE INDEX blocked_logins_google_idx ON blocked_logins (google_sub) WHERE google_sub IS NOT NULL;
