-- Proposed schema (Phase 0). Not applied anywhere yet; Phase 1 turns it into the first migration.
-- Per connection: PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA recursive_triggers = ON;
-- (without recursive_triggers, INSERT OR REPLACE silently bypasses the no_delete triggers)
-- Timestamps are UTC ISO-8601 text. "day" columns are the local (Europe/Istanbul) date, written by the app.

CREATE TABLE listings (
  id            INTEGER PRIMARY KEY,
  title         TEXT NOT NULL,
  location      TEXT,
  price         INTEGER CHECK (price IS NULL OR price >= 0),        -- whole currency units
  currency      TEXT NOT NULL DEFAULT 'TRY',
  gross_m2      INTEGER CHECK (gross_m2 IS NULL OR gross_m2 > 0),
  net_m2        INTEGER CHECK (net_m2 IS NULL OR net_m2 > 0),
  rooms         TEXT,                                               -- '3+1'
  deal_type     TEXT CHECK (deal_type IN ('sale','rent')),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed','archived')),
  folder_path   TEXT UNIQUE,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  id                INTEGER PRIMARY KEY,
  day               TEXT NOT NULL UNIQUE,                           -- one session per local day
  active_listing_id INTEGER REFERENCES listings(id),
  state_json        TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(state_json)),  -- last VALID state
  created_at        TEXT NOT NULL
);

CREATE TABLE messages (
  id          INTEGER PRIMARY KEY,
  session_id  INTEGER NOT NULL REFERENCES sessions(id),
  listing_id  INTEGER REFERENCES listings(id),
  role        TEXT NOT NULL CHECK (role IN ('user','assistant','notice')),
  content     TEXT NOT NULL,
  -- 'queued': every provider was exhausted, the request is kept
  status      TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('queued','running','done','cancelled','failed')),
  provider    TEXT,
  model       TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_messages_session ON messages(session_id, id);

CREATE TABLE events (
  id          INTEGER PRIMARY KEY,
  session_id  INTEGER REFERENCES sessions(id),
  listing_id  INTEGER REFERENCES listings(id),
  type        TEXT NOT NULL,                                        -- 'file.moved', 'provider.switched', ...
  detail_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(detail_json)),
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_events_listing ON events(listing_id, created_at);
CREATE INDEX idx_events_session ON events(session_id, id);

CREATE TABLE files (
  id          INTEGER PRIMARY KEY,
  listing_id  INTEGER REFERENCES listings(id),
  path        TEXT NOT NULL UNIQUE,
  kind        TEXT NOT NULL CHECK (kind IN ('photo','video','output','document')),
  created_at  TEXT NOT NULL
);

-- Phase 4: approved plans and undo. One batch = one list shown to the user.
CREATE TABLE file_operations (
  id          INTEGER PRIMARY KEY,
  batch_id    TEXT NOT NULL,
  operation   TEXT NOT NULL CHECK (operation IN ('copy','move','recycle')),
  from_path   TEXT NOT NULL,
  to_path     TEXT,
  status      TEXT NOT NULL CHECK (status IN ('proposed','approved','done','undone','failed')),
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_file_operations_batch ON file_operations(batch_id);

CREATE TABLE publications (
  id            INTEGER PRIMARY KEY,
  listing_id    INTEGER NOT NULL REFERENCES listings(id),           -- NOT NULL: NULLs would bypass UNIQUE
  platform      TEXT NOT NULL CHECK (platform IN ('sahibinden','myremax','instagram','linkedin','youtube')),
  content_type  TEXT NOT NULL,                                      -- 'reel', 'story', 'short', 'listing', ...
  content_hash  TEXT NOT NULL,                                      -- sha256 of normalized text + media hashes
  -- 'unknown' = result unclear: never retried automatically, the user is asked
  status        TEXT NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft','awaiting_user','published','unknown','abandoned')),
  day           TEXT,                                               -- local date it was handed to the user
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  -- A retry continues the same row; a second row for the same content is impossible.
  UNIQUE (listing_id, platform, content_type, content_hash)
);
CREATE INDEX idx_publications_daily ON publications(platform, day);

CREATE TABLE provider_status (
  provider    TEXT PRIMARY KEY,
  status      TEXT NOT NULL CHECK (status IN ('ready','quota_exhausted','login_required','unavailable')),
  resets_at   TEXT,                                                 -- NULL = unknown
  last_error  TEXT,
  updated_at  TEXT NOT NULL
);

-- Records are archived, never deleted. The database enforces it.
CREATE TRIGGER no_delete_listings BEFORE DELETE ON listings
BEGIN SELECT RAISE(ABORT, 'listings cannot be deleted'); END;
CREATE TRIGGER no_delete_publications BEFORE DELETE ON publications
BEGIN SELECT RAISE(ABORT, 'publications cannot be deleted'); END;
CREATE TRIGGER no_delete_events BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'events cannot be deleted'); END;
