-- Migration 007: the ledger of shares (PROMPT.md part 8, rules 3-5). The table was never written to
-- before. Platforms now come from config/platforms.json; a share made in a chat without a listing
-- has listing_id NULL and is still unique. url = the listing's verified page (EİDS), put into posts.
DROP TRIGGER no_delete_publications;
DROP TABLE publications;
CREATE TABLE publications (
  id            INTEGER PRIMARY KEY,
  listing_id    INTEGER REFERENCES listings(id),
  platform      TEXT NOT NULL,
  content_type  TEXT NOT NULL,                                      -- 'reels', 'hikaye', 'durum', 'gönderi'...
  content_hash  TEXT NOT NULL,                                      -- sha256 of normalized text + media
  -- 'awaiting_user' = handed over, the user has not said yet what happened; 'unknown' = the user is
  -- not sure. Neither is ever repeated by itself.
  status        TEXT NOT NULL CHECK (status IN ('awaiting_user','published','unknown','abandoned')),
  share_id      INTEGER NOT NULL REFERENCES shares(id),             -- the card that may open it again
  day           TEXT NOT NULL,                                      -- local date it was last handed to the user
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_publications_once ON publications(COALESCE(listing_id, 0), platform, content_type, content_hash);
CREATE INDEX idx_publications_daily ON publications(platform, day);
CREATE TRIGGER no_delete_publications BEFORE DELETE ON publications
BEGIN SELECT RAISE(ABORT, 'publications cannot be deleted'); END;

ALTER TABLE shares ADD COLUMN publication_id INTEGER REFERENCES publications(id);
ALTER TABLE listings ADD COLUMN url TEXT;
