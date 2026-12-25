import Database from "better-sqlite3";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { dataDir, projectRoot } from "../paths";

export type Db = Database.Database;

const MIGRATIONS_DIR = path.join(projectRoot, "src", "lib", "db", "migrations");

// Migrations are numbered files (001_init.sql, ...). PRAGMA user_version holds the last one applied.
function migrate(db: Db): void {
  const applied = db.pragma("user_version", { simple: true }) as number;
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
  const pending = files.filter((f) => Number(f.slice(0, 3)) > applied);
  if (pending.length === 0) return;
  // Rebuilding a table (as 003 does) needs foreign keys off; it cannot change inside a transaction.
  db.pragma("foreign_keys = OFF");
  try {
    for (const file of pending) {
      const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      db.transaction(() => {
        db.exec(sql);
        const broken = db.pragma("foreign_key_check") as unknown[];
        if (broken.length > 0) throw new Error(`${file} broke ${broken.length} foreign keys`);
        db.pragma(`user_version = ${Number(file.slice(0, 3))}`);
      })();
    }
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

export function openDb(file: string): Db {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  // Without this, INSERT OR REPLACE silently bypasses the no_delete triggers.
  db.pragma("recursive_triggers = ON");
  migrate(db);
  db.pragma("foreign_keys = ON");
  return db;
}

// One connection per server process. Kept on globalThis so Next's hot reload does not open more.
const holder = globalThis as unknown as { emlakDb?: Db };

export function getDb(): Db {
  holder.emlakDb ??= openDb(path.join(dataDir("data"), "emlak.db"));
  return holder.emlakDb;
}
