import Database from "better-sqlite3";
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import type { Db } from "./db";
import { localDay } from "./db/queries";
import { log } from "./log";
import { dataDir } from "./paths";

// Daily database backup (PROMPT.md part 5, Phase 3). WAL mode means copying the .db file can miss
// recent writes, so SQLite's own online backup is used (docs/research.md 5.7). Only files this code
// names are ever removed; other backups (before-003, before-update) are not touched here.

const DAILY = /^emlak-(\d{4}-\d{2}-\d{2})\.db$/;

export function dailyDir(): string {
  const dir = path.join(dataDir("backups"), "daily");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Today's backup, once a day. Returns the new file, or null if today's already exists. */
export async function ensureDailyBackup(db: Db, dir: string, keep: number, now: Date = new Date()): Promise<string | null> {
  const file = path.join(dir, `emlak-${localDay(now)}.db`);
  let made: string | null = null;
  try {
    statSync(file);
  } catch {
    await db.backup(file);
    singleFile(file);
    made = file;
    log("info", "backup.daily", { file: path.basename(file) });
  }
  pruneDaily(dir, keep);
  return made;
}

/** Keeps the newest `keep` daily backups. Returns the names removed. */
export function pruneDaily(dir: string, keep: number): string[] {
  const daily = readdirSync(dir).filter((f) => DAILY.test(f)).sort().reverse();
  const old = daily.slice(Math.max(keep, 1));
  for (const name of old) {
    try {
      // Backup files are the app's own copies, not the user's documents: removed outright.
      for (const suffix of ["", "-wal", "-shm"]) rmSync(path.join(dir, name + suffix), { force: true });
    } catch (error) {
      log("warn", "backup.prune_failed", { name, error: String(error) });
    }
  }
  if (old.length) log("info", "backup.pruned", { removed: old });
  return old;
}

/** A backup is one self-contained file: opening it later must not leave -wal/-shm files behind. */
export function singleFile(file: string): void {
  const copy = new Database(file);
  try {
    copy.pragma("journal_mode = DELETE");
  } finally {
    copy.close();
  }
}

const CHECK_MS = 60 * 60_000;
const holder = globalThis as unknown as { emlakBackupTimer?: NodeJS.Timeout };

/** Checks at start and then every hour, so a computer left on overnight still gets the next day's. */
export function startBackupSchedule(getDb: () => Db, keep: number): void {
  if (holder.emlakBackupTimer) return;
  const run = () => {
    ensureDailyBackup(getDb(), dailyDir(), keep).catch((error) => log("error", "backup.failed", { error: String(error) }));
  };
  run();
  holder.emlakBackupTimer = setInterval(run, CHECK_MS);
  holder.emlakBackupTimer.unref();
}
