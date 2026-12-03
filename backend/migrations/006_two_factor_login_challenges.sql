CREATE TABLE IF NOT EXISTS auth_login_challenges (
  challenge_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remember_me BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_login_challenges_expires_at
  ON auth_login_challenges(expires_at);
