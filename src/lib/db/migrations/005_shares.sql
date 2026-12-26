-- Migration 005: share cards under an answer (WhatsApp, Instagram...). The app only opens the page
-- or chat; the user presses send. opened_at = last time the user opened it, not proof it was sent.
CREATE TABLE shares (
  id          INTEGER PRIMARY KEY,
  message_id  INTEGER NOT NULL REFERENCES messages(id),
  platform    TEXT NOT NULL,
  kind        TEXT,
  person      TEXT,
  phone       TEXT,
  text        TEXT NOT NULL,
  files_json  TEXT NOT NULL CHECK (json_valid(files_json)),
  opened_at   TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_shares_message ON shares(message_id);
