CREATE TABLE passkeys (id TEXT PRIMARY KEY, public_key TEXT NOT NULL, counter INTEGER NOT NULL);
CREATE TABLE web_sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE INDEX session_expiry ON web_sessions(expires);
CREATE TABLE web_challenges (token TEXT PRIMARY KEY, challenge TEXT NOT NULL, mode TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX challenge_expiry ON web_challenges(expires);
