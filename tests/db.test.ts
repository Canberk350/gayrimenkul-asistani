import Database from "better-sqlite3";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { openDb } from "../src/lib/db";
import { createChat, listSessions } from "../src/lib/db/queries";

const dir = mkdtempSync(path.join(tmpdir(), "emlak migrate "));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const migration = (name: string) =>
  readFileSync(path.join(import.meta.dirname, "..", "src", "lib", "db", "migrations", name), "utf8");

it("moves a Phase 1 database (one chat per day) to the latest schema without losing anything", () => {
  const file = path.join(dir, "old.db");
  const old = new Database(file);
  old.exec(migration("001_init.sql"));
  old.exec(migration("002_message_details.sql"));
  old.pragma("user_version = 2");
  old.prepare("INSERT INTO sessions (id, day, created_at) VALUES (1, '2026-12-24', '2026-12-24T07:00:00Z')").run();
  const add = old.prepare("INSERT INTO messages (session_id, role, content, status, created_at) VALUES (1, ?, ?, 'done', ?)");
  add.run("user", "Kadıköy'de 3+1 için ilan yaz", "2026-12-24T07:01:00Z");
  add.run("assistant", "Tabii, birkaç bilgi lazım.", "2026-12-24T07:01:09Z");
  old.prepare("INSERT INTO events (session_id, type, detail_json, created_at) VALUES (1, 'x', '{}', '2026-12-24T07:00:00Z')").run();
  old.close();

  const db = openDb(file);
  expect(db.pragma("user_version", { simple: true })).toBe(10);
  const [chat] = listSessions(db);
  expect(chat).toMatchObject({ id: 1, title: "24 Aralık 2026", topic: "Kadıköy'de 3+1 için ilan yaz", updated_at: "2026-12-24T07:01:09Z", message_count: 2 });
  expect(db.pragma("foreign_key_check")).toEqual([]);
  expect(db.pragma("foreign_keys", { simple: true })).toBe(1);

  // Two chats on the same day are now allowed.
  const a = createChat(db, new Date("2026-12-25T08:00:00Z"));
  const b = createChat(db, new Date("2026-12-25T09:00:00Z"));
  expect(a.day).toBe(b.day);
  expect(() => db.prepare("DELETE FROM events").run()).toThrow(/cannot be deleted/);
  db.close();
});
