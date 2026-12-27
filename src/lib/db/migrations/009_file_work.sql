-- Approved lists may also change the text of a file. "note" is shown beside the item; for a change,
-- before_text and after_text are the whole file, so it can be checked, applied and undone.
CREATE TABLE file_operations_new (
  id          INTEGER PRIMARY KEY,
  batch_id    TEXT NOT NULL,
  operation   TEXT NOT NULL CHECK (operation IN ('copy','move','recycle','change')),
  from_path   TEXT NOT NULL,
  to_path     TEXT,
  note        TEXT,
  before_text TEXT,
  after_text  TEXT,
  status      TEXT NOT NULL CHECK (status IN ('proposed','approved','done','undone','failed')),
  created_at  TEXT NOT NULL
);
INSERT INTO file_operations_new (id, batch_id, operation, from_path, to_path, status, created_at)
  SELECT id, batch_id, operation, from_path, to_path, status, created_at FROM file_operations;
DROP TABLE file_operations;
ALTER TABLE file_operations_new RENAME TO file_operations;
CREATE INDEX idx_file_operations_batch ON file_operations(batch_id);
