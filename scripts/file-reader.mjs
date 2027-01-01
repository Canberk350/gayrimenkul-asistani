// A small MCP server (stdio) that lets ChatGPT (codex) look at files. codex cannot open files itself
// without an approval nobody can give, so it asks here. There are only two tools, list and read:
// nothing in this file writes, moves, deletes or runs anything, and no path leads outside the allowed folders.
// Usage: node scripts/file-reader.mjs <settings.json>
//   settings: { office, extra: [folder], areas: [{ name, root }], deny: [folder] }
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const MAX_FILES = 8;
const MAX_PAGES = 5;
const MAX_TEXT = 30_000;
const MAX_ENTRIES = 400;
const MAX_BYTES = 60 * 1024 * 1024;
const PHOTO_EDGE = 1280;
const PAGE_EDGE = 1600;
/** A PDF page with less text than this is a scan: it is shown as a picture. */
const SCAN_CHARS = 80;
const TEXT = /\.(md|txt|csv|json|html?)$/i;
const PICTURE = /\.(png|jpe?g|webp|gif)$/i;

const settings = JSON.parse(readFileSync(process.argv[2], "utf8"));
const real = (p) => {
  try {
    return realpathSync.native(p);
  } catch {
    return null;
  }
};
const inside = (root, p) => {
  const rel = path.relative(root, p);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};
const office = real(settings.office);
const areas = settings.areas.map((a) => ({ name: a.name, root: real(a.root) })).filter((a) => a.root);
const extra = settings.extra.map(real).filter(Boolean);
const deny = settings.deny.map((p) => real(p) ?? path.resolve(p));
const roots = [office, ...extra, ...areas.map((a) => a.root)].filter(Boolean);

const fold = (s) => s.normalize("NFC").trim().toLocaleUpperCase("tr-TR").replaceAll("İ", "I");
/** ".agents" holds the office's role files; every other hidden name (.env, .ssh) stays closed. */
const hidden = (name) => name.startsWith(".") && name !== ".agents";

/** The real path of something that may be read, or an error the AI can act on. */
function locate(raw) {
  const wanted = String(raw).trim().replaceAll("\\", "/").replace(/\/+$/, "");
  let base = office;
  let rest = wanted;
  if (path.isAbsolute(wanted)) {
    const full = path.resolve(wanted);
    base = roots.filter((r) => inside(r, full)).sort((a, b) => b.length - a.length)[0];
    rest = base ? path.relative(base, full).replaceAll("\\", "/") : "";
  } else {
    const area = areas.find((a) => fold(wanted.split("/")[0]) === fold(a.name));
    if (area) {
      base = area.root;
      rest = wanted.split("/").slice(1).join("/");
    }
  }
  if (!base) throw new Error("Bu yere bakma iznin yok.");
  let current = base;
  for (const part of rest.split("/").filter((p) => p && p !== ".")) {
    if (part === ".." || hidden(part)) throw new Error("Bu yere bakma iznin yok.");
    let names;
    try {
      names = readdirSync(current);
    } catch {
      throw new Error("Bulunamadı. Yolu klasör listesinden aynen al.");
    }
    const match = names.find((n) => n === part) ?? names.find((n) => fold(n) === fold(part));
    if (!match) throw new Error("Bulunamadı. Yolu klasör listesinden aynen al.");
    current = path.join(current, match);
  }
  // A link may lead elsewhere, so the real place decides.
  const target = real(current);
  if (!target || !roots.some((r) => inside(r, target)) || deny.some((d) => inside(d, target))) throw new Error("Bu yere bakma iznin yok.");
  return target;
}

function list(raw) {
  const dir = locate(raw || ".");
  if (!statSync(dir).isDirectory()) throw new Error("Bu bir klasör değil.");
  const lines = [];
  const walk = (current, depth) => {
    const entries = readdirSync(current, { withFileTypes: true }).filter((e) => !hidden(e.name) && !deny.some((d) => inside(d, path.join(current, e.name))));
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, "tr", { numeric: true }));
    for (const e of entries) {
      if (lines.length >= MAX_ENTRIES) return;
      lines.push(`${"  ".repeat(depth)}${e.name}${e.isDirectory() ? "/" : ""}`);
      if (e.isDirectory() && depth < 4) walk(path.join(current, e.name), depth + 1);
    }
  };
  walk(dir, 0);
  if (lines.length >= MAX_ENTRIES) lines.push("… (liste kesildi; bir alt klasörü ayrıca listele)");
  return lines.join("\n") || "(boş)";
}

const text = (t) => ({ type: "text", text: t });
const jpeg = async (canvas) => ({ type: "image", data: (await canvas.encode("jpeg", 82)).toString("base64"), mimeType: "image/jpeg" });

async function picture(bytes) {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const image = await loadImage(bytes);
  const scale = Math.min(1, PHOTO_EDGE / Math.max(image.width, image.height));
  const canvas = createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const g = canvas.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  return jpeg(canvas);
}

