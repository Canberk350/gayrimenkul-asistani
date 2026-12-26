import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openDb, type Db } from "../src/lib/db";
import { addEvent, addMessage, createChat, finishMessage, setCustomer } from "../src/lib/db/queries";
import { ensureListing, NO_DETAILS, saveDetails, getListing } from "../src/lib/listing-details";
import { NOTHING_FOUND, buildReport, reportHtml, reportMarkdown, reportRequest, validRange } from "../src/lib/reports";
import { ftsQuery, search } from "../src/lib/search";

let dir: string;
let db: Db;
let chat: number;
const folder = "../İLANLARIM/AKTİF İLANLARIM/Işıklı Ev";
const label = (p: string) => p.toUpperCase();

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak rapor "));
  db = openDb(path.join(dir, "test.db"));
  ensureListing(db, folder, "Işıklı Ev (sahibi: İbrahim ŞAHİN)");
  ensureListing(db, "../İLANLARIM/AKTİF İLANLARIM/Boş Arsa", "Boş Arsa");
  chat = createChat(db).id;
  setCustomer(db, chat, folder);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

let hash = 0;
function publication(listing: number | null, platform: string, status: string, day: string) {
  const m = addMessage(db, chat, { role: "assistant", content: "", status: "running" });
  const share = db.prepare("INSERT INTO shares (message_id, platform, title, text, files_json, created_at) VALUES (?, ?, 'Yeni ilan', '', '[]', ?)").run(m.id, platform, day).lastInsertRowid;
  db.prepare(
    "INSERT INTO publications (listing_id, platform, content_type, content_hash, share_id, status, day, created_at, updated_at) VALUES (?, ?, 'gönderi', ?, ?, ?, ?, ?, ?)",
  ).run(listing, platform, String(hash++), share, status, day, day, day);
}
const event = (type: string, detail: object, at: string) => {
  addEvent(db, chat, type, detail);
  return db.prepare("UPDATE events SET created_at = ? WHERE id = (SELECT MAX(id) FROM events)").run(at);
};

it("finds listings, messages and events whatever the case of the Turkish letters", () => {
  addMessage(db, chat, { role: "user", content: "IĞDIR'daki bahçeli evin İÇİNDE şömine var mı?", status: "done" });
  const answer = addMessage(db, chat, { role: "assistant", content: "", status: "running" });
  finishMessage(db, answer.id, "done", "Çiğli kıyısında ılık bir ev.");
  addMessage(db, chat, { role: "notice", content: "bahçe", status: "done" });
  addEvent(db, chat, "files.written", { paths: ["C:\\ofis\\yapay-zeka\\tanıtım metni.md"] });
  addEvent(db, chat, "chat.failed", { kind: "tanıtım" });

  for (const q of ["ığdır", "IĞDIR", "iğdir", "İĞDİR", "bahçe", "BAHÇELİ", "bahceli", "içinde ŞÖMİNE"]) {
    expect(search(db, q).messages.map((m) => m.snippet), q).toEqual(["IĞDIR'daki bahçeli evin İÇİNDE şömine var mı?"]);
  }
  for (const q of ["KIYI", "kiyi", "Ilık", "ÇİĞLİ"]) expect(search(db, q).messages, q).toHaveLength(1);
  for (const q of ["ışıklı", "IŞIKLI", "işikli", "ibrahim", "İBRAHİM", "şahin"]) expect(search(db, q).listings.map((l) => l.id), q).toEqual([1]);
  expect(search(db, "TANITIM").events).toMatchObject([{ sessionId: chat, text: "Hazırlanan dosya: tanıtım metni.md" }]);
  expect(search(db, "havuz")).toEqual({ listings: [], messages: [], events: [] });
});

it("follows a renamed listing and treats FTS syntax as plain words", () => {
  ensureListing(db, folder, "Taş Konak");
  expect(search(db, "ibrahim").listings).toEqual([]);
  expect(search(db, "konak").listings).toHaveLength(1);
  for (const q of ['"', "a* OR b", "NEAR(", "body:x", "'; DROP TABLE listings; --", "", "***"]) expect(() => search(db, q)).not.toThrow();
  expect(ftsQuery('taş" OR *')).toBe('"taş"* "OR"*');
});

