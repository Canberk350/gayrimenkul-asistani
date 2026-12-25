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

/** Chats from earlier days are kept for reading; only today's can continue. */
export function isWritable(session: Session, now: Date = new Date()): boolean {
  return session.day === localDay(now);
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
export function listSessions(db: Db, keepId?: number, limit = 300): SessionSummary[] {
  return db
    .prepare(
      `SELECT s.id, s.day, s.title, s.customer, s.updated_at,
              (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count
       FROM sessions s
       WHERE s.id = ? OR EXISTS (SELECT 1 FROM messages m WHERE m.session_id = s.id)
       ORDER BY s.updated_at DESC, s.id DESC LIMIT ?`,
    )
    .all(keepId ?? -1, limit) as SessionSummary[];
}

// After a crash or restart nothing can still be running.
export function failStaleRunning(db: Db): number {
  return db
    .prepare("UPDATE messages SET status = 'failed', content = ? WHERE status = 'running'")
    .run("Uygulama yeniden başladığı için bu cevap tamamlanamadı.").changes;
}

export function addEvent(db: Db, sessionId: number | null, type: string, detail: object = {}): void {
  db.prepare("INSERT INTO events (session_id, type, detail_json, created_at) VALUES (?, ?, ?, ?)")
    .run(sessionId, type, JSON.stringify(detail), new Date().toISOString());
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
