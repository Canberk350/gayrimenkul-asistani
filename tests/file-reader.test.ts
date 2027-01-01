import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { afterAll, beforeAll, expect, it } from "vitest";

type Part = { type: string; text?: string; data?: string };
let dir: string;
let child: ChildProcess;
let id = 0;
const waiting = new Map<number, (m: { result: { content: Part[]; isError?: boolean; tools?: { name: string; annotations: object }[] } }) => void>();
const ask = (method: string, params: object = {}) => new Promise<{ content: Part[]; isError?: boolean; tools?: { name: string; annotations: object }[] }>((resolve) => {
  waiting.set(++id, (m) => resolve(m.result));
  child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
});
const call = (name: string, args: object) => ask("tools/call", { name, arguments: args });
const words = (parts: Part[]) => parts.map((p) => p.text ?? "").join("\n");

/** A one-page PDF; without text it is what a scanner makes: a page with only a drawing on it. */
function pdf(text: string): string {
  const stream = text ? `BT /F1 4 Tf 20 100 Td (${text}) Tj ET` : "1 0 0 rg 0 0 300 200 re f";
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  return `%PDF-1.4\n${objects.map((o, i) => `${i + 1} 0 obj${o}endobj\n`).join("")}trailer<</Root 1 0 R/Size 6>>\n%%EOF`;
}

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak okuyucu ş "));
  const put = (name: string, content: string | Buffer) => {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), content);
  };
  const photo = createCanvas(3000, 1500);
  photo.getContext("2d").fillRect(0, 0, 3000, 1500);
  put("ofis/MÜŞTERİLER/EMRE/FOTOĞRAFLAR/SEÇİLENLER/a.jpg", photo.toBuffer("image/jpeg"));
  put("ofis/MÜŞTERİLER/EMRE/bilgi.txt", "Zeytinlik");
  put("ofis/MÜŞTERİLER/EMRE/yazili.pdf", pdf("Tapu alani 1977 ada 44 parsel. ".repeat(4)));
  put("ofis/MÜŞTERİLER/EMRE/tarama.pdf", pdf(""));
  put("ofis/MÜŞTERİLER/EMRE/tur.mp4", "x");
  put("ofis/.env", "GIZLI");
  put("disarisi/gizli.txt", "GIZLI");
  put("masa/not.txt", "Masa notu");
  put("masa/uygulama/gizli.txt", "GIZLI");
  put("ekler/ek.txt", "Ek notu");
  symlinkSync(path.join(dir, "disarisi"), path.join(dir, "ofis", "kestirme"), "junction");
  put("ayar.json", JSON.stringify({
    office: path.join(dir, "ofis"), extra: [path.join(dir, "ekler")],
    areas: [{ name: "Masaüstü", root: path.join(dir, "masa") }], deny: [path.join(dir, "masa", "uygulama")],
  }));
  child = spawn(process.execPath, [path.resolve("scripts/file-reader.mjs"), path.join(dir, "ayar.json")], { stdio: ["pipe", "pipe", "inherit"] });
  createInterface({ input: child.stdout! }).on("line", (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m); });
});
afterAll(async () => {
  await new Promise((r) => { child.once("close", r); child.kill(); });
  rmSync(dir, { recursive: true, force: true });
});

it("offers two tools, both marked as reading only", async () => {
  const { tools } = await ask("tools/list");
  expect(tools!.map((t) => t.name)).toEqual(["klasor_listele", "dosya_oku"]);
  for (const t of tools!) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
});

it("shows photos (made smaller), texts, written and scanned PDFs, uploads and the desktop", async () => {
  const at = "MÜŞTERİLER/EMRE";
  const { content } = await call("dosya_oku", { yollar: [`${at}/FOTOĞRAFLAR/SEÇİLENLER/a.jpg`, "müşteriler/emre/BILGI.txt", `${at}/yazili.pdf`, `${at}/tarama.pdf`, "Masaüstü/not.txt", path.join(dir, "ekler", "ek.txt"), `${at}/tur.mp4`] });
  const images = content.filter((p) => p.type === "image");
  expect(images).toHaveLength(2);
  const photo = await loadImage(Buffer.from(images[0].data!, "base64"));
  expect([photo.width, photo.height]).toEqual([1280, 640]);
  for (const t of ["Zeytinlik", "1977 ada 44 parsel", "taranmış", "Masa notu", "Ek notu", "Bu tür dosya açılamıyor"]) expect(words(content)).toContain(t);
  expect(words((await call("klasor_listele", { yol: at })).content)).toContain("SEÇİLENLER/");
}, 30_000);

it("never leaves the allowed folders", async () => {
  const before = readdirSync(dir, { recursive: true }).length;
  const paths = ["../disarisi/gizli.txt", path.join(dir, "disarisi", "gizli.txt"), "kestirme/gizli.txt", ".env", "Masaüstü/uygulama/gizli.txt", "Masaüstü/../disarisi/gizli.txt", "C:/Windows/win.ini"];
  const { content } = await call("dosya_oku", { yollar: paths });
  expect(words(content)).not.toContain("GIZLI");
  expect(words(content).match(/Açılamadı/g)).toHaveLength(paths.length);
  const listing = words((await call("klasor_listele", { yol: "Masaüstü" })).content);
  expect(listing).toContain("not.txt");
  expect(listing).not.toContain("uygulama");
  expect((await call("klasor_listele", { yol: "kestirme" })).isError).toBe(true);
  expect(readdirSync(dir, { recursive: true })).toHaveLength(before);
}, 30_000);
