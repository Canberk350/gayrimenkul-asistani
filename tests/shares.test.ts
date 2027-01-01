import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createChatService } from "../src/lib/chat";
import { openDb, type Db } from "../src/lib/db";
import type { OfficeConfig } from "../src/lib/office";
import type { Provider } from "../src/lib/providers/types";
import type { Publisher } from "../src/lib/publish";
import { revealArgument } from "../src/lib/reveal";
import { dropStrangePhones, fullText, loadPlatforms, pageLink, tooLong, normalizePhone, parseShareBlocks, phoneFromUser, whatsappLink } from "../src/lib/shares";
import { searchNames, type Attacher, type AttachJob } from "../src/lib/whatsapp";

let dir: string;
let db: Db;
let office: OfficeConfig;
const saved = process.env.EMLAK_DATA_DIR;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak paylaş "));
  process.env.EMLAK_DATA_DIR = path.join(dir, "veri");
  office = {
    root: path.join(dir, "ofis"), customersDir: "MÜŞTERİLER", listingsDir: "İLANLAR", activeListingsDir: "AKTİF İLANLAR",
    outputDir: "yapay-zeka", outputExtensions: ["md"], treeMaxEntries: 100, inlineTextMaxChars: 1000, uploadMaxBytes: 1000, denyRead: [],
  };
  mkdirSync(path.join(office.root, "MÜŞTERİLER/ÖRNEK"), { recursive: true });
  writeFileSync(path.join(office.root, "MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4"), "video");
  writeFileSync(path.join(dir, "gizli.txt"), "gizli");
  db = openDb(path.join(dir, "test.db"));
});
afterEach(() => {
  db.close();
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

const block = (extra = "") => `Hazırladım.

\`\`\`paylaş
platform: whatsapp
kişi: Canberk Yılmaz
${extra}dosya: MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4
metin:
Merhaba Canberk Bey,
Fiyat: 5.250.000 TL & krediye uygun
\`\`\``;

function chatAnswering(answer: string, opener: (t: { url?: string; files?: string[]; text?: string }) => Promise<void>, publisher?: Publisher, attacher?: Attacher) {
  const provider: Provider = {
    id: "agy", label: "Gemini", readsFiles: true, isAvailable: () => true, modelId: (c) => c.model,
    run: async () => ({ exitCode: 0, stdout: answer, stderr: "", ms: 1, timedOut: false, cancelled: false }),
    parseOutput: (r) => ({ text: r.stdout, deniedActions: [] }), classifyError: () => null,
  };
  const tier = { model: "m", effort: "low" };
  return createChatService({
    db, role: "ROL", office, opener, publisher, attacher, isOnline: async () => true, providerFor: () => provider, loadCatalog: async () => [],
    config: {
      order: ["agy"], switching: { unknownResetRetryMinutes: 1 },
      routing: { strongMinChars: 400, strongWithAttachments: true, strongWithCustomer: false, strongKeywords: [] },
      history: { maxMessages: 12, maxChars: 12000, eventSummaryMax: 15, stateMaxChars: 3000 },
      providers: { agy: { label: "Gemini", command: "agy", timeoutMs: 1000, args: [], readsFiles: true, tiers: { light: tier, strong: tier } } },
    },
  });
}

describe("sharing", () => {
  it("reads the block; the text keeps its lines and colons", () => {
    const { shares, rest } = parseShareBlocks(block());
    expect(rest).toBe("Hazırladım.");
    expect(shares).toEqual([{
      platform: "whatsapp", kind: null, person: "Canberk Yılmaz", phone: null,
      title: "", tags: "", form: {},
      files: ["MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4"], text: "Merhaba Canberk Bey,\nFiyat: 5.250.000 TL & krediye uygun",
    }]);
  });

  it("uses a phone number only if the user typed it", () => {
    expect(normalizePhone("0532 111 22 33")).toBe("905321112233");
    expect(normalizePhone("+90 (532) 111-22-33")).toBe("905321112233");
    expect(normalizePhone("123")).toBeNull();
    expect(phoneFromUser("+905321112233", "0532 111 22 33'e gönder")).toBe("905321112233");
    expect(phoneFromUser("+905321112233", "Canberk'e gönder")).toBeNull();
  });

  it("builds a safe WhatsApp link and leaves out a text that is too long", () => {
    const { url, hasText } = whatsappLink("whatsapp://send", "a & b\nş", "905321112233");
    expect(url).toBe("whatsapp://send?phone=905321112233&text=a%20%26%20b%0A%C5%9F");
    expect(hasText).toBe(true);
    expect(whatsappLink("whatsapp://send", "ş".repeat(1000), null)).toEqual({ url: "whatsapp://send?text=", hasText: false });
  });

  it("shows a card, opens it only on request and warns when it was opened before", async () => {
    const opened: { url?: string; files?: string[] }[] = [];
    const chat = chatAnswering(block("telefon: 0555 000 00 00\n"), async (t) => void opened.push(t));
    const state = await chat.send("Canberk Yılmaz'a WhatsApp'tan ilanı ve videosunu gönder");
    expect(opened).toEqual([]);
    expect(state.messages.at(-1)!.content).toBe("Hazırladım.");
    expect(state.shares).toMatchObject([{ label: "WhatsApp", person: "Canberk Yılmaz", phone: null, opened_at: null, files: [{ name: "tanıtım videosu.mp4", bytes: 5 }] }]);

    const { id, text } = state.shares[0];
    await expect(chat.openShare(id)).rejects.toThrow(/onaylayın/);
    const after = await chat.startShare(id, { text });
    expect(after.hasText).toBe(true);
    expect(opened[0].url).toMatch(/^whatsapp:\/\/send\?text=Merhaba/);
    expect(opened[0].files![0].endsWith("tanıtım videosu.mp4")).toBe(true);
    expect((await chat.send("bir daha")).shares.at(-1)!.opened_at).not.toBeNull();
  });

  it("fills Instagram only with what the user approved", async () => {
    const jobs: unknown[] = [];
    const publisher: Publisher = {
      status: () => null, canFill: (p) => p === "instagram", canUseAi: () => false, isOpen: () => false, close: () => undefined,
      start: (job) => (jobs.push(job), Promise.resolve()),
    };
    const answer = "```paylaş\nplatform: instagram\ntür: reels\ndosya: MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4\nbaşlık: Eski ad\netiketler: #A #b\nmetin:\nEski metin\n```";
    const opened: unknown[] = [];
    const chat = chatAnswering(answer, async (t) => void opened.push(t), publisher);
    const { shares: [card] } = await chat.send("paylaş");
    expect(card).toMatchObject({ title: "Eski ad", tags: "#a #b #remaxflex #remaxflextürkiye", text: "Eski metin", fills: true, approved_at: null });
    expect(jobs).toEqual([]);
    await expect(chat.startShare(card.id, { text: "x", cover: "data:image/jpeg;base64,AAAA" })).rejects.toThrow(/Kapak/);
    expect(jobs).toEqual([]);
    const after = await chat.startShare(card.id, { title: "Yeni ad", text: "Yeni metin", tags: "#c", cover: "data:image/jpeg;base64,/9j/" });
    expect(jobs).toEqual([{ platform: "instagram", shareId: card.id, files: [expect.stringMatching(/tanıtım videosu\.mp4$/)], cover: chat.shareCover(card.id), caption: "Yeni ad\n\nYeni metin\n\n#c", title: "Yeni ad", body: "Yeni metin\n\n#c", kind: "reels", phone: null, ai: false }]);
    expect(after.shares[0]).toMatchObject({ title: "Yeni ad", has_cover: true });
    expect(opened).toEqual([]);
    expect(fullText({ title: "", text: "a", tags: "" })).toBe("a");
  });

  it("fills a plot's form with the values of the card; another kind of listing is copied by hand", async () => {
    const jobs: { form?: unknown }[] = [];
    const publisher: Publisher = {
      status: () => null, canFill: (p, _kind, _files, category) => p === "sahibinden" && category === "Arsa > Satılık", canUseAi: () => false, isOpen: () => false, close: () => undefined,
      start: (job) => (jobs.push(job), Promise.resolve()),
    };
    const answer = (category: string) => `\`\`\`paylaş\nplatform: sahibinden\ntür: satılık\nbaşlık: Zeytinlik\nkategori: ${category}\nfiyat: 4.750.000 TL\nada: 1977\nmetin:\nSatılık zeytinlik\n\`\`\``;
    const chat = chatAnswering(answer("Arsa > Satılık"), async () => {}, publisher);
    const { shares: [card] } = await chat.send("hazırla");
    expect(card).toMatchObject({ kind: null, fills: true, fields: expect.arrayContaining([["Fiyat", "4.750.000"], ["Ada", "1977"]]) });
    await expect(chat.startShare(card.id, { title: "x".repeat(65), text: "Metin" })).rejects.toThrow(/en çok 64/);
    await chat.startShare(card.id, { title: card.title, text: card.text });
    expect(jobs).toMatchObject([{ platform: "sahibinden", form: { kategori: "Arsa > Satılık", fiyat: "4.750.000 TL", ada: "1977" } }]);
    const { shares } = await chatAnswering(answer("Konut > Satılık"), async () => {}, publisher).send("hazırla");
    expect(shares.at(-1)!.fills).toBe(false);
  });

  it("changes a card's video for another one of the same listing, and only that", async () => {
    const idle: Publisher = { status: () => null, canFill: () => false, canUseAi: () => false, isOpen: () => false, close: () => undefined, start: () => Promise.resolve() };
    const dir = path.join(office.root, "MÜŞTERİLER", "ÖRNEK");
    writeFileSync(path.join(dir, "ikinci.mp4"), "22");
    writeFileSync(path.join(office.root, "MÜŞTERİLER", "baska.mp4"), "3");
    const chat = chatAnswering("```paylaş\nplatform: instagram\ntür: reels\ndosya: MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4\nmetin: x\n```", async () => {}, idle);
    const { shares: [card] } = await chat.send("paylaş");
    expect(chat.shareVideos(card.id).videos).toEqual(["MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4", "MÜŞTERİLER/ÖRNEK/ikinci.mp4"]);
    expect(() => chat.changeShareVideo(card.id, "MÜŞTERİLER/baska.mp4")).toThrow(/bulunamadı/);
    expect(() => chat.changeShareVideo(card.id, "../gizli.mp4")).toThrow(/bulunamadı/);
    expect(chat.changeShareVideo(card.id, "MÜŞTERİLER/ÖRNEK/ikinci.mp4").shares[0].files).toEqual([{ name: "ikinci.mp4", bytes: 2 }]);
    await chat.startShare(card.id, { text: "x" });
    expect(() => chat.changeShareVideo(card.id, "MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4")).toThrow(/işaretleyin/);
  });

  it("takes phone numbers out that the user did not type", () => {
    const seen = "Satılık zeytinlik, 6.131,51 m².\n\nMesaj gönderebilir ya da arayabilirsiniz:\n0535 111 22 33";
    expect(dropStrangePhones(seen, "paylaş")).toEqual({ text: "Satılık zeytinlik, 6.131,51 m².\n\nMesaj gönderebilir ya da arayabilirsiniz.", dropped: ["0535 111 22 33"] });
    expect(dropStrangePhones(seen, "numaram 0535 1112233 yaz").text).toBe(seen);
    expect(dropStrangePhones("📞 Tel: +90 (232) 111 22 33\nBekleriz", "").text).toBe("Bekleriz");
    expect(dropStrangePhones("Bilgi için 5351112233 arayın.", "").text).toBe("Bilgi için arayın.");
    const numbers = "Fiyat 2.681.922 TL – 3.277.905 TL, ada 165 / 430, https://a.com/ilan/1053511122334";
    expect(dropStrangePhones(numbers, "")).toEqual({ text: numbers, dropped: [] });
  });

  it("keeps the adviser's own number in a post and takes a strange one out", async () => {
    const block = "```paylaş\nplatform: facebook\nmetin: Arayın: 0535 111 22 33\n```";
    const chat = chatAnswering(block, async () => {});
    const before = await chat.send("facebookta paylaş");
    expect(before.shares[0].text).toBe("Arayın");
    expect(before.messages.at(-1)!.content).toContain("0535 111 22 33");
    expect(() => chat.setAgentPhone("12")).toThrow(/okunamadı/);
    chat.setAgentPhone(" 0535 111  22 33 ");
    expect(chat.officeInfo().phone).toBe("0535 111 22 33");
    expect((await chat.send("facebookta paylaş")).shares.at(-1)!.text).toBe("Arayın: 0535 111 22 33");
  });

  it("looks for a named person in WhatsApp, also when there is only a text", async () => {
    const jobs: unknown[] = [];
    const attacher: Attacher = { status: () => null, clear: () => undefined, start: async (job) => void jobs.push(job) };
    const chat = chatAnswering("```paylaş\nplatform: whatsapp\nkişi: Mehmet Yılmaz\nmetin: Mutlu yıllar!\n```", async () => { throw new Error("not opened by link"); }, undefined, attacher);
    const { shares: [card] } = await chat.send("Mehmet Yılmaz'a yılbaşı tebriği at");
    await chat.startShare(card.id, { text: "Mutlu yıllar!" });
    expect(jobs).toEqual([expect.objectContaining({ person: "Mehmet Yılmaz", hasPhone: false, files: [], text: "Mutlu yıllar!" })]);
    expect(searchNames("  Ayşe  Hanım ")).toEqual(["Ayşe Hanım", "Ayşe"]);
    expect(searchNames("Mehmet Yılmaz")).toEqual(["Mehmet Yılmaz"]);
    expect(searchNames("?")).toEqual([]);
  });

  it("shares in WhatsApp Status with the file's place on the clipboard; a message to a person stays a message", async () => {
    const opened: { url?: string; files?: string[]; text?: string }[] = [];
    const file = "dosya: MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4";
    // The AI forgot "tür: durum"; the user said "paylaş" and named nobody.
    const chat = chatAnswering(`\`\`\`paylaş\nplatform: whatsapp\n${file}\n\`\`\``, async (t) => void opened.push(t));
    const { shares: [card] } = await chat.send("Bu videoyu WhatsApp'ta paylaş");
    expect(card).toMatchObject({ kind: "durum", text: "", fills: false });
    expect(card.steps[0]).toContain("Durum");
    await chat.startShare(card.id, {});
    expect(opened).toEqual([{ url: "whatsapp://", text: expect.stringMatching(/ÖRNEK\\tanıtım videosu\.mp4$/) }]);

    const story = await chatAnswering(`\`\`\`paylaş\nplatform: whatsapp\ntür: Hikaye\n${file}\n\`\`\``, async () => {}).send("hikayeme koy");
    expect(story.shares.at(-1)!.kind).toBe("durum");

    const person = await chatAnswering(`\`\`\`paylaş\nplatform: whatsapp\nkişi: Ayşe\n${file}\n\`\`\``, async () => {}).send("Ayşe ile paylaş");
    expect(person.shares.at(-1)!.kind).toBeNull();
    const empty = await chatAnswering("```paylaş\nplatform: whatsapp\ntür: durum\nmetin: Satılık\n```", async () => {}).send("durumda paylaş");
    expect(empty.messages.at(-1)!.content).toContain("fotoğraf ya da video gerekiyor");
  });

  it("refuses files outside the office and unknown platforms, and says so", async () => {
    const chat = chatAnswering("```paylaş\nplatform: instagram\ntür: Hikaye\ndosya: ../gizli.txt\nmetin: x\n```\n\n```paylaş\nplatform: tiktok\nmetin: y\n```", async () => {});
    const state = await chat.send("paylaş");
    expect(state.shares).toMatchObject([{ platform: "instagram", kind: "hikaye", files: [] }]);
    expect(state.shares[0].steps[0]).toContain("Business Suite");
    expect(state.messages.at(-1)!.content).toContain("../gizli.txt");
    expect(state.messages.at(-1)!.content).toContain("tiktok: bu platform desteklenmiyor");
  });

  it("adds the file to a WhatsApp message by itself, but only after approval", async () => {
    const jobs: AttachJob[] = [];
    const opened: unknown[] = [];
    const attacher: Attacher = {
      status: () => (jobs.length ? { shareId: jobs.at(-1)!.shareId, state: "running", text: "…", steps: [] } : null),
      clear: () => undefined, start: async (job) => void jobs.push(job),
    };
    const chat = chatAnswering(block(), async (t) => void opened.push(t), undefined, attacher);
    const { shares: [card] } = await chat.send("Canberk Yılmaz'a WhatsApp'tan gönder");
    expect(jobs).toEqual([]);
    const after = await chat.startShare(card.id, { text: card.text });
    expect(jobs).toEqual([{
      shareId: card.id, url: expect.stringMatching(/^whatsapp:\/\/send\?text=/), text: card.text, hasPhone: false, person: "Canberk Yılmaz",
      files: [expect.stringMatching(/tanıtım videosu\.mp4$/)],
    }]);
    expect(after.publish).toMatchObject({ shareId: card.id, state: "running" });
    expect(opened).toEqual([]);
    await chat.startShare(card.id, { text: "" });
    expect(jobs[1]).toMatchObject({ text: "", person: "Canberk Yılmaz" }); // found by name, so no text is needed
    expect(opened).toEqual([]);
  });

  it("puts a file into WhatsApp Status through buttons that never send", async () => {
    const jobs: AttachJob[] = [];
    const attacher: Attacher = { status: () => null, clear: () => undefined, start: async (job) => void jobs.push(job) };
    const chat = chatAnswering("```paylaş\nplatform: whatsapp\ntür: durum\ndosya: MÜŞTERİLER/ÖRNEK/tanıtım videosu.mp4\n```", async () => {}, undefined, attacher);
    const { shares: [card] } = await chat.send("durumda paylaş");
    await chat.startShare(card.id, {});
    expect(jobs).toMatchObject([{ url: "whatsapp://", status: { status: expect.arrayContaining(["Durum"]) } }]);
    expect(Object.values(jobs[0].status!).flat().some((n) => /gönder|paylaş|send|share|post/i.test(n))).toBe(false);
  });

  it("quotes only the path for Explorer, so a folder with spaces does not open Documents", () => {
    expect(revealArgument("C:/Ofis/AKTİF İLANLARIM/video, son.mp4")).toBe('/select,"C:\\Ofis\\AKTİF İLANLARIM\\video, son.mp4"');
  });

  it("puts the text in LinkedIn's own link and refuses what a site would not take", () => {
    const { linkedin, youtube, instagram, facebook } = loadPlatforms();
    expect(pageLink(linkedin, null, "Satılık & ışıklı")).toBe(`${linkedin.textUrl}${encodeURIComponent("Satılık & ışıklı")}`);
    expect(pageLink(linkedin, null, "ş".repeat(1000))).toBe(linkedin.url);
    expect(pageLink(facebook, "reels", "x")).toContain("reels/create");
    const share = { title: "a".repeat(101), text: "b".repeat(2150), tags: "" };
    expect(tooLong(youtube, share)).toContain("Başlık çok uzun");
    expect(tooLong(instagram, share)).toContain("2200");
    expect(tooLong(linkedin, share)).toBeNull();
    expect(tooLong(facebook, share)).toBeNull();
  });

  it("only ever opens https pages or WhatsApp", () => {
    const urls = Object.values(loadPlatforms()).flatMap((p) => [p.url, ...Object.values(p.kinds ?? {}).map((k) => k.url)]);
    expect(urls.every((u) => /^https:\/\/|^whatsapp:\/\/(send)?$/.test(u))).toBe(true);
  });
});
