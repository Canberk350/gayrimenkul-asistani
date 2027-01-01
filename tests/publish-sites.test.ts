import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPublisher, loadPublishConfig, type Publisher } from "../src/lib/publish";
// @ts-expect-error plain script without types
import { startFakeInstagram } from "../experiments/sahte-instagram/server.mjs";

// As publish.test.ts, for Facebook Reels and stories, YouTube and LinkedIn; apart so that both run at the same time.
const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].some(existsSync);

interface Fake { url: string; state: () => Record<string, unknown>; close: () => void }
let dir: string;
let facebook: Fake;
let youtube: Fake;
let linkedin: Fake;
let sahibinden: Fake;
const saved = process.env.EMLAK_DATA_DIR;
const launch = () => chromium.launchPersistentContext(mkdtempSync(path.join(dir, "profil ")), { channel: "chrome", headless: true });
const caption = "Bornova'da ışıklı 3+1\n\nFiyat: 5.250.000 TL\n\n#Bornova #SatılıkDaire";

function publisherFor(query: string, over = {}): Publisher {
  const config = { ...loadPublishConfig(), stepWaitMs: 4000, ...over };
  return createPublisher({ ...config, facebook: { ...config.facebook, reelsUrl: `${facebook.url}?reels=1${query && "&bildirim=1"}`, storyUrl: `${facebook.url}?hikaye=1` },
    youtube: { ...config.youtube, url: youtube.url + query }, linkedin: { ...config.linkedin, url: linkedin.url + query }, sahibinden: { ...config.sahibinden, url: sahibinden.url + query } }, launch);
}
const job = () => ({ platform: "instagram", shareId: 1, files: [path.join(dir, "tanıtım videosu.mp4")], cover: path.join(dir, "kapak.jpg"), caption });

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak yayın "));
  process.env.EMLAK_DATA_DIR = dir;
  writeFileSync(path.join(dir, "tanıtım videosu.mp4"), Buffer.alloc(1000));
  writeFileSync(path.join(dir, "kapak.jpg"), Buffer.alloc(100));
  for (const n of ["1 salon.jpg", "2 mutfak.jpg", "3 bahçe.jpg"]) writeFileSync(path.join(dir, n), Buffer.alloc(100));
  facebook = await startFakeInstagram(0, "sahte-facebook");
  youtube = await startFakeInstagram(0, "sahte-youtube");
  linkedin = await startFakeInstagram(0, "sahte-linkedin");
  sahibinden = await startFakeInstagram(0, "sahte-sahibinden");
});
afterAll(() => {
  facebook.close();
  youtube.close();
  linkedin.close();
  sahibinden.close();
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

const photos = () => ["1 salon.jpg", "2 mutfak.jpg", "3 bahçe.jpg"].map((n) => path.join(dir, n));

describe.skipIf(!CHROME)("filling the other kinds and sites", () => {
  const flat = (v: unknown) => String(v).replace(/\s+/g, " ").trim();

  it("a Facebook Reels video and a story, up to the last button", async () => {
    const publisher = publisherFor("");
    await publisher.start({ ...job(), platform: "facebook", kind: "reels", cover: null });
    expect(publisher.status()).toMatchObject({ state: "ready" });
    expect(facebook.state()).toMatchObject({ files: ["tanıtım videosu.mp4"], step: "Reels videosu ayarları", shared: 0 });
    expect(flat(facebook.state().caption)).toBe(flat(caption));
    await publisher.start({ ...job(), platform: "facebook", kind: "hikaye", files: photos().slice(0, 1), cover: null });
    expect(publisher.status()).toMatchObject({ state: "ready" });
    expect(facebook.state()).toMatchObject({ files: ["1 salon.jpg"], shared: 0 });
    await publisher.close();
  });

  it("closes Facebook's own notification request, without allowing it", async () => {
    const publisher = publisherFor("?bildirim=1");
    await publisher.start({ ...job(), platform: "facebook", kind: "reels", cover: null });
    expect(publisher.status()).toMatchObject({ state: "ready" });
    expect(facebook.state()).toMatchObject({ noteClosed: true, shared: 0 });
    expect(facebook.state().allowed).toBeUndefined();
    await publisher.close();
  });

  it.each([["", "kapak.jpg", false], ["?kapaksiz=1", null, true]])("a YouTube video with title, text, audience and visibility %s", async (query, cover, left) => {
    const publisher = publisherFor(query);
    const running = publisher.start({ ...job(), platform: "youtube", kind: "shorts", title: "Işıklı 3+1", body: "Fiyat: 5 TL\n\n#bornova" });
    await running;
    expect(publisher.status()).toMatchObject({ state: "ready", text: expect.stringContaining("Yayınla'ya siz basın") });
    expect(publisher.status()?.text.includes("Kapak fotoğrafını da siz seçin")).toBe(left);
    expect(youtube.state()).toMatchObject({ files: ["tanıtım videosu.mp4"], title: "Işıklı 3+1", step: 3, VIDEO_MADE_FOR_KIDS_NOT_MFK: true, PUBLIC: true, shared: 0 });
    if (cover) expect(youtube.state().cover).toBe(cover);
    expect(flat(youtube.state().caption)).toBe("Fiyat: 5 TL #bornova");
    await publisher.close();
  });

  it("sends the user to the settings to sign in to YouTube, without waiting", async () => {
    const publisher = publisherFor("?giris=1");
    await publisher.start({ ...job(), platform: "youtube", cover: null });
    expect(publisher.status()).toMatchObject({ state: "stopped", text: expect.stringContaining("Ayarlar'daki") });
    await publisher.close();
  });

  const plot = (form = {}) => ({
    platform: "sahibinden", shareId: 7, files: photos(), cover: null, caption: "", title: "Küçükkaya'da 1.250 m² Zeytinlik", body: "Satılık zeytinlik.\n\n• Yolu vardır.",
    form: { kategori: "Arsa > Satılık", fiyat: "4.750.000 TL", metrekare: "1.250,45 m²", imar: "zeytinlik", ada: "1977", parsel: "44", kredi: "Hayır", tapu: "Müstakil Tapulu", takas: "Hayır", il: "İzmir", ilçe: "Güzelbahçe", mahalle: "Küçükkaya Mahallesi", özellik: "Yolu Açılmış, Doğa, Havuz", ...form },
  });

  it("a sahibinden.com plot: every value in its place, the rules, the duration and the last button untouched", async () => {
    const publisher = publisherFor("");
    await publisher.start(plot());
    const { state, text } = publisher.status()!;
    expect([state, text]).toEqual(["ready", expect.stringContaining("Devam Et'e siz basın")]);
    await expect.poll(() => sahibinden.state()).toMatchObject({
      category: ["Emlak", "Arsa", "Satılık"], files: ["1 salon.jpg", "2 mutfak.jpg", "3 bahçe.jpg"], shared: 0, rules: false, duration: false,
      values: { title: "Küçükkaya'da 1.250 m² Zeytinlik", price: "4.750.000", a507: "1.250", a28364: "1.977", a28365: "44", a3790: "Zeytinlik", a86098: "Hayır", a4245: "Müstakil Tapulu", exchange: "Hayır", city: "İzmir", town: "Güzelbahçe", quarter: "Küçükkaya Mh.", a117835: "" },
      ticked: ["Yolu Açılmış", "Konum seçimi yapmak istemiyorum", "Genel Özellikler seçimi yapmak istemiyorum", "Doğa"],
    });
    expect(flat(sahibinden.state().text)).toBe("Satılık zeytinlik. • Yolu vardır.");
    for (const left of ["Metrekare (küsuratsız", "Mahalle (listede aynı addan 2", "Taşınmaz numarası", "Havuz (özelliklerde bulunamadı)"]) expect(text).toContain(left);
    expect(text).not.toMatch(/Pafta|Fiyat/);
    await publisher.close();
  });

  it("names what sahibinden.com has no choice for, guesses nothing, and stops for the phone check", async () => {
    const publisher = publisherFor("");
    await publisher.start(plot({ imar: "Orman", fiyat: "4,75 milyon", takas: undefined }));
    expect(publisher.status()).toMatchObject({ state: "ready", text: expect.stringMatching(/Fiyat, İmar durumu.*Takas/) });
    await expect.poll(() => sahibinden.state()).toMatchObject({ shared: 0, values: { price: "", a3790: "Seçiniz", exchange: "Seçiniz" } });
    await publisher.close();
    const asked = publisherFor("?onay=1");
    await asked.start(plot());
    expect(asked.status()).toMatchObject({ state: "stopped", text: expect.stringContaining("telefon onayı") });
    await asked.close();
  });

  it("waits for a person to read sahibinden.com's own warning, and never agrees to it", async () => {
    const publisher = publisherFor("?uyari=1");
    await publisher.start(plot());
    expect(publisher.status()).toMatchObject({ state: "ready" });
    await expect.poll(() => sahibinden.state()).toMatchObject({ warned: true, ticked: expect.arrayContaining(["Yolu Açılmış"]), shared: 0 });
    await publisher.close();
    const alone = publisherFor("?uyari=kalsin", { loginWaitMs: 1000 });
    await alone.start(plot());
    expect(alone.status()).toMatchObject({ state: "stopped", text: expect.stringContaining("uyarısı kapatılmadığı") });
    expect(sahibinden.state().agreed).toBeUndefined();
    await alone.close();
  });

  it("a LinkedIn post with photos, and one that is only a text", async () => {
    const publisher = publisherFor("");
    for (const files of [photos(), []]) {
      await publisher.start({ ...job(), platform: "linkedin", files, cover: null });
      expect(publisher.status()).toMatchObject({ state: "ready" });
      if (files.length) expect(linkedin.state().files).toEqual(["1 salon.jpg", "2 mutfak.jpg", "3 bahçe.jpg"]);
      expect(flat(linkedin.state().caption)).toBe(flat(caption));
      expect(linkedin.state().shared).toBe(0);
    }
    await publisher.close();
  });
});
