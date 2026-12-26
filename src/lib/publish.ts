import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, Locator, Page } from "playwright-core";
import { prepareWithAi, type AgentConfig, type Decide } from "./browser-agent";
import { raiseChrome } from "./foreground";
import { log } from "./log";
import { dataDir, projectRoot } from "./paths";
import { chromeProfile } from "./social";

// Fills a share form in a visible Chrome window and stops before "Paylaş" (PROMPT.md part 7).
// Fixed steps where the page is known; elsewhere an AI may point at buttons (browser-agent.ts). A separate Chrome profile, where the user signed in by hand;
// passwords are never read. Anything unexpected stops the run: nothing is guessed.

type Names = Record<"create" | "post" | "ok" | "crop" | "original" | "next" | "caption" | "share", string[]>;

export interface PublishConfig {
  loginWaitMs: number;
  stepWaitMs: number;
  uploadWaitMs: number;
  /** maxFiles: photos and videos in one post; more than that is shared by hand. */
  instagram: { url: string; kinds: string[]; maxFiles: number; names: Names };
  /** composer: how the box on the home page starts, e.g. "Ne düşünüyorsun, Ali?" */
  facebook: { url: string; kinds: string[]; maxFiles: number; names: Record<"composer" | "photo" | "last", string[]> };
  ai: AgentConfig;
}

