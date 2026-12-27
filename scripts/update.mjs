// Updates the app from GitHub (guncelle.cmd). Order:
//   1. refuse if the app folder has local changes (nothing is overwritten)
//   2. back up the database (data lives outside the app folder and is never touched otherwise)
//   3. stop the app, keep the current build as .next-prev
//   4. fast-forward to the update branch, install packages if they changed, build, start and check health
//   5. on any failure: back to the old commit, old build and (if the schema moved) the backup
// Usage: node scripts/update.mjs [--branch <name>] [--auto]
// --auto: started by the desktop shortcut. Few words on the screen, npm's own output goes to logs/update.log,
// and the app is left running.
// better-sqlite3 ships prebuilt binaries; skipping scripts keeps npm from running node-gyp (needs Visual Studio).
const NPM_CI = ["ci", "--no-audit", "--no-fund", "--ignore-scripts"];
import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { ROOT, appPort, dataRoot, health, isBuilt, sleep, startServer, stopServer, waitHealthy } from "./lib/app-control.mjs";
import { UPDATE_BRANCH } from "./lib/updates.mjs";

// Development goes on in this branch. Once it is merged and deleted on GitHub, updates come from main again.
let branch = process.argv.includes("--branch") ? process.argv[process.argv.indexOf("--branch") + 1] : process.env.EMLAK_UPDATE_BRANCH || UPDATE_BRANCH;
const auto = process.argv.includes("--auto");
const port = appPort();
const say = (text) => console.log(`\n> ${text}`);

function note(text) {
  try {
    mkdirSync(path.join(dataRoot(), "logs"), { recursive: true });
    appendFileSync(path.join(dataRoot(), "logs", "update.log"), `${new Date().toISOString()} ${text}\n`);
  } catch {
    // The log is a help, not a condition.
  }
}

function run(command, args, { quiet = auto } = {}) {
  // npm is a .cmd file on Windows: it goes through cmd.exe with fixed arguments only.
  const viaCmd = process.platform === "win32" && command === "npm";
  const result = viaCmd
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", `npm ${args.join(" ")}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: quiet ? "pipe" : "inherit" })
    : spawnSync(command, args, { cwd: ROOT, encoding: "utf8", stdio: quiet ? "pipe" : "inherit" });
  if (result.error) throw result.error;
  if (auto && command === "npm") note(`npm ${args.join(" ")} -> ${result.status}\n${result.stdout}\n${result.stderr}`);
  return { ok: result.status === 0, out: (result.stdout ?? "").trim(), err: (result.stderr ?? "").trim() };
}

const git = (...args) => run("git", args, { quiet: true });

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
}

const dbFile = () => path.join(dataRoot(), "data", "emlak.db");

/** Runs scripts/lib/db-tool.mjs in its own process (see the note there). */
function dbTool(...args) {
  const result = spawnSync(process.execPath, [path.join(ROOT, "scripts", "lib", "db-tool.mjs"), ...args], { cwd: ROOT, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`veritabanı aracı: ${(result.stderr || "").trim().split(/\r?\n/)[0]}`);
  return result.stdout.trim();
}

function schemaVersion() {
  if (!existsSync(dbFile())) return null;
  try {
    return Number(dbTool("version", dbFile()));
  } catch {
    return null; // e.g. packages missing after a failed install: treated as "changed"
  }
}

/** SQLite's own backup, safe with WAL. Keeps the newest few update backups. */
function backupDatabase(keep) {
  if (!existsSync(dbFile())) return null;
  const dir = path.join(dataRoot(), "backups", "update");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `emlak-${stamp()}-before-update.db`);
  dbTool("backup", dbFile(), file);
  const old = readdirSync(dir).filter((f) => /^emlak-.+-before-update\.db$/.test(f)).sort().reverse().slice(keep);
  for (const name of old) rmSync(path.join(dir, name));
  return file;
}

/** Puts the backup back while the app is stopped. The replaced files are kept, renamed. */
function restoreDatabase(backup) {
  const file = dbFile();
  const tag = `.replaced-${stamp().replace(" ", "_")}`;
  for (const suffix of ["", "-wal", "-shm"]) {
    if (existsSync(file + suffix)) renameSync(file + suffix, file + suffix + tag);
  }
  copyFileSync(backup, file);
}

