// Database helpers for the updater, run as a separate short process. The updater must never load
// better-sqlite3 itself: Windows locks a loaded native module, and `npm ci` then cannot replace it.
// Usage: node db-tool.mjs version <db>   |   node db-tool.mjs backup <db> <dest>
import Database from "better-sqlite3";

const [command, file, dest] = process.argv.slice(2);
const db = new Database(file, { fileMustExist: true });
try {
  if (command === "version") {
    process.stdout.write(String(db.pragma("user_version", { simple: true })));
  } else if (command === "backup") {
    await db.backup(dest);
    const copy = new Database(dest);
    copy.pragma("journal_mode = DELETE"); // one self-contained file
    copy.close();
  } else {
    throw new Error(`unknown command ${command}`);
  }
} finally {
  db.close();
}
