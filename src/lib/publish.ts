import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, Locator, Page } from "playwright-core";
import { log } from "./log";
import { dataDir, dataRoot, projectRoot } from "./paths";

// Fills a share form in a visible Chrome window and stops before "Paylaş" (PROMPT.md part 7).
// Fixed steps, no AI in the browser. A separate Chrome profile, where the user signed in by hand;
// passwords are never read. Anything unexpected stops the run: nothing is guessed.

type Names = Record<"create" | "post" | "ok" | "crop" | "original" | "next" | "caption" | "share", string[]>;

export interface PublishConfig {
  loginWaitMs: number;
  stepWaitMs: number;
  uploadWaitMs: number;
  instagram: { url: string; kinds: string[]; names: Names };
}

export function loadPublishConfig(): PublishConfig {
  const config = JSON.parse(readFileSync(path.join(projectRoot, "config", "publish.json"), "utf8")) as PublishConfig;
  // For trying it on experiments/sahte-instagram; only a page on this computer is accepted.
  const fake = process.env.EMLAK_FAKE_INSTAGRAM;
  if (fake && /^http:\/\/127\.0\.0\.1:\d+\//.test(fake)) config.instagram.url = fake;
  return config;
}

export interface PublishJob {
  shareId: number;
  file: string;
  cover: string | null;
  caption: string;
}

export interface PublishStatus {
  shareId: number;
  state: "running" | "ready" | "stopped";
  text: string;
}

/** The text is shown to the user as it is. */
export class PublishStop extends Error {}

const FORBIDDEN = /^(paylaş|share|şimdi paylaş|share now|yayınla|publish|gönder|send)$/;

/** True for a button that would send something out into the world. */
export const isPublishButton = (label: string) => FORBIDDEN.test(label.trim().toLocaleLowerCase("tr-TR")) || FORBIDDEN.test(label.trim().toLowerCase());

/**
 * The only place in the app that clicks in the browser. It reads the element again right before
 * the click and refuses a publish button, whatever led here.
 */
export async function safeClick(target: Locator, timeout: number): Promise<void> {
  const labels = await target.evaluate((el) => {
    const button = el.closest("button, a, [role=button], [role=link], [role=menuitem]") ?? el;
    return [el, button].flatMap((e) => [e.textContent ?? "", e.getAttribute("aria-label") ?? ""]);
  }, undefined, { timeout });
  if (labels.some(isPublishButton)) throw new PublishStop("Güvenlik: uygulama Paylaş düğmesine basmaz.");
  await target.click({ timeout });
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

export async function fillInstagram(page: Page, job: PublishJob, config: PublishConfig, report: (text: string) => void): Promise<void> {
  const { names, url } = config.instagram;
  const named = (scope: Page | Locator, list: string[]) =>
    list.map((name) => scope.getByRole("button", { name, exact: true })
      .or(scope.getByRole("link", { name, exact: true }))
      .or(scope.getByLabel(name, { exact: true }))
      .or(scope.getByText(name, { exact: true })))
      .reduce((a, b) => a.or(b)).filter({ visible: true }).first();
  const dialog = page.getByRole("dialog").last();
  const appears = (target: Locator, timeout: number) => target.waitFor({ state: "visible", timeout }).then(() => true, () => false);
  const need = async (target: Locator, what: string, timeout = config.stepWaitMs) => {
    if (!(await appears(target, timeout))) throw new PublishStop(`Instagram sayfasında "${what}" bulunamadı. Sayfa değişmiş olabilir.`);
  };
  const press = async (target: Locator, what: string, timeout?: number) => {
    await need(target, what, timeout);
    await safeClick(target, config.stepWaitMs);
  };

  report("Instagram açılıyor");
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const create = named(page, names.create);
  if (!(await appears(create, config.stepWaitMs))) {
    if (!(await page.locator("input[type=password]").first().isVisible())) await need(create, names.create[0], 1);
    report("Açılan Chrome penceresinde Instagram'a giriş yapın; sonra kendiliğinden devam eder");
    await need(create, names.create[0], config.loginWaitMs);
  }

  report("Yeni gönderi açılıyor");
  await press(create, names.create[0]);
  const post = named(page, names.post);
  const input = dialog.locator("input[type=file]").first();
  // Some accounts get a small menu first, others go straight to the file window.
  await Promise.race([appears(post, config.stepWaitMs), input.waitFor({ state: "attached", timeout: config.stepWaitMs }).catch(() => {})]);
  if ((await input.count()) === 0) await press(post, names.post[0]);

  report("Dosya yükleniyor");
  await input.waitFor({ state: "attached", timeout: config.stepWaitMs }).catch(() => {
    throw new PublishStop("Instagram sayfasında dosya seçme alanı bulunamadı. Sayfa değişmiş olabilir.");
  });
  await input.setInputFiles(job.file, { timeout: config.uploadWaitMs });
  const next = named(dialog, names.next);
  const ok = named(page, names.ok);
  await need(next.or(ok).first(), names.next[0], config.uploadWaitMs);
  if (await ok.isVisible()) await safeClick(ok, config.stepWaitMs);
  await need(next, names.next[0]);

  // Instagram crops to a square unless told otherwise. Not worth stopping for: the user sees it.
  const crop = named(dialog, names.crop);
  if (await crop.isVisible()) {
    await safeClick(crop, config.stepWaitMs);
    const original = named(dialog, names.original);
    if (await appears(original, 3000)) await safeClick(original, config.stepWaitMs);
  }
  await safeClick(next, config.stepWaitMs);

  const caption = names.caption.map((n) => page.getByLabel(n, { exact: true })).reduce((a, b) => a.or(b)).first();
  const coverInput = dialog.locator("input[type=file][accept*=image]:not([accept*=video])").first();
  if (job.cover) {
    report("Kapak fotoğrafı ekleniyor");
    const found = await coverInput.waitFor({ state: "attached", timeout: config.stepWaitMs }).then(() => true, () => false);
    if (!found) throw new PublishStop("Kapak fotoğrafı alanı bulunamadı. Sayfa değişmiş olabilir.");
    await coverInput.setInputFiles(job.cover);
  }
  await press(next, names.next[0]);

  report("Açıklama yazılıyor");
  await need(caption, names.caption[0]);
  await caption.fill(job.caption, { timeout: config.stepWaitMs });
  if (squash(await caption.innerText()) !== squash(job.caption)) {
    throw new PublishStop("Açıklama tam yazılamadı. Penceredeki metni kontrol edip Metni kopyala ile kendiniz yapıştırın.");
  }
  await need(named(dialog, names.share), names.share[0]);
}

export type Launch = () => Promise<BrowserContext>;

/** The user's installed Chrome with a profile of its own, so their everyday Chrome can stay open. */
export const launchChrome: Launch = async () => {
  const { chromium } = await import("playwright-core");
  const profile = path.join(dataRoot(), "paylasim-chrome");
  mkdirSync(profile, { recursive: true });
  return chromium.launchPersistentContext(profile, {
    channel: "chrome", headless: false, viewport: null, chromiumSandbox: true, args: ["--start-maximized"],
  });
};

export function createPublisher(config: PublishConfig, launch: Launch = launchChrome) {
  let context: BrowserContext | null = null;
  let status: PublishStatus | null = null;

  async function open(): Promise<Page> {
    if (!context) {
      const opened = await launch();
      opened.on("close", () => {
        if (context === opened) context = null;
      });
      context = opened;
      return opened.pages()[0] ?? opened.newPage();
    }
    return context.newPage();
  }

  async function run(job: PublishJob, current: PublishStatus): Promise<void> {
    let page: Page | undefined;
    try {
      page = await open();
      await page.bringToFront();
      await fillInstagram(page, job, config, (text) => (current.text = text));
      await page.bringToFront();
      current.state = "ready";
      current.text = "Hazır. Chrome penceresinde kontrol edin; Paylaş'a siz basın.";
      log("info", "publish.ready", { share: job.shareId });
    } catch (error) {
      const message = String((error as Error).message ?? error);
      current.state = "stopped";
      current.text = error instanceof PublishStop ? message
        : !page && /executable|not found|channel/i.test(message) ? "Google Chrome bulunamadı. Chrome kurulu olmalı."
          : !page ? "Paylaşım penceresi açılamadı. Açık kalmış bir paylaşım penceresi varsa kapatıp tekrar deneyin."
            : page.isClosed() ? "Paylaşım penceresi kapatıldı." : "Sayfa beklendiği gibi davranmadı, durduruldu.";
      log("error", "publish.stopped", { share: job.shareId, at: current.text, error: message.slice(0, 1500) });
      if (page && !page.isClosed()) {
        await page.screenshot({ path: path.join(dataDir("logs"), `paylasim-${Date.now()}.png`), timeout: 5000 }).catch(() => {});
      }
    }
  }

  return {
    status: () => status,
    canFill: (platform: string, kind: string | null, files: number) =>
      platform === "instagram" && files === 1 && config.instagram.kinds.includes(kind ?? "gönderi"),
    /** Starts in the background; false if another one is still being filled. */
    start(job: PublishJob): Promise<void> | false {
      if (status?.state === "running") return false;
      const current: PublishStatus = { shareId: job.shareId, state: "running", text: "Chrome açılıyor" };
      status = current;
      return run(job, current);
    },
    close: () => context?.close(),
  };
}

export type Publisher = ReturnType<typeof createPublisher>;
