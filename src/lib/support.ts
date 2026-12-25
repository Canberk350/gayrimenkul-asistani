import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, release } from "node:os";
import path from "node:path";
import type { Db } from "./db";
import { getProviderStatuses } from "./db/queries";
import { redact } from "./log";
import { stamp } from "./office";

// "Canberk'e gönder" (Phase 3): one text file with what is needed to understand a problem.
// It is only written to disk; the user sends it. No message texts, no customer files, no keys:
// logs are masked again here, and only event types and technical fields are included.

export const SUPPORT_NAME = /^Emlak Asistanı destek \d{4}-\d{2}-\d{2} \d{2}\.\d{2}(?: \(\d+\))?\.txt$/;

/** The Desktop, where the user can find the file to send; the app's data folder if there is none. */
export function supportDir(fallback: string): string {
  for (const dir of [path.join(homedir(), "Desktop"), path.join(homedir(), "OneDrive", "Desktop"), path.join(homedir(), "OneDrive", "Masaüstü")]) {
    if (existsSync(/*turbopackIgnore: true*/ dir)) return dir;
  }
  return fallback;
}

export interface SupportInput {
  db: Db;
  logsDir: string;
  backupsDir: string;
  outDir: string;
  version: { version: string; commit: string | null };
  logDays: number;
  maxLogChars: number;
  now?: Date;
}

/** Only these fields of an event's detail are kept: technical, never message text or names. */
const SAFE_FIELDS = ["provider", "model", "effort", "tier", "kind", "ms", "retry", "from", "to", "resetsAt", "files", "mode"];

export function createSupportFile(input: SupportInput): string {
  const now = input.now ?? new Date();
  const { db } = input;
  const lines: string[] = [];
  const section = (title: string) => lines.push("", `===== ${title} =====`);

  lines.push("Emlak Asistanı destek dosyası");
  lines.push(`Oluşturulma: ${now.toISOString()}`);
  lines.push(`Sürüm: ${input.version.version || "?"} (${input.version.commit ?? "commit bilinmiyor"})`);
  lines.push(`Windows: ${release()} · Node ${process.version}`);

  section("Yapay zekaların durumu");
  const statuses = getProviderStatuses(db);
  lines.push(...(statuses.length
    ? statuses.map((s) => `${s.provider}: ${s.status}${s.resets_at ? ` (yenilenme ${s.resets_at})` : ""} · ${s.updated_at}${s.last_error ? ` · ${s.last_error}` : ""}`)
    : ["(kayıt yok: hiçbirinin hakkı dolmamış)"]));

  section("Veritabanı");
  lines.push(`Şema sürümü: ${db.pragma("user_version", { simple: true })}`);
  const counts = db.prepare("SELECT role, status, COUNT(*) AS n FROM messages GROUP BY role, status ORDER BY role, status").all() as
    { role: string; status: string; n: number }[];
  lines.push(`Sohbet sayısı: ${(db.prepare("SELECT COUNT(*) AS n FROM sessions").get() as { n: number }).n}`);
  lines.push(...counts.map((c) => `Mesaj ${c.role}/${c.status}: ${c.n}`));

  section("Yedekler");
  lines.push(...listBackups(input.backupsDir));

  section("Son olaylar (yalnızca tür ve teknik alanlar)");
  const events = db.prepare("SELECT type, detail_json, created_at FROM events ORDER BY id DESC LIMIT 200").all() as
    { type: string; detail_json: string; created_at: string }[];
  for (const e of events.reverse()) {
    let detail: Record<string, unknown> = {};
    try {
      detail = JSON.parse(e.detail_json) as Record<string, unknown>;
    } catch {
      // Type only.
    }
    const safe = Object.fromEntries(SAFE_FIELDS.filter((k) => k in detail).map((k) => [k, detail[k]]));
    lines.push(`${e.created_at} ${e.type}${Object.keys(safe).length ? ` ${JSON.stringify(safe)}` : ""}`);
  }

  section(`Loglar (son ${input.logDays} gün)`);
  lines.push(recentLogs(input.logsDir, input.logDays, input.maxLogChars, now));

  const text = redact(lines.join("\n")) + "\n";
  return writeNew(input.outDir, `Emlak Asistanı destek ${stamp(now)}`, text);
}

function listBackups(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, prefix: string) => {
    if (!existsSync(d)) return;
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(d, entry.name), `${prefix}${entry.name}/`);
      else out.push(`${prefix}${entry.name}`);
    }
  };
  walk(dir, "");
  return out.length ? out.sort() : ["(yedek yok)"];
}

function recentLogs(dir: string, days: number, maxChars: number, now: Date): string {
  if (!existsSync(dir)) return "(log yok)";
  const since = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const files = readdirSync(dir).filter((f) => /^app-\d{4}-\d{2}-\d{2}\.log$/.test(f) && f.slice(4, 14) >= since).sort();
  let text = files.map((f) => `--- ${f}\n${readFileSync(path.join(dir, f), "utf8")}`).join("\n");
  if (text.length > maxChars) text = `(baştan kısaltıldı)\n${text.slice(-maxChars)}`;
  return text || "(log yok)";
}

/** Never overwrites: "name.txt", then "name (2).txt". */
function writeNew(dir: string, base: string, text: string): string {
  for (let i = 1; i < 100; i++) {
    const file = path.join(dir, `${base}${i > 1 ? ` (${i})` : ""}.txt`);
    try {
      writeFileSync(file, text, { encoding: "utf8", flag: "wx" });
      return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error("too many support files with the same name");
}
