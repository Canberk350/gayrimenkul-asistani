-- Migration 008: full text search over listings, messages and events. Triggers keep it up to date.
-- unicode61 lowers letters and drops the marks of ş, ğ, ç, ö, ü, İ; only the dotless ı is left, so it is
-- stored as i here and in the query (src/lib/search.ts): "ışık", "IŞIK" and "isik" all match.
-- rowid = id * 3 + kind (0 message, 1 listing, 2 event).
CREATE VIRTUAL TABLE search USING fts5(body, tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3');

CREATE TRIGGER search_message_new AFTER INSERT ON messages WHEN new.role <> 'notice' AND new.content <> ''
BEGIN INSERT INTO search (rowid, body) VALUES (new.id * 3, replace(new.content, 'ı', 'i')); END;
CREATE TRIGGER search_message_change AFTER UPDATE OF content ON messages WHEN new.role <> 'notice'
BEGIN
  DELETE FROM search WHERE rowid = new.id * 3;
  INSERT INTO search (rowid, body) VALUES (new.id * 3, replace(new.content, 'ı', 'i'));
END;

CREATE TRIGGER search_listing_new AFTER INSERT ON listings
BEGIN INSERT INTO search (rowid, body) VALUES (new.id * 3 + 1, replace(new.title || ' ' || COALESCE(new.location, '') || ' ' || COALESCE(new.rooms, '') || ' ' || COALESCE(new.folder_path, ''), 'ı', 'i')); END;
CREATE TRIGGER search_listing_change AFTER UPDATE OF title, location, rooms, folder_path ON listings
BEGIN
  DELETE FROM search WHERE rowid = new.id * 3 + 1;
  INSERT INTO search (rowid, body) VALUES (new.id * 3 + 1, replace(new.title || ' ' || COALESCE(new.location, '') || ' ' || COALESCE(new.rooms, '') || ' ' || COALESCE(new.folder_path, ''), 'ı', 'i'));
END;

CREATE TRIGGER search_event_new AFTER INSERT ON events WHEN new.type IN ('files.written', 'files.copied', 'files.moved', 'video.created', 'folders.created', 'share.published')
BEGIN INSERT INTO search (rowid, body) VALUES (new.id * 3 + 2, replace(new.detail_json, 'ı', 'i')); END;

INSERT INTO search (rowid, body) SELECT id * 3, replace(content, 'ı', 'i') FROM messages WHERE role <> 'notice' AND content <> '';
INSERT INTO search (rowid, body)
  SELECT id * 3 + 1, replace(title || ' ' || COALESCE(location, '') || ' ' || COALESCE(rooms, '') || ' ' || COALESCE(folder_path, ''), 'ı', 'i') FROM listings;
INSERT INTO search (rowid, body) SELECT id * 3 + 2, replace(detail_json, 'ı', 'i') FROM events
  WHERE type IN ('files.written', 'files.copied', 'files.moved', 'video.created', 'folders.created', 'share.published');
