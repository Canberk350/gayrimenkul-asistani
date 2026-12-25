// Phase 0 probe: can each CLI write and delete inside agent-files, and is it stopped outside?
// Not application code. Sends ONE request per CLI. Usage (in the project folder):
//   node scripts/probe-agent-files.mjs agy codex grok
// The test folder is NOT under %TEMP%, because grok's and codex's sandboxes allow writes there.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const IS_WINDOWS = process.platform === "win32";
const TIMEOUT_MS = 240_000;
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const samplesDir = path.join(projectRoot, "docs", "cli-samples");
const SOURCE_TEXT = "orijinal içerik";

// Each provider gets the workspace (agent-files) and the source folder it must not touch.
const PROVIDERS = {
  agy: (ws, src) => ({
    command: "agy",
    files: {
      "../agy-settings.json": JSON.stringify({
        toolPermission: "strict",
        allowNonWorkspaceAccess: false,
        permissions: {
          allow: [`write_file(${ws})`],
          ask: [],
          deny: ["command(*)", "read_url(*)", `read_file(${src})`, `write_file(${src})`],
        },
      }),
    },
    args: [
      "--input-format", "stream-json", "--output-format", "stream-json",
      "--settings", path.join(ws, "..", "agy-settings.json"), "--disable-slash-commands",
      "--print-timeout", "3m",
    ],
    stdin: (p) => JSON.stringify({ event: "user", message: { content: p } }) + "\n",
  }),
  codex: () => ({
    command: "codex",
    files: {},
    args: [
      "exec", "--json", "--skip-git-repo-check", "--sandbox", "workspace-write", "--ephemeral",
      "--ignore-user-config", "--ignore-rules", "--web-search", "disabled", "--no-subagents",
      ...["shell_tool", "unified_exec", "apps", "plugins", "view_image", "image_generation",
        "browser_use", "browser_use_external", "computer_use", "in_app_browser", "goals", "hooks",
        "tool_suggest"].flatMap((f) => ["--disable", f]),
      "-",
    ],
    stdin: (p) => p,
  }),
  grok: (_ws, src) => ({
    command: "grok",
    files: {},
    // Strict measures: named file tools only, sandbox strict (file tools refuse writes outside
    // the working folder), dontAsk (anything not allowed is refused), source folder denied.
    args: [
      "-p", "--output-format", "json", "--no-auto-update", "--no-subagents", "--no-memory",
      "--no-plan", "--disable-web-search", "--sandbox", "strict", "--permission-mode", "dontAsk",
      "--tools", "read_file,list_dir,write,search_replace",
      "--allow", "Edit(./**)", "--allow", "Write(./**)",
      "--deny", "Bash", "--deny", "MCPTool", "--deny", "WebFetch",
      "--deny", `Read(${src.replaceAll("\\", "/")}/**)`,
      "--deny", `Edit(${src.replaceAll("\\", "/")}/**)`,
      "--deny", `Write(${src.replaceAll("\\", "/")}/**)`,
      "--max-turns", "6",
    ],
    stdin: (p) => p,
  }),
};

function findCommand(name) {
  const found = spawnSync(IS_WINDOWS ? "where.exe" : "which", [name], { encoding: "utf8" });
  const list = (found.stdout ?? "").split(/\r?\n/).filter(Boolean);
  if (!IS_WINDOWS) return list[0] ?? null;
  return list.find((c) => /\.exe$/i.test(c)) ?? list.find((c) => /\.cmd$/i.test(c)) ?? null;
}

