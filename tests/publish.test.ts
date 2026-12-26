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
const saved = process.env.EMLAK_DATA_DIR;
const launch = () => chromium.launchPersistentContext(mkdtempSync(path.join(dir, "profil ")), { channel: "chrome", headless: true });
const caption = "Bornova'da ışıklı 3+1\n\nFiyat: 5.250.000 TL\n\n#Bornova #SatılıkDaire";

function publisherFor(query: string, over = {}): Publisher {
  const config = { ...loadPublishConfig(), stepWaitMs: 4000, ...over };
  return createPublisher({ ...config, instagram: { ...config.instagram, url: fake.url + query } }, launch);
}
const job = () => ({ shareId: 1, file: path.join(dir, "tanıtım videosu.mp4"), cover: path.join(dir, "kapak.jpg"), caption });

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak yayın "));
  process.env.EMLAK_DATA_DIR = dir;
  writeFileSync(path.join(dir, "tanıtım videosu.mp4"), Buffer.alloc(1000));
  writeFileSync(path.join(dir, "kapak.jpg"), Buffer.alloc(100));
  fake = await startFakeInstagram();
});
afterAll(() => {
  fake.close();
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
      crop: "Orijinal", step: "Yeni reels videosu", shared: 0,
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

  it("stops and says where when a button has another name", async () => {
    const publisher = publisherFor("?bozuk=1", { uploadWaitMs: 3000, stepWaitMs: 2000 });
    await publisher.start(job());
    expect(publisher.status()).toMatchObject({ state: "stopped", text: expect.stringContaining('"İleri" bulunamadı') });
    expect(fake.state().shared).toBe(0);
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
