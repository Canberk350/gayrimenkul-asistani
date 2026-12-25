-- Migration 003: more than one chat per day ("Yeni sohbet"), chat titles, chosen effort, and
-- a small settings table for the model picker. Rebuilds sessions without UNIQUE(day);
-- src/lib/db/index.ts turns foreign keys off around migrations, as SQLite requires for this.
CREATE TABLE sessions_new (
  id                INTEGER PRIMARY KEY,
  day               TEXT NOT NULL,                                  -- local day it was opened
  title             TEXT,                                           -- from the first question
  active_listing_id INTEGER REFERENCES listings(id),
  state_json        TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(state_json)),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
INSERT INTO sessions_new (id, day, active_listing_id, state_json, created_at, updated_at)
  SELECT id, day, active_listing_id, state_json, created_at,
         COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.session_id = sessions.id), created_at)
  FROM sessions;
DROP TABLE sessions;
ALTER TABLE sessions_new RENAME TO sessions;
CREATE INDEX idx_sessions_day ON sessions(day, id);
CREATE INDEX idx_sessions_updated ON sessions(updated_at);

UPDATE sessions SET title = (
  SELECT substr(content, 1, 80) FROM messages m
  WHERE m.session_id = sessions.id AND m.role = 'user' ORDER BY m.id LIMIT 1
);

ALTER TABLE messages ADD COLUMN effort TEXT;

CREATE TABLE app_settings (
  key         TEXT PRIMARY KEY,
  value_json  TEXT NOT NULL CHECK (json_valid(value_json)),
  updated_at  TEXT NOT NULL
);