it("reports exactly what the database holds, for the days asked", () => {
  saveDetails(db, 1, { ...NO_DETAILS, price: 5250000 });
  publication(1, "instagram", "published", "2026-12-01");
  publication(1, "instagram", "published", "2026-12-31");
  publication(1, "instagram", "unknown", "2026-12-10");
  publication(1, "facebook", "abandoned", "2026-12-10");
  publication(1, "facebook", "published", "2026-11-30");
  publication(null, "facebook", "published", "2026-12-05");
  event("files.written", { paths: ["a/bir.md", "a/iki.md"] }, "2026-11-30T21:00:00.000Z"); // 1 Aralık 00:00 in Istanbul
  event("files.written", { paths: ["a/üç.md"] }, "2026-12-31T21:00:00.000Z"); // already January there
  event("video.created", { path: "a/ev.mp4" }, "2026-12-31T20:59:59.000Z");
  const december = { from: "2026-12-01", to: "2026-12-31" };

  const one = buildReport(db, getListing(db, folder)!, december, label);
  expect(one.details).toContainEqual(["Fiyat", "5.250.000 TL"]);
  const rows = (title: string, r = one) => r.sections.find((s) => s.title === title)?.rows;
  expect(rows("Platformlara göre paylaşımlar")).toEqual([["INSTAGRAM", "2", "1", "0"], ["FACEBOOK", "0", "0", "1"]]);
  expect(rows("Paylaşım listesi")).toHaveLength(4);
  expect(rows("Dosyalar ve videolar")).toEqual([
    ["1 Aralık 2026", "Hazırlanan dosya: bir.md, iki.md"], ["31 Aralık 2026", "Hazırlanan video: ev.mp4"],
  ]);

  const all = buildReport(db, null, december, label);
  expect(rows("İlanlara göre", all)).toEqual([["Işıklı Ev (sahibi: İbrahim ŞAHİN)", "2", "2", "1"]]);
  expect(rows("Platformlara göre paylaşımlar", all)).toEqual([["INSTAGRAM", "2", "1", "0"], ["FACEBOOK", "1", "0", "1"]]);
  expect(rows("Paylaşım listesi", all)!.map((r) => r[1])).toContain("İlan seçilmemiş");
});

it("says nothing was found instead of making something up, and keeps markup out of the PDF", () => {
  const empty = buildReport(db, getListing(db, "../İLANLARIM/AKTİF İLANLARIM/Boş Arsa")!, { from: "2026-12-01", to: "2026-12-31" }, label);
  expect(empty.sections).toEqual([]);
  expect(reportMarkdown(empty)).toContain(NOTHING_FOUND);
  expect(reportHtml(empty, "x")).toContain(NOTHING_FOUND);
  expect(reportHtml({ ...empty, title: "<img src=x>" }, "x")).not.toContain("<img");
  expect(validRange({ from: "2026-02-30", to: "2026-03-01" })).toBe(false);
  expect(validRange({ from: "2026-03-02", to: "2026-03-01" })).toBe(false);
});

it("knows a request for a report from a report in a file", () => {
  const today = "2026-12-26";
  expect(reportRequest("Bu ilanın raporunu çıkar", today)).toEqual({ from: "2026-11-27", to: today });
  expect(reportRequest("Haftalık paylaşım raporu", today)).toEqual({ from: "2026-12-20", to: today });
  expect(reportRequest("Geçen ayın ilan raporu", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  expect(reportRequest("Bugün ne yaptık, rapor ver", today)).toEqual({ from: today, to: today });
  for (const t of ["Ekspertiz raporunu özetle", "Bu ilan için metin yaz", "İlanın raporundaki pdf'i oku"]) expect(reportRequest(t, today), t).toBeNull();
});