export function loadPublishConfig(): PublishConfig {
  const config = JSON.parse(readFileSync(path.join(projectRoot, "config", "publish.json"), "utf8")) as PublishConfig;
  // For trying it on experiments/sahte-instagram; only a page on this computer is accepted.
  const fake = process.env.EMLAK_FAKE_INSTAGRAM;
  if (fake && /^http:\/\/127\.0\.0\.1:\d+\//.test(fake)) config.instagram.url = fake;
  return config;
}

export interface PublishJob {
  platform: string;
  shareId: number;
  /** Only for an AI in the browser: "hikaye", "durum", "mesaj"... */
  kind?: string | null;
  phone?: string | null;
  /** An AI finds the way instead of the fixed steps. */
  ai?: boolean;
  files: string[];
  cover: string | null;
  caption: string;
}

export interface PublishStatus {
  shareId: number;
  state: "running" | "ready" | "stopped";
  text: string;
  /** What was done so far, in order, for the list on the card. */
  steps: string[];
}

/** The text is shown to the user as it is. final = an AI must not try it another way. */
export class PublishStop extends Error {
  constructor(message: string, readonly final = false) {
    super(message);
  }
}

/** passing = only says what is going on; does not belong in the list of what was done. */
export type Report = (text: string, passing?: boolean) => void;

const FORBIDDEN = /^(paylaş|share|şimdi paylaş|share now|yayınla|publish|gönder|send)$/;

/** True for a button that would send something out into the world. */
export const isPublishButton = (label: string) => FORBIDDEN.test(label.trim().toLocaleLowerCase("tr-TR")) || FORBIDDEN.test(label.trim().toLowerCase());

/**
 * The only place in the app that clicks in the browser. It reads the element again right before
 * the click and refuses a publish button, whatever led here. forbidden = more names to refuse.
 */
export async function safeClick(target: Locator, timeout: number, forbidden?: string[] | ((label: string) => boolean)): Promise<void> {
  const labels = await target.evaluate((el) => {
    const button = el.closest("button, a, [role=button], [role=link], [role=menuitem]") ?? el;
    return [el, button].flatMap((e) => [e.textContent ?? "", e.getAttribute("aria-label") ?? ""]);
  }, undefined, { timeout });
  if (labels.some((l) => isPublishButton(l) || (typeof forbidden === "function" ? forbidden(l.trim()) : forbidden?.includes(l.trim())))) throw new PublishStop("Güvenlik: uygulama Paylaş düğmesine basmaz.", true);
  await target.click({ timeout });
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** What every site's steps are made of. Anything missing stops the run with its name. */
function tools(page: Page, site: string, config: PublishConfig, forbidden?: string[]) {
  const named = (scope: Page | Locator, list: string[]) =>
    list.map((name) => scope.getByRole("button", { name, exact: true })
      .or(scope.getByRole("link", { name, exact: true }))
      .or(scope.getByLabel(name, { exact: true }))
      .or(scope.getByText(name, { exact: true })))
      .reduce((a, b) => a.or(b)).filter({ visible: true }).first();
  const appears = (target: Locator, timeout: number) => target.waitFor({ state: "visible", timeout }).then(() => true, () => false);
  const need = async (target: Locator, what: string, timeout = config.stepWaitMs) => {
    if (!(await appears(target, timeout))) throw new PublishStop(`${site} sayfasında "${what}" bulunamadı. Sayfa değişmiş olabilir.`);
  };
  const press = async (target: Locator, what: string, timeout?: number) => {
    await need(target, what, timeout);
    await safeClick(target, config.stepWaitMs, forbidden);
  };
  /** Opens the site; when it asks for a password, waits for the user to sign in by hand. */
  const visit = async (url: string, home: Locator, what: string, report: Report) => {
    report(`${site} açılıyor`);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    const password = page.locator("input[type=password]").filter({ visible: true }).first();
    await appears(home.or(password).first(), config.stepWaitMs);
    if (await home.isVisible()) return;
    // Some sign-in pages show no password field yet: "continue as", a code, a notice.
    const signIn = /\/(accounts|login|challenge|checkpoint|two_factor|two_step_verification)\b/.test(new URL(page.url()).pathname);
    if (!signIn && !(await password.isVisible())) await need(home, what, 1);
    await toFront(page);
    report(`Açılan Chrome penceresinde ${site} hesabınıza giriş yapın; sonra kendiliğinden devam eder`, true);
    if (!(await appears(home, config.loginWaitMs))) throw new PublishStop(`${site} girişi yapılmadığı için durduruldu. Giriş yapıp yeniden başlatın.`, true);
  };
  /** Types the text and reads it back. */
  const write = async (box: Locator, text: string) => {
    await box.fill(text, { timeout: config.stepWaitMs });
    if (squash(await box.innerText()) !== squash(text)) {
      throw new PublishStop("Metin tam yazılamadı. Penceredeki metni kontrol edip Metni kopyala ile kendiniz yapıştırın.");
    }
  };
  return { named, appears, need, press, visit, write };
}

export async function fillInstagram(page: Page, job: PublishJob, config: PublishConfig, report: Report): Promise<void> {
  const { names, url } = config.instagram;
  const { named, appears, need, press, visit, write } = tools(page, "Instagram", config);
  // The window with the steps, not a note that lies over it (see "through").
  const note = names.ok.map((n) => page.getByText(n, { exact: true })).reduce((a, b) => a.or(b));
  const dialog = page.locator("[role=dialog]").filter({ hasNot: note }).last();
  const create = named(page, names.create);
  await visit(url, create, names.create[0], report);

  report("Yeni gönderi açılıyor");
  const post = named(page, names.post);
  // Either "Gönderi" stands in the side menu itself, or it comes after "Oluştur" (both exist).
  const direct = await post.isVisible();
  await press(direct ? post : create, names.create[0]);
  const input = dialog.locator("input[type=file]").first();
  if (!direct) {
    // Some accounts get a small menu first, others go straight to the file window.
    await Promise.race([appears(post, config.stepWaitMs), input.waitFor({ state: "attached", timeout: config.stepWaitMs }).catch(() => {})]);
    if ((await input.count()) === 0) await press(post, names.post[0]);
  }

  report(job.files.length > 1 ? `${job.files.length} dosya yükleniyor` : "Dosya yükleniyor");
  await input.waitFor({ state: "attached", timeout: config.stepWaitMs }).catch(() => {
    throw new PublishStop("Instagram sayfasında dosya seçme alanı bulunamadı. Sayfa değişmiş olabilir.");
  });
  await input.setInputFiles(job.files, { timeout: config.uploadWaitMs });
  const next = named(dialog, names.next);
  const ok = named(page, names.ok);
  // For a video, a note ("Video gönderileri artık Reels videoları oldu") lies over the page, sometimes a
  // moment later, and hides everything under it. So "Tamam" is looked for before every press and in between.
  const through = async (target: Locator, what: string, timeout = config.stepWaitMs) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const now = (await ok.isVisible()) ? ok : (await target.isVisible()) ? target : null;
      if (now) {
        const done = await safeClick(now, 1500).then(() => true, (error) => {
          if (error instanceof PublishStop) throw error;
          return false; // covered in the meantime
        });
        if (done && now === target) return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    await need(target, what, 1);
    throw new PublishStop(`Instagram sayfasında "${what}" düğmesine basılamadı. Penceredeki sayfayı kontrol edin.`);
  };
  await need(next.or(ok).first(), names.next[0], config.uploadWaitMs);

  // Instagram crops to a square unless told otherwise. Not worth stopping for: the user sees it.
  // The note may close the open menu, then it is opened once more.
  const original = named(dialog, names.original);
  const crop = named(dialog, names.crop);
  for (let i = 0; i < 2; i++) {
    if (await ok.isVisible()) await safeClick(ok, config.stepWaitMs);
    if (!(await appears(crop, 1500))) continue;
    if (!(await original.isVisible())) await through(crop, names.crop[0]);
    if (!(await appears(original, 3000))) continue;
    if (await safeClick(original, 3000).then(() => true, () => false)) break;
  }
  // "İleri" is on every page of this window: the next one is pressed only after the page has changed.
  const heading = async () => `${await dialog.getAttribute("aria-label").catch(() => "")}|${(await dialog.innerText().catch(() => "")).trim().split("\n")[0]}`;
  const forward = async () => {
    if (await ok.isVisible()) await safeClick(ok, config.stepWaitMs);
    const before = await heading();
    await through(next, names.next[0]);
    const deadline = Date.now() + config.stepWaitMs;
    while ((await ok.isVisible()) || (await heading()) === before) {
      if (await ok.isVisible()) await safeClick(ok, 1500).catch(() => {});
      if (Date.now() > deadline) throw new PublishStop("Instagram sonraki adıma geçmedi. Penceredeki sayfayı kontrol edin.");
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  await forward();

  const caption = names.caption.map((n) => page.getByLabel(n, { exact: true }).or(page.getByRole("textbox", { name: n, exact: true }))).reduce((a, b) => a.or(b)).first();
  const coverInput = dialog.locator("input[type=file][accept*=image]:not([accept*=video])").first();
  if (job.cover) {
    report("Kapak fotoğrafı ekleniyor");
    const found = await coverInput.waitFor({ state: "attached", timeout: config.stepWaitMs }).then(() => true, () => false);
    if (!found) throw new PublishStop("Kapak fotoğrafı alanı bulunamadı. Sayfa değişmiş olabilir.");
    await coverInput.setInputFiles(job.cover);
  }
  await forward();

  report("Açıklama yazılıyor");
  await need(caption, names.caption[0]);
  await write(caption, job.caption);
  await need(named(dialog, names.share), names.share[0]);
}

/** A post with photos, a video or only a text. Stops at the last button, whether it says "Paylaş" or "İleri". */
export async function fillFacebook(page: Page, job: PublishJob, config: PublishConfig, report: Report): Promise<void> {
  const { names, url } = config.facebook;
  const { named, appears, need, press, visit, write } = tools(page, "Facebook", config, names.last);
  const starts = new RegExp(`^(${names.composer.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "i");
  const composer = page.getByRole("button", { name: starts }).filter({ visible: true }).first();
  await visit(url, composer, names.composer[0], report);

  report("Yeni gönderi açılıyor");
  await press(composer, names.composer[0]);
  const dialog = page.getByRole("dialog").filter({ has: page.getByRole("textbox") }).last();
  const box = dialog.getByRole("textbox").first();
  await need(box, "Metin kutusu");

  if (job.files.length > 0) {
    report(job.files.length > 1 ? `${job.files.length} dosya yükleniyor` : "Dosya yükleniyor");
    const input = dialog.locator("input[type=file][accept*=image]").first();
    if ((await input.count()) === 0) await press(named(dialog, names.photo), names.photo[0]);
    await input.waitFor({ state: "attached", timeout: config.stepWaitMs }).catch(() => {
      throw new PublishStop("Facebook sayfasında dosya seçme alanı bulunamadı. Sayfa değişmiş olabilir.");
    });
    await input.setInputFiles(job.files, { timeout: config.uploadWaitMs });
  }
  report("Metin yazılıyor");
  if (job.caption) await write(box, job.caption);

  // The last button stays off until the upload is over.
  const last = named(dialog, names.last);
  await need(last, names.last[0]);
  const deadline = Date.now() + config.uploadWaitMs;
  while (!(await last.isEnabled())) {
    if (Date.now() > deadline) throw new PublishStop("Dosyanın yüklenmesi bitmedi. Penceredeki gönderiyi kontrol edin.");
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Chrome could not reach the site at all. */
const OFFLINE = /net::ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NETWORK_CHANGED|CONNECTION|UNSAFE_PORT|ADDRESS_UNREACHABLE|TIMED_OUT|PROXY)/;

const SITES = { instagram: fillInstagram, facebook: fillFacebook };
const siteOf = (platform: string) => (Object.hasOwn(SITES, platform) ? (platform as keyof typeof SITES) : null);

/** Windows the user can see; those of the tests are hidden. */
const visible = new WeakSet<BrowserContext>();

export type Launch = () => Promise<BrowserContext>;

/** The user's installed Chrome with a profile of its own, so their everyday Chrome can stay open. */
export const launchChrome: Launch = async () => {
  const { chromium } = await import("playwright-core");
  const profile = chromeProfile();
  mkdirSync(profile, { recursive: true });
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chrome", headless: false, viewport: null, chromiumSandbox: true, args: ["--start-maximized"],
  });
  visible.add(context);
  return context;
};

/** Shows the tab and puts its window before all others. */
export async function toFront(page: Page): Promise<void> {
  await page.bringToFront();
  if (visible.has(page.context())) await raiseChrome(chromeProfile());
}

export function createPublisher(config: PublishConfig, launch: Launch = launchChrome, decide?: Decide) {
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

  const canUseAi = (platform: string, kind: string, files: number): boolean =>
    Boolean(decide) && files > 0 && files <= 10 && Object.hasOwn(config.ai.sites, platform) && Object.hasOwn(config.ai.sites[platform].pages, kind);

  async function run(job: PublishJob, current: PublishStatus): Promise<void> {
    let page: Page | undefined;
    try {
      page = await open();
      await page.bringToFront();
      const site = siteOf(job.platform);
      const report: Report = (text, passing) => {
        current.text = text;
        if (!passing && current.steps.at(-1) !== text) current.steps.push(text);
      };
      let coverLeft = false;
      if (job.ai && decide) await prepareWithAi(page, job, config.ai, config, decide, report);
      else if (site) {
        try {
          await SITES[site](page, job, config, report);
        } catch (error) {
          // The page is not as expected: an AI looks for the way, from the start and in a new tab.
          const kind = job.kind ?? "gönderi";
          if (OFFLINE.test(String(error)) || (error instanceof PublishStop && error.final) || page.isClosed() || !decide || !canUseAi(job.platform, kind, job.files.length)) throw error;
          log("warn", "publish.ai_takes_over", { share: job.shareId, error: String((error as Error).message ?? error).slice(0, 500) });
          report("Sayfa beklenenden farklı, yapay zeka devraldı");
          const again = await page.context().newPage();
          await page.close();
          page = again;
          await prepareWithAi(page, { ...job, kind }, config.ai, config, decide, report);
          coverLeft = job.cover !== null;
        }
      } else throw new PublishStop("Bu platformda form doldurulamıyor.");
      await toFront(page);
      current.state = "ready";
      current.text = job.platform === "whatsapp" ? "Hazır. Chrome penceresinde kontrol edin; gönder tuşuna siz basın." : site === "facebook" ? "Hazır. Chrome penceresinde kontrol edin; İleri ve Paylaş'a siz basın." : "Hazır. Chrome penceresinde kontrol edin; Paylaş'a siz basın.";
      if (coverLeft) current.text += " Kapak fotoğrafını da siz seçin.";
      log("info", "publish.ready", { share: job.shareId });
    } catch (error) {
      const message = String((error as Error).message ?? error);
      current.state = "stopped";
      current.text = error instanceof PublishStop ? message
        : !page && /executable|not found|channel/i.test(message) ? "Google Chrome bulunamadı. Chrome kurulu olmalı."
          : !page ? "Paylaşım penceresi açılamadı. Açık kalmış bir paylaşım penceresi varsa kapatıp tekrar deneyin."
            : OFFLINE.test(message) ? "İnternet bağlantısı yok gibi görünüyor. Bağlantıyı kontrol edip Yeniden dene'ye basın."
            : page.isClosed() ? "Paylaşım penceresi kapatıldı." : "Sayfa beklendiği gibi davranmadı, durduruldu.";
      log("error", "publish.stopped", { share: job.shareId, at: current.text, error: message.slice(0, 1500) });
      if (page && !page.isClosed()) {
        await page.screenshot({ path: path.join(dataDir("logs"), `paylasim-${Date.now()}.png`), timeout: 5000 }).catch(() => {});
        // Whatever is done so far stays there for the user to go on with.
        await toFront(page).catch(() => {});
      }
    }
  }

  return {
    status: () => status,
    canFill(platform: string, kind: string | null, files: number): boolean {
      const site = siteOf(platform);
      if (!site || !config[site].kinds.includes(kind ?? "gönderi") || files > config[site].maxFiles) return false;
      return kind === "reels" ? files === 1 : files > 0 || site === "facebook";
    },
    /** Whether an AI may prepare it in the browser. */
    canUseAi,
    /** Starts in the background; false if another one is still being filled. */
    start(job: PublishJob): Promise<void> | false {
      if (status?.state === "running") return false;
      const current: PublishStatus = { shareId: job.shareId, state: "running", text: "Chrome açılıyor", steps: [] };
      status = current;
      return run(job, current);
    },
    isOpen: () => context !== null,
    close: () => context?.close(),
  };
}

export type Publisher = ReturnType<typeof createPublisher>;
