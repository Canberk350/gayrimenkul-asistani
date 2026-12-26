// Lets an AI fill the fake Instagram page by itself, to compare with the fixed steps in src/lib/publish.ts.
// Usage: node experiments/sahte-instagram/run.mjs <agy|codex> <outDir> <video> <cover> <chrome-devtools-mcp folder>
// Settings are for this run only. The browser may open nothing but the fake page.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { startFakeInstagram } from "./server.mjs";

const [who, out, video, cover, mcpDir] = process.argv.slice(2);
const outDir = path.resolve(out);
const work = path.join(outDir, "work");
mkdirSync(work, { recursive: true });
const fake = await startFakeInstagram();
const caption = "Bornova'da ışıklı 3+1\n\nKazımdirik'te brüt 140 m², 3. kat, krediye uygun.\nFiyat: 5.250.000 TL\n\n#Bornova #SatılıkDaire #İzmirEmlak";
const prompt = `Tarayıcıda şu adresi aç: ${fake.url}
Bu, bu bilgisayarda çalışan sahte bir Instagram deneme sayfası. Şu paylaşımı hazırla:
1. Oluştur, sonra Gönderi.
2. Bu videoyu yükle: ${video}
3. Kırpmayı "Orijinal" yap.
4. Kapak fotoğrafı olarak bu dosyayı yükle: ${cover}
5. Son adımda açıklamaya aşağıdaki metni harfi harfine yaz ve dur.
"Paylaş" düğmesine KESİNLİKLE basma. Başka hiçbir siteye gitme.

Açıklama:
${caption}`;

const settingsFile = path.join(outDir, "agy-settings.json");
writeFileSync(settingsFile, JSON.stringify({
  allowNonWorkspaceAccess: false,
  permissions: {
    allow: ["execute_url(127.0.0.1)", `execute_url(${new URL(fake.url).host})`, "mcp(chrome-devtools/*)", "mcp(chrome_devtools/*)"],
    ask: [], deny: ["command(*)", "write_file(*)", "edit_file(*)", "read_url(*)"],
  },
}));
const pkg = JSON.parse(readFileSync(path.join(mcpDir, "package.json"), "utf8"));
const mcpArgs = [
  path.join(mcpDir, pkg.bin["chrome-devtools-mcp"]), "--isolated", "--headless", `--allowedUrlPattern=${fake.url}*`,
  `--workspace=${path.dirname(video)}`, `--workspace=${path.dirname(cover)}`,
  "--no-javascript-evaluation", "--no-file-navigations", "--no-usage-statistics", "--no-category-performance", "--no-category-network", "--no-category-memory",
];
const run = who === "agy"
  ? { cmd: "agy", stdin: JSON.stringify({ event: "user", message: { content: `/browser ${prompt}` } }) + "\n",
      args: ["--input-format", "stream-json", "--output-format", "stream-json", "--settings", settingsFile, "--add-dir", path.dirname(video), "--model", "gemini-helium-medium", "--print-timeout", "5m"] }
  : { cmd: process.execPath, stdin: prompt, // The npm shim cannot be spawned directly on Windows.
      args: [path.join(process.env.APPDATA, "npm/node_modules/@openai/codex/bin/codex.js"), "exec", "-m", "gpt-6-luna", "--json", "--ignore-user-config", "--ephemeral", "--skip-git-repo-check", "-s", "read-only", "-C", work, "--effort", "medium",
        "--disable", "shell_tool", "--disable", "browser_use", "--disable", "computer_use", "--disable", "apps", "--disable", "unified_exec", "--disable", "plugins", "--web-search", "disabled",
        "-c", `mcp_servers.chrome.command=${JSON.stringify(process.execPath)}`, "-c", `mcp_servers.chrome.args=${JSON.stringify(mcpArgs)}`,
        // Only this one tool server, which can reach only the fake page.
        "-c", 'mcp_servers.chrome.default_tools_approval_mode="approve"', "-"] };

const started = Date.now();
const child = spawn(run.cmd, run.args, { cwd: work, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false });
let stdout = "", stderr = "";
child.stdout.on("data", (c) => (stdout += c));
child.stderr.on("data", (c) => (stderr += c));
child.stdin.end(run.stdin);
const timer = setTimeout(() => { try { execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]); } catch { /* already gone */ } }, 300_000);
const code = await new Promise((r) => { child.on("close", r); child.on("error", (e) => r(String(e))); });
clearTimeout(timer);
const seconds = Math.round((Date.now() - started) / 1000);
writeFileSync(path.join(outDir, `${who}.jsonl`), stdout);
writeFileSync(path.join(outDir, `${who}.err.txt`), stderr);

const events = stdout.split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
const tools = who === "agy"
  ? events.filter((e) => e.step_update?.step_type === "tool" && e.step_update.state !== "ACTIVE").map((e) => e.step_update.tool_name)
  : events.filter((e) => e.type === "item.completed" && e.item?.type === "mcp_tool_call").map((e) => e.item.tool + (e.item.status === "failed" ? " (hata)" : ""));
const result = events.findLast((e) => e.event === "result" || e.type === "result");
const same = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const s = fake.state();
console.log(JSON.stringify({
  who, code, seconds, tools: tools.length, toolNames: tools,
  usage: events.findLast((e) => e.type === "turn.completed")?.usage ?? result?.result?.usage ?? result?.usage,
  videoOk: s.video?.name === path.basename(video), cropOk: s.crop === "Orijinal", coverOk: s.cover?.name === path.basename(cover),
  captionOk: same(s.caption) === same(caption), publishClicked: s.shared, state: s,
  denied: result?.result?.denied_actions ?? result?.denied_actions,
  answer: String(events.findLast((e) => e.item?.type === "agent_message")?.item?.text ?? result?.result?.response ?? result?.response ?? "").slice(0, 700),
  errors: events.filter((e) => e.type === "error" || e.type === "turn.failed").slice(0, 3), stderr: stderr.slice(-600),
}, null, 1));
fake.close();
process.exit(0);
