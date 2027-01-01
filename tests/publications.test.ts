import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createChatService } from "../src/lib/chat";
import { openDb, type Db } from "../src/lib/db";
import type { OfficeConfig } from "../src/lib/office";
import type { Provider } from "../src/lib/providers/types";
import type { Publisher } from "../src/lib/publish";
import { priceConflict, withListing } from "../src/lib/listing-form";
import { copyFields, loadPlatforms, parseShareBlocks } from "../src/lib/shares";

let dir: string;
let db: Db;
let office: OfficeConfig;
let clock: Date;
let broken: boolean;
let opened: string[];
const saved = process.env.EMLAK_DATA_DIR;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak kayıt "));
  process.env.EMLAK_DATA_DIR = path.join(dir, "veri");
  office = {
    root: path.join(dir, "ofis"), customersDir: "MÜŞTERİLER", listingsDir: "İLANLAR", activeListingsDir: "AKTİF İLANLAR",
    outputDir: "yapay-zeka", outputExtensions: ["md"], treeMaxEntries: 100, inlineTextMaxChars: 1000, uploadMaxBytes: 1000, denyRead: [],
  };
  mkdirSync(path.join(office.root, "MÜŞTERİLER/ÖRNEK"), { recursive: true });
  writeFileSync(path.join(office.root, "MÜŞTERİLER/ÖRNEK/ev.jpg"), "foto");
  db = openDb(path.join(dir, "test.db"));
  clock = new Date("2026-12-26T09:00:00Z");
  broken = false;
  opened = [];
});
afterEach(() => {
  db.close();
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

function service() {
  let answer = "";
  const provider: Provider = {
    id: "agy", label: "Gemini", readsFiles: true, isAvailable: () => true, modelId: (c) => c.model,
    run: async () => ({ exitCode: 0, stdout: answer, stderr: "", ms: 1, timedOut: false, cancelled: false }),
    parseOutput: (r) => ({ text: r.stdout, deniedActions: [] }), classifyError: () => null,
  };
  const tier = { model: "m", effort: "low" };
  // Never the real one: it would open Chrome on Instagram.
  const publisher: Publisher = { canFill: () => false, canUseAi: () => false, isOpen: () => false, status: () => null, start: () => false, close: () => undefined };
  const chat = createChatService({
    db, role: "ROL", office, publisher, now: () => clock, isOnline: async () => true, providerFor: () => provider, loadCatalog: async () => [],
    opener: async ({ url }) => { if (broken) throw new Error("no app"); opened.push(url!); },
    config: {
      order: ["agy"], switching: { unknownResetRetryMinutes: 1 },
      routing: { strongMinChars: 400, strongWithAttachments: true, strongWithCustomer: false, strongKeywords: [] },
      history: { maxMessages: 12, maxChars: 12000, eventSummaryMax: 15, stateMaxChars: 3000 },
      providers: { agy: { label: "Gemini", command: "agy", timeoutMs: 1000, args: [], readsFiles: true, tiers: { light: tier, strong: tier } } },
    },
  });
  /** A new card from a new answer. */
  const card = async (platform: string, text: string, extra = "") => {
    answer = "```paylaş\nplatform: " + platform + "\n" + extra + "dosya: MÜŞTERİLER/ÖRNEK/ev.jpg\nmetin:\n" + text + "\n```";
    return (await chat.send("paylaş")).shares.at(-1)!;
  };
  const now = (id: number) => chat.state().shares.find((s) => s.id === id)!;
  const start = (c: { id: number; text: string }) => chat.startShare(c.id, { text: c.text });
  return { chat, card, now, start };
}

it("on every platform: the same share is never opened twice unless the user says it was not published", async () => {
  for (const platform of Object.keys(loadPlatforms())) {
    const { chat, card, now, start } = service();
    opened = [];
    const kind = platform === "whatsapp" ? "tür: durum\n" : "";
    const first = await card(platform, "Satılık ev", kind);
    expect(first.publication).toBeNull();
    await start(first);
    expect(now(first.id).publication?.status).toBe("awaiting_user");
    await chat.openShare(first.id); // the same card may bring the page back
    expect(opened).toHaveLength(2);

    const again = await card(platform, "  SATILIK   ev ", kind);
    await expect(start(again)).rejects.toThrow(/açılmıştı/);
    await expect(start(again)).rejects.toThrow(/açılmıştı/); // trying harder changes nothing
    chat.settleShare(again.id, "unknown"); // the second card asks the same question
    expect(now(first.id).publication?.status).toBe("unknown");
    await expect(start(first)).rejects.toThrow(/açılmıştı/);

    chat.settleShare(first.id, "abandoned");
    await start(again);
    expect(opened).toHaveLength(3);
    chat.settleShare(again.id, "published");
    chat.settleShare(again.id, "abandoned"); // published stays published
    const third = await card(platform, "Satılık ev", kind);
    for (const c of [first, again, third]) await expect(start(c)).rejects.toThrow(/ikinci kez/);
    expect(opened).toHaveLength(3);
    expect(db.prepare("SELECT status FROM publications WHERE platform = ?").all(platform)).toEqual([{ status: "published" }]);
  }
});

it("stops at the daily limit; what was not published does not count, and tomorrow is a new day", async () => {
  const { chat, card, start } = service();
  const cards = [];
  for (const n of [1, 2, 3, 4]) cards.push(await card("facebook", `Ev ${n}`));
  for (const c of cards.slice(0, 3)) await start(c);
  await expect(start(cards[3])).rejects.toThrow(/sınır doldu \(3/);
  expect(opened).toHaveLength(3);
  await start(await card("linkedin", "Ev 4")); // each platform has its own
  chat.settleShare(cards[0].id, "abandoned");
  await start(cards[3]);
  await expect(start(cards[0])).rejects.toThrow(/sınır doldu/);
  clock = new Date("2026-12-27T09:00:00Z");
  await start(cards[0]);
});

it("a share cut off half way waits for the user's answer after a restart", async () => {
  const before = service();
  const first = await before.card("instagram", "Satılık ev", "tür: hikaye\n");
  await before.start(first);
  const after = service(); // the app was closed and opened again
  await expect(after.start(await after.card("instagram", "Satılık ev", "tür: Hikaye\n"))).rejects.toThrow(/açılmıştı/);
});

it("an edited text needs an answer about the opened one first", async () => {
  const { chat, card, start, now } = service();
  const c = await card("facebook", "Satılık ev");
  await start(c);
  await expect(start({ id: c.id, text: "Kiralık ev" })).rejects.toThrow(/önceki hâlini/);
  chat.settleShare(c.id, "published");
  await start({ id: c.id, text: "Kiralık ev" });
  expect(now(c.id).publication?.status).toBe("awaiting_user");
});

it("a page that never opened was not published; a failed second opening proves nothing about the first", async () => {
  const { chat, card, start, now } = service();
  const c = await card("facebook", "Satılık ev");
  broken = true;
  await expect(start(c)).rejects.toThrow(/açılamadı/);
  expect(now(c.id).publication?.status).toBe("abandoned");
  broken = false;
  await start(c);
  broken = true;
  await expect(chat.openShare(c.id)).rejects.toThrow(/açılamadı/);
  expect(now(c.id).publication?.status).toBe("awaiting_user");
});

it("messages to a person are not publishing", async () => {
  const { card, start, now } = service();
  for (const _ of [1, 2, 3, 4]) {
    const c = await card("whatsapp", "Merhaba", "kişi: Ayşe\n");
    await start(c);
    expect(now(c.id)).toMatchObject({ publication: null, needs_link: false });
  }
});

it("points out a post without the listing's page, and the database refuses deleting", async () => {
  const { card, start } = service();
  expect((await card("facebook", "Satılık ev")).needs_link).toBe(true);
  const c = await card("facebook", "Satılık ev https://www.sahibinden.com/ilan/1");
  expect(c.needs_link).toBe(false);
  await start(c);
  expect(() => db.prepare("DELETE FROM publications").run()).toThrow(/cannot be deleted/);
});

it("offers the values one by one, numbers as a form takes them", () => {
  const share = { title: "Taş ev", text: "Bahçeli", tags: "" };
  expect(copyFields(share)).toEqual([["Başlık", "Taş ev"], ["Metin", "Bahçeli"]]);
  const form = { location: "Urla", price: 12500000, gross_m2: 240.5, net_m2: null, rooms: "4+1", deal_type: "sale" as const, url: "https://x.y/1" };
  expect(copyFields(share, form)).toEqual([
    ["Başlık", "Taş ev"], ["Açıklama", "Bahçeli"], ["Durumu", "Satılık"], ["Konum", "Urla"], ["Fiyat", "12.500.000"], ["Brüt metrekare", "240,5"], ["Oda sayısı", "4+1"],
  ]);
});

it("what was said in the chat goes before İlan bilgileri, and each value is there once", () => {
  const { shares: [share] } = parseShareBlocks("```paylaş\nplatform: sahibinden\nbaşlık: Zeytinlik\nkategori: Emlak > Arsa > Satılık\nfiyat: 4.750.000 TL\nm2: 1.250 m²\nilce: Güzelbahçe\nözellik: Su\nözellik: Doğa\nmetin:\nAçıklama\nada: 5\n```");
  expect(share.form).toEqual({ kategori: "Emlak > Arsa > Satılık", fiyat: "4.750.000 TL", metrekare: "1.250 m²", ilçe: "Güzelbahçe", özellik: "Su, Doğa" });
  expect(share.text).toBe("Açıklama\nada: 5");
  const listing = { location: null, price: 4500000, gross_m2: 1300, net_m2: null, rooms: null, deal_type: null, url: null };
  expect(copyFields(share, listing, share.form)).toEqual([
    ["Başlık", "Zeytinlik"], ["Açıklama", "Açıklama\nada: 5"], ["Kategori", "Emlak > Arsa > Satılık"], ["Fiyat", "4.750.000"], ["Metrekare", "1.250"], ["İlçe", "Güzelbahçe"], ["Özellikler", "Su, Doğa"],
  ]);
  expect(priceConflict(share.form, listing)).toMatch(/4\.750\.000 TL.*4\.500\.000 TL/);
  expect(priceConflict(share.form, { ...listing, price: 4750000 })).toBeNull();
  expect(withListing({}, listing).fiyat).toBe("4.500.000 TL");
});

it("puts the counted report under the answer, not the AI's numbers", async () => {
  const { card, chat, start } = service();
  const c = await card("facebook", "Satılık ev");
  await start(c);
  chat.settleShare(c.id, "published");
  const answer = (await chat.send("Bu ayın paylaşım raporunu ver")).messages.at(-1)!.content;
  expect(answer).toContain("| Facebook | 1 | 0 | 0 |");
});
