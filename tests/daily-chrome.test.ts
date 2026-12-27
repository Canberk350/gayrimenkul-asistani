import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type BrowserContext } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXTENSION_ID } from "../src/lib/chrome-profile";
import { connectDailyChrome } from "../src/lib/daily-chrome";
import { createPublisher, loadPublishConfig } from "../src/lib/publish";
// @ts-expect-error plain script without types
import { startFakeInstagram } from "../experiments/sahte-instagram/server.mjs";

// The app's extension in a throwaway Chrome that stands in for the user's everyday one.
const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].some(existsSync);
const extension = path.join(import.meta.dirname, "..", "chrome-eklentisi");

describe.skipIf(!CHROME)("the everyday Chrome", () => {
  let dir: string;
  let chrome: BrowserContext;
  let fake: { url: string; state: () => Record<string, unknown>; close: () => void };
  const saved = process.env.EMLAK_DATA_DIR;
  const open = (url: string) => void chrome.newPage().then((p) => p.goto(url)).catch(() => {});

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "emlak eklenti "));
    process.env.EMLAK_DATA_DIR = dir;
    writeFileSync(path.join(dir, "video.mp4"), Buffer.alloc(1000));
    fake = await startFakeInstagram(0, "sahte-youtube");
    chrome = await chromium.launchPersistentContext(path.join(dir, "profil"), { channel: "chrome", headless: true, ignoreDefaultArgs: ["--disable-extensions"], args: ["--enable-unsafe-extension-debugging"] });
    const session = await chrome.browser()!.newBrowserCDPSession();
    const { id } = await session.send("Extensions.loadUnpacked" as never, { path: extension } as never) as { id: string };
    expect(id).toBe(EXTENSION_ID);
  }, 60_000);
  afterAll(async () => {
    await chrome?.close();
    fake?.close();
    if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
    else process.env.EMLAK_DATA_DIR = saved;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });

  const publisher = (query = "") => {
    const config = loadPublishConfig();
    return createPublisher({ ...config, stepWaitMs: 5000, youtube: { ...config.youtube, url: fake.url + query } }, () => connectDailyChrome(open));
  };
  const job = () => ({ platform: "youtube", kind: "shorts", shareId: 1, files: [path.join(dir, "video.mp4")], cover: null, caption: "Ad\n\nMetin", title: "Ad", body: "Metin" });

  it("is filled in up to the last button, then the tab is left to the user", async () => {
    const p = publisher();
    await p.start(job());
    expect(p.status()).toMatchObject({ state: "ready" });
    expect(fake.state()).toMatchObject({ files: ["video.mp4"], title: "Ad", caption: "Metin", PUBLIC: true, shared: 0 });
    expect(p.isOpen()).toBe(false);
    await expect.poll(() => chrome.pages().some((t) => t.url().startsWith("chrome-extension:"))).toBe(false);
    expect(chrome.pages().some((t) => t.url() === fake.url)).toBe(true);
  }, 60_000);

  it("lets go when a site wants a password", async () => {
    const p = publisher("?giris=1");
    await p.start(job());
    expect(p.status()).toMatchObject({ state: "stopped", text: expect.stringContaining("Açılan sekmede YouTube hesabınıza giriş yapın") });
    expect(p.isOpen()).toBe(false);
  }, 60_000);

  it("refuses other addresses and cookies, and a test of the link leaves no tab behind", async () => {
    const before = chrome.pages().length;
    const context = await connectDailyChrome(open);
    const [page] = context.pages();
    await expect(page.goto("https://example.com/")).rejects.toThrow(/refused/);
    await expect(context.cookies()).rejects.toThrow(/not available/);
    await context.browser()!.close();
    await expect.poll(() => chrome.pages().filter((t) => !t.url().startsWith("chrome-extension:")).length).toBeLessThanOrEqual(before);
  }, 60_000);

  it("says so when the extension is not there", async () => {
    const config = loadPublishConfig();
    const p = createPublisher(config, () => connectDailyChrome(() => {}, 300));
    await p.start(job());
    expect(p.status()).toMatchObject({ state: "stopped", text: expect.stringContaining("eklentisi kurulu değil ya da cevap vermiyor") });
  });
});

it("asks Chrome for no more than one tab's debugger", () => {
  expect(JSON.parse(readFileSync(path.join(extension, "manifest.json"), "utf8"))).toMatchObject({ permissions: ["debugger"], host_permissions: ["http://127.0.0.1/*"] });
});
