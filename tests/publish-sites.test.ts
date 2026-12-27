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
const saved = process.env.EMLAK_DATA_DIR;
const launch = () => chromium.launchPersistentContext(mkdtempSync(path.join(dir, "profil ")), { channel: "chrome", headless: true });
const caption = "Bornova'da ışıklı 3+1\n\nFiyat: 5.250.000 TL\n\n#Bornova #SatılıkDaire";

function publisherFor(query: string, over = {}): Publisher {
  const config = { ...loadPublishConfig(), stepWaitMs: 4000, ...over };
  return createPublisher({ ...config, facebook: { ...config.facebook, reelsUrl: `${facebook.url}?reels=1${query && "&bildirim=1"}`, storyUrl: `${facebook.url}?hikaye=1` },
    youtube: { ...config.youtube, url: youtube.url + query }, linkedin: { ...config.linkedin, url: linkedin.url + query } }, launch);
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
});
afterAll(() => {
  facebook.close();
  youtube.close();
  linkedin.close();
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
