import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ensureDailyBackup, pruneDaily } from "../src/lib/backup";
import { openDb, type Db } from "../src/lib/db";
import { addEvent, addMessage, currentChat, setProviderStatus } from "../src/lib/db/queries";
import { redact } from "../src/lib/log";
import { SUPPORT_NAME, createSupportFile } from "../src/lib/support";
import { gitCommit } from "../src/lib/version";

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak faz3 "));
  db = openDb(path.join(dir, "emlak.db"));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("daily backup", () => {
  it("makes one backup a day that opens with the same data, and keeps only the newest", async () => {
    const session = currentChat(db);
    addMessage(db, session.id, { role: "user", content: "Kadıköy 3+1", status: "done" });
    const backups = path.join(dir, "daily");
    mkdirSync(backups);

    const first = await ensureDailyBackup(db, backups, 3, new Date("2026-12-26T10:00:00Z"));
    expect(path.basename(first!)).toBe("emlak-2026-12-26.db");
    expect(await ensureDailyBackup(db, backups, 3, new Date("2026-12-26T20:00:00Z"))).toBeNull(); // same day
    const copy = new Database(first!, { readonly: true });
    expect((copy.prepare("SELECT content FROM messages").get() as { content: string }).content).toBe("Kadıköy 3+1");
    copy.close();

    for (const day of ["2026-12-27", "2026-12-28", "2026-12-29"]) await ensureDailyBackup(db, backups, 3, new Date(`${day}T10:00:00Z`));
    expect(readdirSync(backups).sort()).toEqual(["emlak-2026-12-27.db", "emlak-2026-12-28.db", "emlak-2026-12-29.db"]);
  });

  it("removes only its own daily files", () => {
    const backups = path.join(dir, "b");
    mkdirSync(backups);
    for (const name of ["emlak-2026-01-01.db", "emlak-2026-01-02.db", "emlak.db.before-003", "notlarim.txt"]) writeFileSync(path.join(backups, name), "x");
    expect(pruneDaily(backups, 1)).toEqual(["emlak-2026-01-01.db"]);
    expect(readdirSync(backups).sort()).toEqual(["emlak-2026-01-02.db", "emlak.db.before-003", "notlarim.txt"]);
  });
});

describe("support file", () => {
  it("collects status, counts, event types and logs, without messages, names or secrets", () => {
    const session = currentChat(db);
    addMessage(db, session.id, { role: "user", content: "SELİN AKTAŞ'ın evi için ilan, tel 0532 111 22 33", status: "done" });
    addEvent(db, session.id, "chat.customer", { customer: "SELİN AKTAŞ" });
    addEvent(db, session.id, "chat.failed", { provider: "agy", kind: "network" });
    setProviderStatus(db, "agy", "quota_exhausted", "2027-01-01T10:00:00.000Z", "weekly limit");
    const logs = path.join(dir, "logs");
    mkdirSync(logs);
    writeFileSync(path.join(logs, "app-2026-12-26.log"), [
      `{"event":"x","detail":{"path":"${homedir().replaceAll("\\", "\\\\")}\\\\Desktop","mail":"biri@ornek.com"}}`,
      `{"token":"ya29.abcdefghijklmnop","api_key":"zzzzzzzzzzzz","password":"gizli123","auth":"Bearer abcdefghijklmnop"}`,
    ].join("\n"));
    writeFileSync(path.join(logs, "app-2026-11-01.log"), "eski log satiri");
    const out = path.join(dir, "out");
    mkdirSync(out);

    const input = {
      db, logsDir: logs, backupsDir: path.join(dir, "nobackups"), outDir: out, version: { version: "0.3.0", commit: "abc1234" },
      logDays: 7, maxLogChars: 100_000, now: new Date("2026-12-26T11:30:00Z"),
    };
    const file = createSupportFile(input);
    expect(path.basename(file)).toBe("Emlak Asistanı destek 2026-12-26 14.30.txt");
    expect(SUPPORT_NAME.test(path.basename(file))).toBe(true);
    const text = readFileSync(file, "utf8");
    expect(text).toContain("Sürüm: 0.3.0 (abc1234)");
    expect(text).toContain("agy: quota_exhausted (yenilenme 2027-01-01T10:00:00.000Z)");
    expect(text).toContain("Mesaj user/done: 1");
    expect(text).toContain('chat.failed {"provider":"agy","kind":"network"}');
    expect(text).toContain("chat.customer");
    for (const secret of ["SELİN", "0532", "ya29.abc", "zzzzzzzzzzzz", "gizli123", "Bearer abcdef", "biri@ornek.com", homedir(), "eski log"]) {
      expect(text).not.toContain(secret);
    }
    // A second file the same minute does not overwrite the first.
    expect(path.basename(createSupportFile(input))).toBe("Emlak Asistanı destek 2026-12-26 14.30 (2).txt");
  });
});

describe("masking", () => {
  it("hides keys in JSON, env and header forms", () => {
    expect(redact('{"access_token":"abc.def.ghi"}')).toBe('{"access_token":"<SECRET>"}');
    expect(redact("OPENAI_API_KEY=sk-proj-1234567890")).not.toContain("1234567890");
    expect(redact("apikey: AIzaSyD-1234567890abcdef")).not.toContain("1234567890");
    expect(redact("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.x.y")).not.toContain("eyJhbGci");
    expect(redact("normal satır, şifre yok")).toBe("normal satır, şifre yok");
  });
});

describe("version", () => {
  it("reads the commit from .git without running git", () => {
    expect(gitCommit(process.cwd())).toMatch(/^[0-9a-f]{7}$/);
    expect(gitCommit(dir)).toBeNull();
  });
});
