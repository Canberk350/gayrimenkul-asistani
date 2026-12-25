-- Migration 002: details shown when hovering over an answer (for debugging).
ALTER TABLE messages ADD COLUMN duration_ms INTEGER;
ALTER TABLE messages ADD COLUMN usage_json TEXT CHECK (usage_json IS NULL OR json_valid(usage_json));
ALTER TABLE messages ADD COLUMN error_kind TEXT;
ALTER TABLE messages ADD COLUMN finished_at TEXT;
