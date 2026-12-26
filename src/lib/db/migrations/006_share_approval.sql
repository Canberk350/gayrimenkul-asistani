-- Migration 006: the user edits and approves a share before anything opens (PROMPT.md part 8).
-- text stays the body; title and tags are separate fields. cover_frame = the frame the AI suggested
-- (1..8), cover_path = the picture the user approved. approved_at = "Onayla ve başlat" was pressed.
ALTER TABLE shares ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE shares ADD COLUMN tags TEXT NOT NULL DEFAULT '';
ALTER TABLE shares ADD COLUMN cover_frame INTEGER;
ALTER TABLE shares ADD COLUMN cover_path TEXT;
ALTER TABLE shares ADD COLUMN approved_at TEXT;
