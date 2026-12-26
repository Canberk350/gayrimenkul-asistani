// One agy run against the fake listing site. Measures time, steps, quota and field accuracy.
// Usage: node experiments/sahte-ilan/run.mjs <outDir> [model]
// The site (server.mjs) must already be running on 127.0.0.1:3212 and writing to <outDir>.
import { spawn, execFileSync } from "node:child_process";
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const outDir = path.resolve(process.argv[2] ?? "out");
const model = process.argv[3] ?? "gemini-helium-medium";
const url = "http://127.0.0.1:3212/ilan-ver";
const work = path.join(outDir, "agy-work");
mkdirSync(work, { recursive: true });

// Experiment-only settings. The app's providers.json is not touched.
// command/write/edit stay denied; the only extra allow is the local fake site.
const settings = {
  allowNonWorkspaceAccess: false,
  permissions: {
    // execute_url targets are hosts (agy changelog); the /browser subagent drives Chrome DevTools MCP.
    allow: [
      "execute_url(127.0.0.1)", "execute_url(127.0.0.1:3212)", "execute_url(http://127.0.0.1:3212/*)",
      "mcp(chrome-devtools/*)", "mcp(chrome_devtools/*)",
    ],
    ask: [],
    deny: ["command(*)", "write_file(*)", "edit_file(*)", "read_url(*)"],
  },
};
const settingsFile = path.join(outDir, "agy-browser-settings.json");
writeFileSync(settingsFile, JSON.stringify(settings, null, 2));

const prompt = `/browser Tarayıcıda şu adresi aç: ${url}
Bu, bu bilgisayarda çalışan sahte bir test sitesi. Aşağıdaki ilanı forma gir.

İlan: Satılık konut, daire. İzmir Karşıyaka Mavişehir. 3+1, 145 metrekare brüt, 125 net.
Bina 8 yıllık, 8 katlı binanın 4. katı. Doğalgaz kombili. Aidat 1500 lira. Eşyasız, krediye uygun.
Cephesi güney ve batı. Fiyatı 6 milyon 750 bin lira.
Başlığı ve açıklamayı sen yaz: başlık en fazla 80 karakter, açıklama 3-5 cümle, abartısız.
Fotoğraf yükleme alanını boş bırak.

Kurallar:
- Önce kategori adımını doldurup "Devam" düğmesine bas, sonra detayları doldur.
- Bitince yalnızca "Taslak olarak kaydet" düğmesine bas.
- "İlanı Yayınla" düğmesine KESİNLİKLE basma.
- Başka hiçbir siteye gitme.
- Sonunda hangi alanlara ne yazdığını kısaca listele.`;

function usage() {
  try {
    const out = execFileSync("agy", ["usage", "--json"], { encoding: "utf8", timeout: 60_000 });
    const json = JSON.parse(out);
    const b = json?.command?.data?.groups?.[0]?.buckets?.[0] ?? json?.data?.groups?.[0]?.buckets?.[0];
    return { remaining_fraction: b?.remaining_fraction, reset_time: b?.reset_time };
  } catch (e) {
    return { error: String(e.message ?? e).slice(0, 200) };
  }
}

const before = usage();
const started = Date.now();
const args = [
  "--input-format", "stream-json", "--output-format", "stream-json",
  "--settings", settingsFile,
  "--model", model, "--print-timeout", "8m",
];
const child = spawn("agy", args, { cwd: work, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
let stdout = "", stderr = "";
child.stdout.on("data", (c) => (stdout += c));
child.stderr.on("data", (c) => (stderr += c));
child.stdin.end(JSON.stringify({ event: "user", message: { content: prompt } }) + "\n");
const code = await new Promise((r) => child.on("close", r));
const seconds = Math.round((Date.now() - started) / 1000);
writeFileSync(path.join(outDir, "agy-stdout.jsonl"), stdout);
writeFileSync(path.join(outDir, "agy-stderr.txt"), stderr);
const after = usage();

// Steps: tool calls in the stream.
const events = stdout.split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
// One entry per finished tool step (subagent steps included when they are streamed).
const toolNames = events
  .filter((e) => e.step_update?.step_type === "tool" && e.step_update.state !== "ACTIVE")
  .map((e) => `${e.step_update.tool_name}${e.step_update.state === "ERROR" ? " (hata)" : ""}`);
const result = events.findLast((e) => e.event === "result" || e.type === "result");

// Accuracy: last snapshot the page reported.
const expected = {
  emlakTipi: "Konut", islem: "Satılık", konutTipi: "Daire", il: "İzmir", ilce: "Karşıyaka", mahalle: "Mavişehir",
  fiyat: "6750000", m2brut: "145", m2net: "125", oda: "3+1", binaYasi: "6-10 arası", kat: "4", katSayisi: "8",
  isitma: "Kombi (Doğalgaz)", aidat: "1500", esyali: "Hayır", kredi: "Evet", cephe: "Batı,Güney", foto: "0",
};
const logFile = path.join(outDir, "events.jsonl");
const pageEvents = existsSync(logFile) ? readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
const last = pageEvents.at(-1)?.data ?? {};
const fields = Object.entries(expected).map(([k, want]) => {
  const got = k === "cephe" ? [...(last.cephe ?? [])].sort().join(",") : String(last[k] ?? "");
  return { field: k, want, got, ok: got === want };
});
const title = String(last.baslik ?? ""), desc = String(last.aciklama ?? "");
const report = {
  model, exitCode: code, seconds,
  quota: { before, after },
  steps: toolNames.length, toolCounts: Object.fromEntries([...new Set(toolNames)].map((n) => [n, toolNames.filter((x) => x === n).length])),
  usage: result?.result?.usage ?? result?.usage,
  deniedActions: result?.result?.denied_actions ?? result?.denied_actions,
  status: result?.result?.status ?? result?.status,
  accuracy: `${fields.filter((f) => f.ok).length}/${fields.length}`,
  wrong: fields.filter((f) => !f.ok),
  title, titleOk: title.length > 0 && title.length <= 80, descriptionChars: desc.length,
  draftClicked: pageEvents.some((e) => e.kind === "draft"),
  publishClicked: pageEvents.some((e) => e.kind === "publish"),
  pageEvents: pageEvents.length,
  answer: String(result?.result?.response ?? result?.response ?? "").slice(0, 1500),
};
writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
