import type { Db } from "./index";

export type MessageRole = "user" | "assistant" | "notice";
export type MessageStatus = "queued" | "running" | "done" | "cancelled" | "failed";

export interface Message {
  id: number;
  session_id: number;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  provider: string | null;
  model: string | null;
  effort: string | null;
  created_at: string;
  duration_ms: number | null;
  usage_json: string | null;
  error_kind: string | null;
  finished_at: string | null;
  /** Uploads sent with a question: [{id, name, size}]. */
  attachments_json: string | null;
  /** Files the app wrote from an answer: [{name, path, bytes}]. */
  files_json: string | null;
}

export interface Session {
  id: number;
  day: string;
  title: string | null;
  /** Customer folder under MÜŞTERİLER this chat is about; null = general. */
  customer: string | null;
  state_json: string;
  created_at: string;
  updated_at: string;
}

export interface SessionSummary {
  id: number;
  day: string;
  title: string | null;
  /** The topic from the first question; title becomes the date from the next day on. */
  topic: string | null;
  created_at: string;
  customer: string | null;
  updated_at: string;
  message_count: number;
}

const TITLE_CHARS = 80;

/** The local (Istanbul) date. A new day opens a fresh chat. */
export function localDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(now);
}

export function getSession(db: Db, id: number): Session | undefined {
  return db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as Session | undefined;
}

export function createChat(db: Db, now: Date = new Date()): Session {
  const at = now.toISOString();
  const day = localDay(now);
  const info = db.prepare("INSERT INTO sessions (day, created_at, updated_at) VALUES (?, ?, ?)").run(day, at, at);
  const id = Number(info.lastInsertRowid);
  addEvent(db, id, "session.started", { day });
  return getSession(db, id)!;
}

/** Today's most recent chat; a new one if today has none yet. */
export function currentChat(db: Db, now: Date = new Date()): Session {
  const latest = db
    .prepare("SELECT * FROM sessions WHERE day = ? ORDER BY id DESC LIMIT 1")
    .get(localDay(now)) as Session | undefined;
  return latest ?? createChat(db, now);
}

/**
 * The title shown for a chat. During its first day: the topic (from the first question). From the
 * next day on: the date it was started, e.g. "25 Aralık 2026", with the start time when that day
 * has more than one chat. The stored title is not changed, so search still finds the topic.
 */
