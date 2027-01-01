import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPublisher, isPublishButton, loadPublishConfig, safeClick, type Publisher } from "../src/lib/publish";
// @ts-expect-error plain script without types
import { startFakeInstagram } from "../experiments/sahte-instagram/server.mjs";

// The real steps in a real (hidden) Chrome, on the fake page in experiments/sahte-instagram.
const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].some(existsSync);

interface Fake { url: string; state: () => Record<string, unknown>; close: () => void }
let dir: string;
let fake: Fake;
let facebook: Fake;
const saved = process.env.EMLAK_DATA_DIR;
const launch = () => chromium.launchPersistentContext(mkdtempSync(path.join(dir, "profil ")), { channel: "chrome", headless: true });
const caption = "Bornova'da ışıklı 3+1\n\nFiyat: 5.250.000 TL\n\n#Bornova #SatılıkDaire";

function publisherFor(query: string, over = {}): Publisher {
  const config = { ...loadPublishConfig(), stepWaitMs: 4000, ...over };
  return createPublisher({ ...config, instagram: { ...config.instagram, url: fake.url + query }, facebook: { ...config.facebook, url: facebook.url + query } }, launch);
}
const job = () => ({ platform: "instagram", shareId: 1, files: [path.join(dir, "tanıtım videosu.mp4")], cover: path.join(dir, "kapak.jpg"), caption });

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak yayın "));
  process.env.EMLAK_DATA_DIR = dir;
  writeFileSync(path.join(dir, "tanıtım videosu.mp4"), Buffer.alloc(1000));
  writeFileSync(path.join(dir, "kapak.jpg"), Buffer.alloc(100));
  for (const n of ["1 salon.jpg", "2 mutfak.jpg", "3 bahçe.jpg"]) writeFileSync(path.join(dir, n), Buffer.alloc(100));
  fake = await startFakeInstagram();
  facebook = await startFakeInstagram(0, "sahte-facebook");
});
afterAll(() => {
  fake.close();
  facebook.close();
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

describe("publish button lock", () => {
  it("knows the buttons that send, in both languages", () => {
    for (const label of ["Paylaş", " PAYLAŞ ", "Share", "Yayınla", "PUBLISH", "Gönder"]) expect(isPublishButton(label)).toBe(true);
    for (const label of ["Gönderi", "İleri", "Tamam", "Oluştur", "Post"]) expect(isPublishButton(label)).toBe(false);
  });

  it("has one click in the whole module, inside safeClick, and no key presses", () => {
    const code = readFileSync(path.join(import.meta.dirname, "../src/lib/publish.ts"), "utf8");
    expect(code.match(/\.(click|dblclick|tap|dispatchEvent)\(/g)).toEqual([".click("]);
    expect(code).not.toMatch(/keyboard|\.press\(|mouse\./);
  });
});

describe.skipIf(!CHROME)("filling Instagram", () => {
  it("fills everything and stops before Paylaş; even a direct click on it is refused", async () => {
    const publisher = publisherFor("");
    await publisher.start(job());
    expect(publisher.status()).toMatchObject({ state: "ready" });
    expect(fake.state()).toMatchObject({
      video: { name: "tanıtım videosu.mp4", size: 1000 }, cover: { name: "kapak.jpg", size: 100 },
      crop: "Orijinal", step: "Yeni Reels videosu", shared: 0,
    });
    expect(String(fake.state().caption).replace(/\s+/g, " ").trim()).toBe(caption.replace(/\s+/g, " "));
    await publisher.close();

    const browser = await chromium.launch({ channel: "chrome", headless: true });
    const page = await browser.newPage();
    await page.setContent('<div role="button"><span>Paylaş</span></div><script>document.onclick=()=>document.title="basıldı"</script>');
    await expect(safeClick(page.getByText("Paylaş"), 1000)).rejects.toThrow(/basmaz/);
    expect(await page.title()).toBe("");
    await browser.close();
  });

  it.each(["?eski=1", "?gec=1"])("also with the older menu, and when the note about Reels comes late (%s)", async (query) => {
    const publisher = publisherFor(query);
    await publisher.start(job());
    expect(publisher.status()).toMatchObject({ state: "ready", text: expect.stringContaining("Hazır") });
    expect(fake.state()).toMatchObject({ crop: "Orijinal", step: "Yeni Reels videosu", shared: 0 });
    await publisher.close();
  });

  it("stops and says where when a button has another name", async () => {
    const publisher = publisherFor("?bozuk=1", { uploadWaitMs: 3000, stepWaitMs: 2000 });
    await publisher.start(job());
    expect(publisher.status()).toMatchObject({ state: "stopped", text: expect.stringContaining('"İleri" bulunamadı') });
    expect(fake.state().shared).toBe(0);
    await publisher.close();
  });

  it("hands over to an AI when the page is not as expected, and that one stops before Paylaş too", async () => {
    const config = { ...loadPublishConfig(), stepWaitMs: 2000, uploadWaitMs: 4000 };
    const url = `${fake.url}?bozuk=1`;
    config.instagram = { ...config.instagram, url };
    config.ai = { maxSteps: 10, sites: { instagram: { hosts: [new URL(fake.url).host], pages: { reels: { url, goal: "Hazırla." } } } } };
    // Goes for whichever of these is on the page, as an AI would.
    const decide = async (prompt: string) => {
      const no = ["Tamam", "Sonraki adım", "Gönderi"].map((name) => prompt.match(new RegExp(`(\\d+)\\. düğme: "${name}"`))?.[1]).find(Boolean);
      return no ? `{"yap":"tikla","no":${no}}` : '{"yap":"bitti"}';
    };
    const publisher = createPublisher(config, launch, decide);
    await publisher.start({ ...job(), kind: "reels" });
    expect(publisher.status()).toMatchObject({ state: "ready", text: expect.stringContaining("Kapak fotoğrafını da siz seçin") });
    expect(publisher.status()?.steps).toContain("Sayfa beklenenden farklı, yapay zeka devraldı");
    expect(fake.state()).toMatchObject({ step: "Yeni Reels videosu", shared: 0 });
    await publisher.close();
  });

  it("says so when there is no internet, and asks no AI for the way", async () => {
    const config = loadPublishConfig();
    config.instagram = { ...config.instagram, url: "http://127.0.0.1:9/" };
    let asked = 0;
    const publisher = createPublisher(config, launch, async () => { asked++; return ""; });
    await publisher.start({ ...job(), kind: "reels" });
    // Port 9 is closed, or refused by Chrome itself.
    expect(publisher.status()).toMatchObject({ state: "stopped", text: expect.stringContaining("İnternet bağlantısı yok") });
    expect(asked).toBe(0);
    await publisher.close();
  });

  it("waits for the user to sign in and never types there", async () => {
    const publisher = publisherFor("?giris=1", { stepWaitMs: 800, loginWaitMs: 1500 });
    const running = publisher.start(job());
    await expect.poll(() => publisher.status()?.text, { timeout: 8000 }).toContain("giriş yapın");
    expect(publisher.start(job())).toBe(false);
    await running;
    expect(publisher.status()?.state).toBe("stopped");
    await publisher.close();
  });
});

const photos = () => ["1 salon.jpg", "2 mutfak.jpg", "3 bahçe.jpg"].map((n) => path.join(dir, n));

it("fills only the kinds and numbers of files a site takes", () => {
  const { canFill } = createPublisher(loadPublishConfig());
  // Only the form that was seen on the real site.
  expect(["Emlak > Arsa > Satılık", "arsa > satılık", "Emlak > Konut > Satılık", undefined].map((c) => canFill("sahibinden", null, 3, c))).toEqual([true, true, false, false]);
  for (const [platform, kind, files] of [["instagram", "gönderi", 10], ["instagram", null, 1], ["instagram", "reels", 1], ["facebook", "gönderi", 0], ["facebook", null, 10], ["facebook", "reels", 1], ["facebook", "hikaye", 1], ["linkedin", null, 0], ["linkedin", null, 9], ["youtube", null, 1], ["youtube", "shorts", 1]] as const) expect(canFill(platform, kind, files), `${platform} ${kind} ${files}`).toBe(true);
  for (const [platform, kind, files] of [["instagram", "gönderi", 0], ["instagram", "gönderi", 11], ["instagram", "reels", 2], ["instagram", "hikaye", 1], ["facebook", "reels", 2], ["facebook", "hikaye", 2], ["linkedin", null, 10], ["youtube", null, 0], ["youtube", "shorts", 2], ["constructor", null, 1]] as const) expect(canFill(platform, kind, files), `${platform} ${kind} ${files}`).toBe(false);
});

it.skipIf(!CHROME)("puts several photos into one Instagram post, in order", async () => {
  const publisher = publisherFor("");
  await publisher.start({ ...job(), files: photos(), cover: null });
  expect(publisher.status()).toMatchObject({ state: "ready" });
  expect(fake.state()).toMatchObject({ files: ["1 salon.jpg", "2 mutfak.jpg", "3 bahçe.jpg"], shared: 0 });
  await publisher.close();
});

describe.skipIf(!CHROME)("filling Facebook", () => {
  const post = () => ({ ...job(), platform: "facebook", files: photos(), cover: null });

  it.each(["", "?ileri=1"])("writes the post and stops at the last button %s", async (query) => {
    const publisher = publisherFor(query);
    await publisher.start(post());
    expect(publisher.status()).toMatchObject({ state: "ready" });
    expect(facebook.state()).toMatchObject({ files: ["1 salon.jpg", "2 mutfak.jpg", "3 bahçe.jpg"], shared: 0 });
    expect(String(facebook.state().caption).replace(/\s+/g, " ").trim()).toBe(caption.replace(/\s+/g, " "));
    await publisher.close();
  });

  it("writes a post that is only a text with a link", async () => {
    const publisher = publisherFor("");
    await publisher.start({ ...post(), files: [], caption: "İlan: https://www.sahibinden.com/ilan/1" });
    expect(publisher.status()?.state).toBe("ready");
    expect(facebook.state()).toMatchObject({ caption: "İlan: https://www.sahibinden.com/ilan/1", shared: 0 });
    await publisher.close();
  });

  it.each([["?bozuk=1", "Fotoğraf/video"], ["?takili=1", "yüklenmesi bitmedi"], ["?giris=1", "girişi yapılmadığı"]])("stops, never shares: %s", async (query, text) => {
    const publisher = publisherFor(query, { stepWaitMs: 1500, uploadWaitMs: 1500, loginWaitMs: 1000 });
    await publisher.start(post());
    expect(publisher.status()).toMatchObject({ state: "stopped", text: expect.stringContaining(text) });
    expect(facebook.state().shared).toBe(0);
    await publisher.close();
  });

  it("refuses this site's own publish button in English too", async () => {
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    const page = await browser.newPage();
    await page.setContent('<div role="button" aria-label="Post">x</div>');
    await expect(safeClick(page.getByRole("button"), 1000, loadPublishConfig().facebook.names.last)).rejects.toThrow(/basmaz/);
    await browser.close();
  });
});