async function main() {
  const keepUpdate = JSON.parse(readFileSync(path.join(ROOT, "config", "app.json"), "utf8")).backups?.keepUpdate ?? 5;

  if (auto) {
    console.log("\n  Emlak Asistanı'nın yeni sürümü geldi.\n  Kendiliğinden kuruluyor, birkaç dakika sürebilir.\n  Lütfen bu pencereyi kapatmayın; bitince uygulama açılır.");
  }
  say("Güncelleme kontrol ediliyor…");
  if (!git("--version").ok) return fail("git bulunamadı. Güncelleme için git gerekli.");
  const dirty = git("status", "--porcelain", "--untracked-files=no");
  if (!dirty.ok) return fail(`Bu klasör bir git deposu değil: ${ROOT}`);
  if (dirty.out) {
    return fail(`Uygulama klasöründe kaydedilmemiş değişiklikler var, hiçbir şeye dokunulmadı:\n${dirty.out}\n` +
      "Bu bir geliştirme klasörüyse güncelleme gerekmez: değişiklikleri görmek için 'npm run build' yapıp uygulamayı yeniden başlatın.");
  }
  const remote = git("ls-remote", "--heads", "origin", branch);
  if (remote.ok && !remote.out) branch = "main";
  const nextDir = path.join(ROOT, ".next");
  const prevDir = path.join(ROOT, ".next-prev");
  // The last update was cut off (window closed, power cut): the app has no build and must get one, even offline.
  const unfinished = existsSync(prevDir) && !isBuilt();
  const online = git("fetch", "origin", branch).ok;
  if (!online && !unfinished) return fail("GitHub'a ulaşılamadı. İnterneti kontrol edip tekrar deneyin.");

  const oldCommit = git("rev-parse", "HEAD").out;
  let newCommit = git("rev-parse", `origin/${branch}`).out;
  if (unfinished) {
    say("Yarım kalan güncelleme tamamlanıyor…");
    if (!online || !git("merge-base", "--is-ancestor", oldCommit, newCommit).ok) newCommit = oldCommit;
  }
  if (oldCommit === newCommit && !unfinished) {
    say("Uygulama zaten güncel. Bir şey yapılmadı.");
    return 0;
  }
  if (!unfinished && git("merge-base", "--is-ancestor", newCommit, oldCommit).ok) {
    say(`Bu klasör GitHub'dakinden daha yeni (henüz gönderilmemiş commit'ler var). Güncellenecek bir şey yok.`);
    return 0;
  }
  if (!git("merge-base", "--is-ancestor", oldCommit, newCommit).ok) {
    return fail(`origin/${branch} bu sürümün devamı değil (geçmiş yeniden yazılmış). Elle bakılmalı; hiçbir şeye dokunulmadı.`);
  }
  console.log(`  ${oldCommit.slice(0, 7)} → ${newCommit.slice(0, 7)}`);
  const lockChanged = unfinished || git("diff", "--quiet", oldCommit, newCommit, "--", "package-lock.json").ok === false;

  say("Veritabanı yedekleniyor…");
  const backup = backupDatabase(keepUpdate);
  const schemaBefore = schemaVersion();
  console.log(backup ? `  ${backup}` : "  (henüz veritabanı yok)");

  say("Uygulama durduruluyor…");
  const wasRunning = (await stopServer(port)) || auto;
  if ((await health(port)) === "other") return fail(`${port} portunu başka bir program kullanıyor. Hiçbir şeye dokunulmadı.`);

  if (unfinished) rmSync(nextDir, { recursive: true, force: true }); // half a build
  rmSync(prevDir, { recursive: true, force: true }); // the app's own build output from an earlier update
  if (existsSync(nextDir)) renameSync(nextDir, prevDir);

  try {
    say("Yeni sürüm indiriliyor…");
    const merged = git("merge", "--ff-only", newCommit);
    if (!merged.ok) throw new Error(`git merge: ${merged.err}`);
    if (lockChanged) {
      say("Paketler kuruluyor…");
      if (!run("npm", NPM_CI).ok) throw new Error("npm ci başarısız");
    }
    say("Uygulama derleniyor…");
    if (!run("npm", ["run", "build"]).ok) throw new Error("npm run build başarısız");
    say("Yeni sürüm deneniyor…");
    startServer(port);
    const h = await waitHealthy(port, 90_000);
    if (!h) throw new Error("yeni sürüm açılmadı");
    const chat = await fetch(`http://127.0.0.1:${port}/api/chat`).catch(() => null);
    if (!chat?.ok) throw new Error(`yeni sürüm sohbetleri okuyamadı (${chat?.status ?? "bağlantı yok"})`);
    if (!wasRunning) await stopServer(port);
    rmSync(prevDir, { recursive: true, force: true });
    // Programs a newer version needs. The update stands even if one cannot be installed.
    // From the shortcut the app comes first; Ayarlar installs what is missing.
    if (!auto) say("Yapay zeka programları ve Chrome kontrol ediliyor…");
    if (!auto) run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(ROOT, "scripts", "tools.ps1")]);
    say(`Güncelleme tamamlandı (${h.version} · ${h.commit}). Sohbetler ve dosyalar yerinde.`);
    return 0;
  } catch (error) {
    console.error(`\n! ${error.message}`);
    note(`failed: ${error.message}`);
    say("Eski sürüme dönülüyor…");
    await stopServer(port);
    git("reset", "--hard", oldCommit); // the folder was clean before: only the app's own files go back
    rmSync(nextDir, { recursive: true, force: true });
    if (existsSync(prevDir)) renameSync(prevDir, nextDir);
    if (lockChanged && !run("npm", NPM_CI).ok) {
      return fail("Güncelleme yapılamadı ve eski paketler de kurulamadı. Uygulama şu an açılmaz; Canberk'e haber verin (guncelle.cmd tekrar çalıştırılabilir).");
    }
    const schemaAfter = schemaVersion();
    if (backup && schemaAfter !== schemaBefore) {
      restoreDatabase(backup);
      console.log("  Veritabanı güncelleme öncesi yedeğe döndürüldü.");
    }
    if (wasRunning) {
      startServer(port);
      await waitHealthy(port, 90_000);
    }
    return fail(`Güncelleme yapılamadı, eski sürüm geri yüklendi (${oldCommit.slice(0, 7)}). Bu ekranın fotoğrafını Canberk'e gönderin.`);
  }
}

function fail(text) {
  console.error(`\n! ${text}`);
  return 1;
}

process.exitCode = await main();
// The window closes by itself: long enough to read that the old version is back.
if (auto && process.exitCode && process.stdout.isTTY) await sleep(6000);
