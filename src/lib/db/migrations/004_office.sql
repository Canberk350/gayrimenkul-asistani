-- Migration 004: the office folder (emlak-ofisim). A chat can belong to a customer folder; messages
-- keep the files uploaded with them and the files the app wrote from the answer.
ALTER TABLE sessions ADD COLUMN customer TEXT;          -- folder name under MÜŞTERİLER, NULL = general
ALTER TABLE messages ADD COLUMN attachments_json TEXT CHECK (attachments_json IS NULL OR json_valid(attachments_json));
ALTER TABLE messages ADD COLUMN files_json TEXT CHECK (files_json IS NULL OR json_valid(files_json));