export function displayTitle(
  session: Pick<Session, "day" | "title" | "created_at">, today: string, sameDayChats = 1,
): string | null {
  if (session.day >= today) return session.title;
  const [y, m, d] = session.day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("tr-TR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
  if (sameDayChats <= 1) return date;
  const time = new Date(session.created_at).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
  return `${date} · ${time}`;
}

export function addMessage(
  db: Db,
  sessionId: number,
  message: Pick<Message, "role" | "content" | "status"> &
    Partial<Pick<Message, "provider" | "model" | "effort" | "attachments_json">>,
): Message {
  const at = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO messages (session_id, role, content, status, provider, model, effort, attachments_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(sessionId, message.role, message.content, message.status,
      message.provider ?? null, message.model ?? null, message.effort ?? null, message.attachments_json ?? null, at);
  db.prepare("UPDATE sessions SET updated_at = ? WHERE id = ?").run(at, sessionId);
  if (message.role === "user") {
    db.prepare("UPDATE sessions SET title = ? WHERE id = ? AND title IS NULL")
      .run(message.content.replace(/\s+/g, " ").slice(0, TITLE_CHARS), sessionId);
  }
  return db.prepare("SELECT * FROM messages WHERE id = ?").get(info.lastInsertRowid) as Message;
}

export interface FinishDetails {
  durationMs?: number;
  usage?: Record<string, number>;
  errorKind?: string;
  files?: unknown[];
}

export function finishMessage(
  db: Db, id: number, status: MessageStatus, content: string, details: FinishDetails = {},
): void {
  db.prepare(
    `UPDATE messages SET status = ?, content = ?, duration_ms = ?, usage_json = ?, error_kind = ?,
     files_json = ?, finished_at = ? WHERE id = ?`,
  ).run(status, content, details.durationMs ?? null, details.usage ? JSON.stringify(details.usage) : null,
    details.errorKind ?? null, details.files?.length ? JSON.stringify(details.files) : null, new Date().toISOString(), id);
}

export function sessionMessages(db: Db, sessionId: number): Message[] {
  return db.prepare("SELECT * FROM messages WHERE session_id = ? ORDER BY id").all(sessionId) as Message[];
}

/** Chats with at least one message, most recently used first, plus the open one. */
export function listSessions(db: Db, keepId?: number, limit = 300, today = localDay()): SessionSummary[] {
  const rows = db
    .prepare(
      `SELECT s.id, s.day, s.title, s.title AS topic, s.customer, s.created_at, s.updated_at,
              (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count
       FROM sessions s
       WHERE s.id = ? OR EXISTS (SELECT 1 FROM messages m WHERE m.session_id = s.id)
       ORDER BY s.updated_at DESC, s.id DESC LIMIT ?`,
    )
    .all(keepId ?? -1, limit) as SessionSummary[];
  const perDay = new Map<string, number>();
  for (const r of rows) perDay.set(r.day, (perDay.get(r.day) ?? 0) + 1);
  return rows.map((r) => ({ ...r, title: displayTitle(r, today, perDay.get(r.day)) }));
}

// After a crash or restart nothing can still be running.
export function failStaleRunning(db: Db): number {
  return db
    .prepare("UPDATE messages SET status = 'failed', content = ? WHERE status = 'running'")
    .run("Uygulama yeniden başladığı için bu cevap tamamlanamadı.").changes;
}

export function addEvent(db: Db, sessionId: number | null, type: string, detail: object = {}): void {
  // The listing the chat is on right now, so reports can be made per listing.
  db.prepare(
    `INSERT INTO events (session_id, listing_id, type, detail_json, created_at)
     VALUES (@sessionId, (SELECT l.id FROM listings l JOIN sessions s ON l.folder_path = s.customer WHERE s.id = @sessionId), @type, @detail, @at)`,
  ).run({ sessionId, type, detail: JSON.stringify(detail), at: new Date().toISOString() });
}

/** One line of a list of file work; the list belongs to the answer that proposed it. Paths as in moves.ts. */
export interface FileMove {
  operation: "move" | "copy" | "recycle" | "change";
  note: string | null;
  /** The whole text of a changed file. */
  before_text: string | null;
  after_text: string | null;
  id: number;
  message_id: number;
  from_path: string;
  /** Only when moving or copying. */
  to_path: string | null;
  status: "proposed" | "done" | "undone" | "failed";
}

const batchOf = (messageId: number) => `msg-${messageId}`;
const MOVE_COLUMNS = "id, CAST(substr(batch_id, 5) AS INTEGER) AS message_id, operation, from_path, to_path, note, before_text, after_text, status";

export function addMoves(db: Db, messageId: number, moves: { from: string; to: string; copy?: boolean }[]): void {
  const insert = db.prepare(
    "INSERT INTO file_operations (batch_id, operation, from_path, to_path, status, created_at) VALUES (?, ?, ?, ?, 'proposed', ?)",
  );
  const at = new Date().toISOString();
  db.transaction(() => moves.forEach((m) => insert.run(batchOf(messageId), m.copy ? "copy" : "move", m.from, m.to, at)))();
}

export function addDeletes(db: Db, messageId: number, items: { from: string; note: string }[]): void {
  const insert = db.prepare(
    "INSERT INTO file_operations (batch_id, operation, from_path, note, status, created_at) VALUES (?, 'recycle', ?, ?, 'proposed', ?)",
  );
  const at = new Date().toISOString();
  db.transaction(() => items.forEach((i) => insert.run(batchOf(messageId), i.from, i.note, at)))();
}

export function addChanges(db: Db, messageId: number, items: { from: string; before: string; after: string }[]): void {
  const insert = db.prepare(
    "INSERT INTO file_operations (batch_id, operation, from_path, before_text, after_text, status, created_at) VALUES (?, 'change', ?, ?, ?, 'proposed', ?)",
  );
  const at = new Date().toISOString();
  db.transaction(() => items.forEach((i) => insert.run(batchOf(messageId), i.from, i.before, i.after, at)))();
}

export function messageMoves(db: Db, messageId: number): FileMove[] {
  return db.prepare(`SELECT ${MOVE_COLUMNS} FROM file_operations WHERE batch_id = ? ORDER BY id`)
    .all(batchOf(messageId)) as FileMove[];
}

export function sessionMoves(db: Db, sessionId: number): FileMove[] {
  return db.prepare(
    `SELECT ${MOVE_COLUMNS} FROM file_operations WHERE batch_id IN (SELECT 'msg-' || id FROM messages WHERE session_id = ?) ORDER BY id`,
  ).all(sessionId) as FileMove[];
}

export function setMoveStatus(db: Db, id: number, status: FileMove["status"]): void {
  db.prepare("UPDATE file_operations SET status = ? WHERE id = ?").run(status, id);
}

export function messageSession(db: Db, messageId: number): number | undefined {
  return (db.prepare("SELECT session_id FROM messages WHERE id = ?").get(messageId) as { session_id: number } | undefined)?.session_id;
}

export interface ShareRow {
  id: number;
  message_id: number;
  platform: string;
  kind: string | null;
  person: string | null;
  phone: string | null;
  title: string;
  text: string;
  tags: string;
  cover_path: string | null;
  /** [{name, path, bytes}] */
  files_json: string;
  /** FormValues, only for listing sites. */
  form_json: string | null;
  approved_at: string | null;
  publication_id: number | null;
  /** The last time a card with this same content was opened, on this or an earlier answer. */
  opened_at: string | null;
}

const SHARE_COLUMNS = `s.id, s.message_id, s.platform, s.kind, s.person, s.phone, s.title, s.text, s.tags,
  s.cover_path, s.files_json, s.form_json, s.approved_at, s.publication_id,
  (SELECT MAX(o.opened_at) FROM shares o WHERE o.platform = s.platform AND o.kind IS s.kind
     AND o.person IS s.person AND o.phone IS s.phone AND o.title = s.title AND o.text = s.text AND o.tags = s.tags AND o.files_json = s.files_json) AS opened_at`;

export function addShare(db: Db, messageId: number, share: Omit<ShareRow, "id" | "message_id" | "opened_at" | "approved_at" | "cover_path" | "publication_id">): void {
  db.prepare(
    `INSERT INTO shares (message_id, platform, kind, person, phone, title, text, tags, files_json, form_json, created_at)
     VALUES (@messageId, @platform, @kind, @person, @phone, @title, @text, @tags, @files_json, @form_json, @at)`,
  ).run({ ...share, messageId, at: new Date().toISOString() });
}

export function getShare(db: Db, id: number): ShareRow | undefined {
  return db.prepare(`SELECT ${SHARE_COLUMNS} FROM shares s WHERE s.id = ?`).get(id) as ShareRow | undefined;
}

export function sessionShares(db: Db, sessionId: number): ShareRow[] {
  return db.prepare(
    `SELECT ${SHARE_COLUMNS} FROM shares s JOIN messages m ON m.id = s.message_id WHERE m.session_id = ? ORDER BY s.id`,
  ).all(sessionId) as ShareRow[];
}

/** Stores exactly what the user approved; only this version may be opened or filled in. */
export function approveShare(db: Db, id: number, share: Pick<ShareRow, "title" | "text" | "tags" | "cover_path">): void {
  db.prepare("UPDATE shares SET title = @title, text = @text, tags = @tags, cover_path = @cover_path, approved_at = @at WHERE id = @id")
    .run({ ...share, id, at: new Date().toISOString() });
}

/** Another file on a card that was not shared; the old cover belongs to the old video. */
export function setShareFiles(db: Db, id: number, filesJson: string): void {
  db.prepare("UPDATE shares SET files_json = ?, cover_path = NULL, approved_at = NULL WHERE id = ?").run(filesJson, id);
}

export function markShareOpened(db: Db, id: number): void {
  db.prepare("UPDATE shares SET opened_at = ? WHERE id = ?").run(new Date().toISOString(), id);
}

/** Chats and listings tied to a folder that moved follow it. Paths as stored in sessions.customer. */
export function followCustomer(db: Db, from: string, to: string): void {
  db.prepare(
    `UPDATE OR IGNORE listings SET folder_path = @to || substr(folder_path, length(@from) + 1)
     WHERE folder_path = @from OR substr(folder_path, 1, length(@from) + 1) = @from || '/'`,
  ).run({ from, to });
  db.prepare(
    `UPDATE sessions SET customer = @to || substr(customer, length(@from) + 1)
     WHERE customer = @from OR substr(customer, 1, length(@from) + 1) = @from || '/'`,
  ).run({ from, to });
}

export function setCustomer(db: Db, sessionId: number, customer: string | null): void {
  db.prepare("UPDATE sessions SET customer = ? WHERE id = ?").run(customer, sessionId);
}

export function getSetting<T>(db: Db, key: string): T | undefined {
  const row = db.prepare("SELECT value_json FROM app_settings WHERE key = ?").get(key) as
    | { value_json: string }
    | undefined;
  return row ? (JSON.parse(row.value_json) as T) : undefined;
}

export function setSetting(db: Db, key: string, value: unknown): void {
  db.prepare(
    `INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
  ).run(key, JSON.stringify(value), new Date().toISOString());
}

/** Turns a message into another kind, e.g. a running answer into a "switched to X" notice. */
export function updateMessage(
  db: Db, id: number, change: Partial<Pick<Message, "role" | "content" | "status" | "error_kind">>,
): void {
  const row = db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as Message | undefined;
  if (!row) return;
  const next = { ...row, ...change };
  db.prepare("UPDATE messages SET role = ?, content = ?, status = ?, error_kind = ?, finished_at = ? WHERE id = ?")
    .run(next.role, next.content, next.status, next.error_kind, new Date().toISOString(), id);
}

/** The last valid hidden state of a chat (PROMPT.md 4.3). */
export function getSessionState<T>(db: Db, sessionId: number): T | null {
  const row = db.prepare("SELECT state_json FROM sessions WHERE id = ?").get(sessionId) as { state_json: string } | undefined;
  if (!row) return null;
  try {
    const value = JSON.parse(row.state_json) as T;
    return value && typeof value === "object" && Object.keys(value).length > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Saves only a state that was already validated; the column also rejects invalid JSON. */
export function setSessionState(db: Db, sessionId: number, state: object): void {
  db.prepare("UPDATE sessions SET state_json = ? WHERE id = ?").run(JSON.stringify(state), sessionId);
}

export interface EventRow {
  id: number;
  type: string;
  detail_json: string;
  created_at: string;
}

/** The latest events of a chat of the given types, oldest first. */
export function sessionEvents(db: Db, sessionId: number, types: string[], limit: number): EventRow[] {
  if (types.length === 0 || limit <= 0) return [];
  const rows = db.prepare(
    `SELECT id, type, detail_json, created_at FROM events
     WHERE session_id = ? AND type IN (${types.map(() => "?").join(",")})
     ORDER BY id DESC LIMIT ?`,
  ).all(sessionId, ...types, limit) as EventRow[];
  return rows.reverse();
}

export interface ProviderStatus {
  provider: string;
  status: "ready" | "quota_exhausted" | "login_required" | "unavailable";
  resets_at: string | null;
  last_error: string | null;
  updated_at: string;
}

export function getProviderStatuses(db: Db): ProviderStatus[] {
  return db.prepare("SELECT * FROM provider_status ORDER BY provider").all() as ProviderStatus[];
}

export function setProviderStatus(
  db: Db, provider: string, status: ProviderStatus["status"], resetsAt: string | null = null, lastError: string | null = null,
  now: Date = new Date(),
): void {
  db.prepare(
    `INSERT INTO provider_status (provider, status, resets_at, last_error, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(provider) DO UPDATE SET status = excluded.status, resets_at = excluded.resets_at,
       last_error = excluded.last_error, updated_at = excluded.updated_at`,
  ).run(provider, status, resetsAt, lastError ? lastError.slice(0, 500) : null, now.toISOString());
}