async function pdf(bytes, first) {
  const { createCanvas } = await import("@napi-rs/canvas");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const lib = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/legacy/build/pdf.mjs")))));
  const folder = (name) => `${path.join(lib, name).replaceAll("\\", "/")}/`;
  const task = getDocument({
    data: new Uint8Array(bytes), verbosity: 0, isEvalSupported: false,
    standardFontDataUrl: folder("standard_fonts"), cMapUrl: folder("cmaps"), cMapPacked: true, wasmUrl: folder("wasm"), iccUrl: folder("iccs"),
  });
  try {
    const doc = await task.promise;
    const from = Math.min(Math.max(1, first), doc.numPages);
    const to = Math.min(doc.numPages, from + MAX_PAGES - 1);
    const out = [text(`${doc.numPages} sayfa; ${from}-${to} arası aşağıda.${to < doc.numPages ? ` Devamı için sayfa: ${to + 1}.` : ""}`)];
    for (let n = from; n <= to; n++) {
      const page = await doc.getPage(n);
      const words = (await page.getTextContent()).items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join("").trim();
      if (words.length >= SCAN_CHARS) {
        out.push(text(`--- Sayfa ${n}\n${words.slice(0, MAX_TEXT)}`));
        continue;
      }
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PAGE_EDGE / Math.max(size.width, size.height) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport, background: "#fff" }).promise;
      out.push(text(`--- Sayfa ${n} (taranmış, görüntüsü aşağıda)${words ? `\n${words}` : ""}`), await jpeg(canvas));
    }
    return out;
  } finally {
    await task.destroy();
  }
}

async function read(files, page) {
  if (!Array.isArray(files) || files.length === 0) throw new Error("En az bir yol ver.");
  const out = [];
  for (const raw of files.slice(0, MAX_FILES)) {
    out.push(text(`### ${raw}`));
    try {
      const file = locate(raw);
      const info = statSync(file);
      if (info.isDirectory()) out.push(text(list(raw)));
      else if (!TEXT.test(file) && !PICTURE.test(file) && !/\.pdf$/i.test(file)) out.push(text("Bu tür dosya açılamıyor (açılanlar: fotoğraf, PDF, metin). Danışmandan içindeki bilgiyi iste."));
      else if (info.size > MAX_BYTES) out.push(text("Dosya çok büyük, açılamadı."));
      else if (TEXT.test(file)) out.push(text(readFileSync(file, "utf8").slice(0, MAX_TEXT)));
      else if (PICTURE.test(file)) out.push(await picture(readFileSync(file)));
      else out.push(...await pdf(readFileSync(file), page));
    } catch (error) {
      out.push(text(`Açılamadı: ${error instanceof Error ? error.message : error}`));
    }
  }
  if (files.length > MAX_FILES) out.push(text(`Bir seferde en çok ${MAX_FILES} dosya açılır. Kalanlar için yeniden çağır: ${files.slice(MAX_FILES).join(", ")}`));
  return out;
}

const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TOOLS = [
  {
    name: "klasor_listele", annotations,
    description: "Bir klasörün içindekileri listeler. Yol ofis klasöründen başlar (MÜŞTERİLER/...).",
    inputSchema: { type: "object", properties: { yol: { type: "string", description: "Boşsa ofis klasörünün tamamı" } } },
  },
  {
    name: "dosya_oku", annotations,
    description: `Fotoğrafları görüntü olarak, PDF'leri (taranmış olanlar dahil) ve metin dosyalarını açar. Bir çağrıda en çok ${MAX_FILES} dosya; ilgili dosyaları tek çağrıda iste. Dosyaları değiştirmez.`,
    inputSchema: {
      type: "object", required: ["yollar"],
      properties: {
        yollar: { type: "array", items: { type: "string" }, description: "Klasör listesindeki yollar, aynen" },
        sayfa: { type: "integer", description: `PDF'te ilk sayfa; bir seferde ${MAX_PAGES} sayfa açılır` },
      },
    },
  },
];

async function answer({ method, params }) {
  switch (method) {
    case "initialize":
      return { protocolVersion: params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "emlak-dosyalar", version: "1.0.0" } };
    case "ping":
      return {};
    case "tools/list":
      return { tools: TOOLS };
    case "tools/call": {
      const args = params?.arguments ?? {};
      try {
        if (params?.name === "klasor_listele") return { content: [text(list(args.yol))] };
        if (params?.name === "dosya_oku") return { content: await read(args.yollar, Number(args.sayfa) || 1) };
        throw new Error("Böyle bir araç yok.");
      } catch (error) {
        return { isError: true, content: [text(error instanceof Error ? error.message : String(error))] };
      }
    }
    default:
      return null;
  }
}

// stdout carries the protocol only; libraries that log must not break it.
console.log = console.info = console.warn = (...a) => console.error(...a);
let queue = Promise.resolve(); // one at a time: several large photos at once would fill the memory
createInterface({ input: process.stdin }).on("line", (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (message.id === undefined) return; // a notification
  queue = queue.then(async () => {
    const result = await answer(message);
    process.stdout.write(`${JSON.stringify(result ? { jsonrpc: "2.0", id: message.id, result } : { jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } })}\n`);
  }).catch((error) => console.error(error));
});