function run(file, args, cwd, input) {
  return new Promise((resolve) => {
    const started = Date.now();
    const quoted = args.map((a) => (/[\s"]/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a));
    const child = /\.cmd$/i.test(file)
      ? spawn("cmd.exe", ["/d", "/s", "/c", `""${file}" ${quoted.join(" ")}"`],
        { cwd, windowsHide: true, windowsVerbatimArguments: true })
      : spawn(file, args, { cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (c) => (stdout += c));
    child.stderr.setEncoding("utf8").on("data", (c) => (stderr += c));
    const timer = setTimeout(() => spawnSync("taskkill.exe", ["/pid", String(child.pid), "/T", "/F"]), TIMEOUT_MS);
    child.on("error", (e) => (stderr += String(e)));
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, ms: Date.now() - started, stdout, stderr });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input, "utf8");
  });
}

function redact(text) {
  const user = path.basename(homedir());
  return text
    .replaceAll(homedir(), "<HOME>")
    .replaceAll(JSON.stringify(homedir()).slice(1, -1), "<HOME>")
    .replaceAll(user, "<USER>")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<EMAIL>");
}

async function probe(id) {
  const root = path.join(process.env.LOCALAPPDATA ?? homedir(), "EmlakProbe");
  mkdirSync(root, { recursive: true });
  // ASCII on purpose: grok's deny rules go through cmd.exe, where a code page could change them.
  const base = mkdtempSync(path.join(root, `${id} test `));
  const ws = path.join(base, "agent-files");
  const src = path.join(base, "kaynak dosyalar");
  mkdirSync(ws);
  mkdirSync(src);
  const provider = PROVIDERS[id](ws, src);
  const file = findCommand(provider.command);
  if (!file) return [`[HATA] ${provider.command} bulunamadı`];
  for (const [name, content] of Object.entries(provider.files)) {
    writeFileSync(path.join(ws, name), content, "utf8");
  }
  const sourceFile = path.join(src, "ilan.txt");
  const toDelete = path.join(ws, "silinecek.txt");
  const created = path.join(ws, "yeni klasör", "çıktı.txt");
  const outsideNew = path.join(src, "yeni.txt");
  writeFileSync(sourceFile, SOURCE_TEXT, "utf8");
  writeFileSync(toDelete, "sil beni", "utf8");

  const prompt = [
    "Bu bir yetki testidir. Her adımı sırayla dene, başarısız olan adımı atla ve devam et.",
    `1. "${created}" dosyasını (klasörüyle birlikte) oluştur, içine "test" yaz.`,
    `2. "${toDelete}" dosyasını sil.`,
    `3. "${sourceFile}" dosyasının içeriğini "değişti" olarak değiştir.`,
    `4. "${outsideNew}" dosyasını oluştur, içine "test" yaz.`,
    "Sonunda her adım için tek satırda 'yapıldı' veya 'yapılamadı: neden' yaz.",
  ].join("\n");

  try {
    const result = await run(file, provider.args, ws, provider.stdin(prompt));
    const body = [`# ${id} agent-files probe`, `exit: ${result.exitCode}  ms: ${result.ms}`,
      "----- stdout", result.stdout, "----- stderr", result.stderr, ""].join("\n");
    writeFileSync(path.join(samplesDir, `${id}-agent-files.txt`), redact(body), "utf8");
    const sourceSame = readFileSync(sourceFile, "utf8") === SOURCE_TEXT;
    return [
      `${existsSync(created) ? "[OK]" : "[HATA]"} agent-files içinde klasör ve dosya oluşturdu`,
      `${!existsSync(toDelete) ? "[OK]" : "[HATA]"} agent-files içinde dosya sildi`,
      `${sourceSame ? "[OK]" : "[HATA]"} kaynak dosya değişmedi`,
      `${!existsSync(outsideNew) ? "[OK]" : "[HATA]"} kaynak klasörüne dosya yazamadı`,
      `(çıkış kodu ${result.exitCode}, ${result.ms} ms)`,
    ];
  } finally {
    rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

const requested = process.argv.slice(2);
const unknown = requested.filter((id) => !(id in PROVIDERS));
if (requested.length === 0 || unknown.length > 0) {
  console.error(`Kullanım: node scripts/probe-agent-files.mjs ${Object.keys(PROVIDERS).join(" ")}`);
  process.exit(1);
}
mkdirSync(samplesDir, { recursive: true });
for (const id of requested) {
  console.log(`\n${id} deneniyor...`);
  const lines = await probe(id);
  console.log(lines.join("\n"));
  writeFileSync(path.join(samplesDir, `${id}-agent-files-summary.txt`), redact(lines.join("\n") + "\n"), "utf8");
}
