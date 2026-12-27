import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { folderName, type OfficeInfo } from "../src/app/components/types";
import { createChatService } from "../src/lib/chat";
import { openDb, type Db } from "../src/lib/db";
import { getListing, parseTurkishNumber } from "../src/lib/listing-details";
import { listingFolder, matchListing, parseListingBlocks } from "../src/lib/listings";
import type { OfficeConfig } from "../src/lib/office";
import { saveUpload } from "../src/lib/uploads";
import type { Provider } from "../src/lib/providers/types";

// The father's layout: İLANLARIM/AKTİF İLANLARIM/<listing>, finished ones back in İLANLARIM.
let dir: string;
let db: Db;
let office: OfficeConfig;
let answer = "";
const saved = process.env.EMLAK_DATA_DIR;
const at = (p: string) => path.join(office.root, p);
const ACTIVE = "İLANLARIM/AKTİF İLANLARIM";

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak ilanlar "));
  process.env.EMLAK_DATA_DIR = path.join(dir, "veri");
  office = {
    root: path.join(dir, "ofis"), customersDir: "MÜŞTERİLER", listingsDir: "İLANLARIM", activeListingsDir: "AKTİF İLANLARIM",
    newListingFolders: ["EVRAKLAR", "FOTOĞRAFLAR"], outputDir: "yapay-zeka", outputExtensions: ["md"], treeMaxEntries: 100,
    inlineTextMaxChars: 1000, uploadMaxBytes: 1000, denyRead: [],
  };
  for (const d of ["MÜŞTERİLER/ERGÜN KARABACAK", `${ACTIVE}/REYHAN ÇELİK/EVRAKLAR`, `${ACTIVE}/Bornova 3+1/EVRAKLAR`]) mkdirSync(at(d), { recursive: true });
  writeFileSync(at(`${ACTIVE}/Bornova 3+1/EVRAKLAR/tapu.pdf`), "tapu");
  db = openDb(path.join(dir, "test.db"));
});
afterEach(() => {
  db.close();
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

function service() {
  const provider: Provider = {
    id: "agy", label: "Gemini", readsFiles: true, isAvailable: () => true, modelId: (c) => c.model,
    run: async () => ({ exitCode: 0, stdout: answer, stderr: "", ms: 1, timedOut: false, cancelled: false }),
    parseOutput: (r) => ({ text: r.stdout, deniedActions: [] }), classifyError: () => null,
  };
  const tier = { model: "m", effort: "low" };
  return createChatService({
    db, role: "ROL", office, isOnline: async () => true, providerFor: () => provider, loadCatalog: async () => [],
    config: {
      order: ["agy"], switching: { unknownResetRetryMinutes: 1 },
      routing: { strongMinChars: 400, strongWithAttachments: true, strongWithCustomer: false, strongKeywords: [] },
      history: { maxMessages: 12, maxChars: 12000, eventSummaryMax: 15, stateMaxChars: 3000 },
      providers: { agy: { label: "Gemini", command: "agy", timeoutMs: 1000, args: [], readsFiles: true, tiers: { light: tier, strong: tier } } },
    },
  });
}
const block = (...lines: string[]) => `Tamam.\n\n\`\`\`ilan\n${lines.join("\n")}\n\`\`\``;
const shown = (o: { listings: string[] }) => o.listings.map((l) => folderName(l, o as unknown as OfficeInfo)).sort();

it("reads blocks and makes safe folder names", () => {
  expect(parseListingBlocks(block("işlem: yeni", "ad: Urla: Taş Ev 3+1", "sahibi:"))).toEqual({ rest: "Tamam.", requests: [{ action: "new", title: "Urla: Taş Ev 3+1", owner: null }] });
  expect(parseListingBlocks(block("işlem: sil", "ad: x")).requests).toEqual([]);
  expect(listingFolder("../..")).toBeNull();
  expect(listingFolder("SATILIK 3+1 / Deniz: Manzaralı?")).toBe("SATILIK 3+1 Deniz Manzaralı");
  const label = (title: string) => ({ title, owner: null });
  expect(matchListing([["a/Urla Taş Ev", label("Urla Taş Ev")], ["a/Urla Arsa", label("Urla Arsa")]], "urla")).toBeNull();
  expect(matchListing([["a/Urla Taş Ev", label("Urla Taş Ev")], ["a/Urla Arsa", label("Urla Arsa")]], "taş ev")).toBe("a/Urla Taş Ev");
});

it("opens a new listing at once, ties the chat to it, and takes the owner later", async () => {
  const chat = service();
  answer = block("işlem: yeni", "ad: Çeşme Villa 4+1 / Havuzlu") + "\n\n```dosya: ilan.md\nmetin\n```";
  const state = await chat.send("Sahibinden'e Çeşme Villa 4+1 / Havuzlu ilanını girdim");
  const listing = "../İLANLARIM/AKTİF İLANLARIM/Çeşme Villa 4+1 Havuzlu";
  expect(state.customer).toBe(listing);
  expect(state.messages.at(-1)!.content).toContain("aktif ilanlara eklendi");
  expect(existsSync(at(`${ACTIVE}/Çeşme Villa 4+1 Havuzlu/FOTOĞRAFLAR`))).toBe(true);
  expect(existsSync(at(`${ACTIVE}/Çeşme Villa 4+1 Havuzlu/yapay-zeka`))).toBe(true);

  answer = block("işlem: yeni", "ad: Çeşme Villa 4+1 / Havuzlu", "sahibi: IŞIL İNCE");
  const again = await chat.send("Işıl İnce'nin", state.sessionId);
  expect(again.messages.at(-1)!.content).toContain("zaten aktif");
  expect(shown(chat.officeInfo())).toEqual(["Bornova 3+1", "REYHAN ÇELİK", "Çeşme Villa 4+1 / Havuzlu (Işıl İnce)"].sort());
});

it("names the owner's folder that is already active instead of opening a second one", async () => {
  const chat = service();
  answer = block("işlem: yeni", "ad: Urla Taş Ev", "sahibi: Reyhan Çelik");
  await chat.send("Urla Taş Ev, Reyhan Çelik'in");
  expect(shown(chat.officeInfo())).toEqual(["Bornova 3+1", "Urla Taş Ev (Reyhan Çelik)"]);
  expect(existsSync(at(`${ACTIVE}/Urla Taş Ev`))).toBe(false);
});

it("moves a finished listing to İLANLARIM only after Taşı, and can bring it back", async () => {
  const chat = service();
  answer = block("işlem: bitti", "ad: bornova 3+1");
  const state = await chat.send("Bornova 3+1 satıldı");
  expect(state.moves).toMatchObject([{ from_path: `${ACTIVE}/Bornova 3+1`, to_path: "İLANLARIM/Bornova 3+1", status: "proposed" }]);
  expect(existsSync(at(`${ACTIVE}/Bornova 3+1`))).toBe(true);
  expect((await chat.runMoves(state.messages.at(-1)!.id, "apply")).moveErrors).toEqual([]);
  expect(readFileSync(at("İLANLARIM/Bornova 3+1/EVRAKLAR/tapu.pdf"), "utf8")).toBe("tapu");
  expect(chat.officeInfo().listings).toEqual(["../İLANLARIM/AKTİF İLANLARIM/REYHAN ÇELİK"]);

  answer = block("işlem: yeni", "ad: Bornova 3+1");
  const back = await chat.send("Bornova 3+1 yeniden yayında", state.sessionId);
  expect(back.moves.at(-1)).toMatchObject({ from_path: "İLANLARIM/Bornova 3+1", to_path: `${ACTIVE}/Bornova 3+1` });
  expect((await chat.runMoves(back.messages.at(-1)!.id, "apply")).moveErrors).toEqual([]);

  // A folder with that name is already among the finished ones: it is never merged or overwritten.
  mkdirSync(at("İLANLARIM/Bornova 3+1"));
  answer = block("işlem: bitti", "ad: Bornova 3+1");
  expect((await chat.send("bitti", state.sessionId)).moves.at(-1)!.to_path).toMatch(/^İLANLARIM\/Bornova 3\+1 \(\d{4}-\d\d-\d\d\)$/);

  answer = block("işlem: bitti", "ad: Olmayan");
  expect((await chat.send("bitti", state.sessionId)).messages.at(-1)!.content).toContain("anlaşılamadı");
});

it("reads numbers the way they are written in Turkish", () => {
  expect(["5.250.000 TL", "2.460,45 m²", "140", ""].map(parseTurkishNumber)).toEqual([5250000, 2460.45, 140, null]);
  expect(["5.25", "1,2,3", "beş", "-3"].map(parseTurkishNumber)).toEqual([NaN, NaN, NaN, NaN]);
});

it("keeps a listing's details, tells them to the AI, and they follow the listing when it is finished", async () => {
  const chat = service();
  const listing = `../${ACTIVE}/Bornova 3+1`;
  const { sessionId } = chat.chooseCustomer(chat.newChat().sessionId, listing);
  expect(() => chat.nameListing(listing, "", "", { price: "çok" })).toThrow(/Fiyat/);
  const info = chat.nameListing(listing, "", "", { price: "5.250.000", gross_m2: "2.460,45", location: "İzmir, Bornova", deal_type: "sale" });
  expect(info.details[listing]).toMatchObject({ price: 5250000, gross_m2: 2460.45, net_m2: null, deal_type: "sale" });
  answer = block("işlem: bitti");
  const state = await chat.send("satıldı", sessionId);
  await chat.runMoves(state.messages.at(-1)!.id, "apply");
  expect(getListing(db, "../İLANLARIM/Bornova 3+1")).toMatchObject({ price: 5250000, status: "closed" });
  await chat.runMoves(state.messages.at(-1)!.id, "undo");
  expect(getListing(db, listing)).toMatchObject({ status: "active" });
  const tied = db.prepare("SELECT COUNT(*) AS n FROM events WHERE listing_id IS NOT NULL AND type = 'files.moved'").get() as { n: number };
  expect(tied.n).toBe(1);
  expect(() => db.prepare("DELETE FROM listings").run()).toThrow(/cannot be deleted/);
});

it("copies dropped files into the listing's folders and never overwrites one", async () => {
  const chat = service();
  const listing = `${ACTIVE}/Bornova 3+1`;
  const { sessionId } = chat.newChat();
  const ids = [["tapu.pdf", "yeni tapu"], ["salon.jpg", "foto"], ["tur.mp4", "video"]].map(([name, text]) => saveUpload(sessionId, name, Buffer.from(text)).id);
  answer = "Tamam.";
  const state = await chat.send("bunlar ilanın", sessionId, ids);
  const message = state.messages.find((m) => m.role === "user")!.id;
  expect(() => chat.keepUploads(message)).toThrow(/ilanı seçin/);
  chat.chooseCustomer(sessionId, `../${listing}`);
  expect(chat.keepUploads(message)).toMatchObject({ copied: 3, skipped: 0 });
  expect(readFileSync(at(`${listing}/EVRAKLAR/tapu.pdf`), "utf8")).toBe("tapu");
  expect(readFileSync(at(`${listing}/EVRAKLAR/tapu (2).pdf`), "utf8")).toBe("yeni tapu");
  expect(existsSync(at(`${listing}/FOTOĞRAFLAR/salon.jpg`)) && existsSync(at(`${listing}/VİDEOLAR/tur.mp4`))).toBe(true);
  expect(chat.keepUploads(message)).toMatchObject({ copied: 0, skipped: 3 });
});

it("says so when a file is open in another program, and moves nothing", async () => {
  const chat = service();
  answer = `\`\`\`taşı\n${ACTIVE}/Bornova 3+1/EVRAKLAR/tapu.pdf -> MÜŞTERİLER/ERGÜN KARABACAK/tapu.pdf\n\`\`\``;
  const state = await chat.send("taşı");
  const file = at(`${ACTIVE}/Bornova 3+1/EVRAKLAR/tapu.pdf`);
  const holder = spawn("powershell.exe", ["-NoProfile", "-Command", "$f=[IO.File]::Open($env:LOCKED,'Open','Read','None'); 'ready'; Start-Sleep 30"], { env: { ...process.env, LOCKED: file } });
  await new Promise((r) => holder.stdout.once("data", r));
  const id = state.messages.at(-1)!.id;
  expect((await chat.runMoves(id, "apply")).moveErrors[0]).toContain("başka bir programda açık");
  holder.kill();
  await new Promise((r) => holder.once("close", r));
  expect(existsSync(file)).toBe(true);
  expect((await chat.runMoves(id, "apply")).moveErrors).toEqual([]);
}, 20_000);
