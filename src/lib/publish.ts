import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, Locator, Page } from "playwright-core";
import { prepareWithAi, type AgentConfig, type Decide } from "./browser-agent";
import { NoExtension, dailyToFront, isDaily } from "./daily-chrome";
import { raiseChrome } from "./foreground";
import { parseTurkishNumber } from "./listing-details";
import { FORM_LABELS, categoryPath, type FormKey, type FormValues } from "./listing-form";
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
  /** Windows a site puts over its own page, e.g. asking to send notifications, and the buttons that only close them. */
  notes: { titles: string[]; close: string[] };
  /** maxFiles: photos and videos in one post; more than that is shared by hand. */
  instagram: { url: string; kinds: string[]; maxFiles: number; names: Names };
  /** composer: how the box on the home page starts, e.g. "Ne düşünüyorsun, Ali?"; last: ends a post; share: ends a Reels video or story. */
  facebook: { url: string; reelsUrl: string; storyUrl: string; kinds: string[]; maxFiles: number; names: Record<"composer" | "photo" | "last" | "next" | "story" | "share", string[]> };
  linkedin: { url: string; kinds: string[]; maxFiles: number; names: Record<"start" | "media" | "next" | "last", string[]> };
  /** at: places on the page as CSS, the same in every language. last: buttons that end it. */
  youtube: { url: string; kinds: string[]; maxFiles: number; at: Record<"pick" | "file" | "title" | "text" | "cover" | "notForKids" | "next" | "public" | "last", string>; last: string[] };
  /**
   * A listing form. categories: the only ones whose fields were seen on the real site. fields: where a value goes.
   * sections: groups of check boxes that each want a choice, or its own "none". Rules, duration (costs money) and the last button are not here.
   */
  sahibinden: {
    url: string; kinds: string[]; maxFiles: number; categories: string[][]; verify: string; last: string[]; quarterWord: string; none: string;
    at: Record<"next" | "title" | "text" | "section" | "warning" | "photos", string>;
    fields: { key: FormKey; at: string; type: "number" | "text" | "select"; optional?: boolean }[];
    sections: string[];
  };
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
  /** The same text in two parts, for sites with a field for the title. */
  title?: string;
  body?: string;
  /** Price, ada, parsel... for a listing site. */
  form?: FormValues;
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

/** In the user's everyday Chrome the app lets go of the tab before a password is typed there. */
export const signInFirst = (site: string) => new PublishStop(`Açılan sekmede ${site} hesabınıza giriş yapın, sonra Yeniden dene'ye basın.`, true);

/** passing = only says what is going on; does not belong in the list of what was done. */
export type Report = (text: string, passing?: boolean) => void;

const FORBIDDEN = /^(paylaş|share|hikayede paylaş|share to story|şimdi paylaş|share now|yayınla|publish|gönder|send)$/;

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
  const visit = async (url: string, home: Locator, what: string, report: Report, signInHere = true) => {
    report(`${site} açılıyor`);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    const password = page.locator("input[type=password]").filter({ visible: true }).first();
    // Some sign-in pages show no password field yet: "continue as", a code, a notice.
    const signIn = async () => {
      const { hostname, pathname } = new URL(page.url());
      return hostname === "accounts.google.com" || /\/(accounts|login|authwall|challenge|checkpoint|two_factor|two_step_verification)\b/.test(pathname) || password.isVisible();
    };
    const deadline = Date.now() + config.stepWaitMs;
    let asked = 0; // a signed-in user may only pass through such a page
    while (Date.now() < deadline && asked < 8) {
      if (await home.isVisible()) return;
      asked = (await signIn()) ? asked + 1 : 0;
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!asked) await need(home, what, 1);
    if (isDaily(page.context())) throw signInFirst(site);
    if (!signInHere) throw new PublishStop(`${site} girişi yapılmamış. Bu Chrome penceresini kapatın, Ayarlar'daki Sosyal medya hesapları bölümünden giriş yapın, sonra Yeniden dene'ye basın.`, true);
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
  /** The last button stays off until the upload is over. */
  const enabled = async (last: Locator) => {
    const deadline = Date.now() + config.uploadWaitMs;
    while (!(await last.isEnabled())) {
      if (Date.now() > deadline) throw new PublishStop("Dosyanın yüklenmesi bitmedi. Penceredeki gönderiyi kontrol edin.");
      await new Promise((r) => setTimeout(r, 250));
    }
  };
  const upload = async (input: Locator, files: string[], report: Report) => {
    report(files.length > 1 ? `${files.length} dosya yükleniyor` : "Dosya yükleniyor");
    await input.waitFor({ state: "attached", timeout: config.stepWaitMs }).catch(() => {
      throw new PublishStop(`${site} sayfasında dosya seçme alanı bulunamadı. Sayfa değişmiş olabilir.`);
    });
    await input.setInputFiles(files, { timeout: config.uploadWaitMs });
  };
  /** Presses "next" page by page until the wanted thing is there. */
  const until = async (target: Locator, next: Locator, what: string, pages: number) => {
    for (let i = 0; i < pages && !(await target.isVisible()); i++) {
      await need(next.or(target).first(), what);
      if (await target.isVisible()) return;
      await enabled(next);
      await safeClick(next, config.stepWaitMs, forbidden);
      await appears(target, 1500);
    }
    await need(target, what);
  };
  return { named, appears, need, press, visit, write, enabled, upload, until };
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

  const caption = names.caption.map((n) => page.getByLabel(n, { exact: true }).or(page.getByRole("textbox", { name: n, exact: true })))
    // Whatever it is called: the text box people type into in this window.
    .reduce((a, b) => a.or(b), dialog.locator("[contenteditable=true][role=textbox]")).filter({ visible: true }).first();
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
  if (job.kind === "reels") return fillFacebookReels(page, job, config, report);
  if (job.kind === "hikaye") return fillFacebookStory(page, job, config, report);
  const { names, url } = config.facebook;
  const { named, need, press, visit, write, enabled, upload } = tools(page, "Facebook", config, names.last);
  const starts = new RegExp(`^(${names.composer.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "i");
  const composer = page.getByRole("button", { name: starts }).filter({ visible: true }).first();
  await visit(url, composer, names.composer[0], report);

  report("Yeni gönderi açılıyor");
  await press(composer, names.composer[0]);
  const dialog = page.getByRole("dialog").filter({ has: page.getByRole("textbox") }).last();
  const box = dialog.getByRole("textbox").first();
  await need(box, "Metin kutusu");

  if (job.files.length > 0) {
    const input = dialog.locator("input[type=file][accept*=image]").first();
    if ((await input.count()) === 0) await press(named(dialog, names.photo), names.photo[0]);
    await upload(input, job.files, report);
  }
  report("Metin yazılıyor");
  if (job.caption) await write(box, job.caption);

  const last = named(dialog, names.last);
  await need(last, names.last[0]);
  await enabled(last);
}

async function fillFacebookReels(page: Page, job: PublishJob, config: PublishConfig, report: Report): Promise<void> {
  const { names, reelsUrl } = config.facebook;
  const { named, need, visit, write, enabled, upload, until } = tools(page, "Facebook", config, names.share);
  const dialog = page.getByRole("dialog").filter({ visible: true }).last();
  const input = dialog.locator("input[type=file][accept*=video]").first();
  await visit(reelsUrl, dialog.filter({ has: page.locator("input[type=file]") }), "Reels videosu oluştur", report);
  await upload(input, job.files, report);
  const share = named(dialog, names.share);
  await until(share, named(dialog, names.next), names.next[0], 4);
  report("Metin yazılıyor");
  const box = dialog.getByRole("textbox").first();
  await need(box, "Metin kutusu");
  if (job.caption) await write(box, job.caption);
  await enabled(share);
}

/** The picture or video only: a story on the web has no caption. */
async function fillFacebookStory(page: Page, job: PublishJob, config: PublishConfig, report: Report): Promise<void> {
  const { names, storyUrl } = config.facebook;
  const { named, need, visit, enabled, upload } = tools(page, "Facebook", config, names.share);
  await visit(storyUrl, named(page, names.story), names.story[0], report);
  await upload(page.locator("input[type=file][accept*=image]").first(), job.files, report);
  const share = named(page, names.share);
  await need(share, names.share[0], config.uploadWaitMs);
  await enabled(share);
}

/** Files first, then the text: LinkedIn shows the files on a page of their own, ended by "İleri". */
export async function fillLinkedin(page: Page, job: PublishJob, config: PublishConfig, report: Report): Promise<void> {
  const { names, url } = config.linkedin;
  const { named, need, press, visit, write, enabled, upload, until } = tools(page, "LinkedIn", config, names.last);
  const start = named(page, names.start);
  await visit(url, start, names.start[0], report);
  report("Yeni gönderi açılıyor");
  await press(start, names.start[0]);
  const dialog = page.getByRole("dialog").filter({ visible: true }).last();
  const box = dialog.getByRole("textbox").first();
  await need(box, "Metin kutusu");
  if (job.files.length > 0) {
    await press(named(dialog, names.media), names.media[0]);
    await upload(page.locator("input[type=file]").last(), job.files, report);
    await need(named(dialog, names.next), names.next[0], config.uploadWaitMs);
    await until(box, named(dialog, names.next), names.next[0], 2);
  }
  report("Metin yazılıyor");
  if (job.caption) await write(box, job.caption);
  const last = named(dialog, names.last);
  await need(last, names.last[0]);
  await enabled(last);
}

/** Every page of the upload window up to "Yayınla". YouTube keeps the video as a private draft from the moment the file is in. */
export async function fillYoutube(page: Page, job: PublishJob, config: PublishConfig, report: Report): Promise<boolean> {
  const { url, at, last } = config.youtube;
  const { need, press, visit, write, enabled, upload, until } = tools(page, "YouTube", config, last);
  const place = (css: string) => page.locator(css).filter({ visible: true }).first();
  // Google does not let anyone sign in inside a window that a program has opened.
  await visit(url, place(at.pick), "Dosya seç", report, false);
  await upload(page.locator(at.file).first(), job.files, report);

  const title = place(at.title);
  await need(title, "Başlık", config.uploadWaitMs);
  // YouTube puts the name of the file there a moment later; writing before that would be lost.
  const deadline = Date.now() + 10_000;
  while (!squash(await title.innerText()) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  report("Başlık ve açıklama yazılıyor");
  await write(place(at.text), job.body ?? job.caption);
  if (job.title) await write(title, job.title);

  let coverLeft = false;
  if (job.cover) {
    // Only a channel with a confirmed phone may have a cover of its own.
    const input = page.locator(at.cover).first();
    coverLeft = !(await input.waitFor({ state: "attached", timeout: 5000 }).then(() => input.setInputFiles(job.cover!, { timeout: config.stepWaitMs })).then(() => true, () => false));
    if (!coverLeft) report("Kapak fotoğrafı eklendi");
  }
  await press(place(at.notForKids), "Çocuklara özel değil");
  report("Görünürlük sayfasına geçiliyor");
  const open = place(at.public);
  await until(open, place(at.next), "İleri", 5);
  await press(open, "Herkese açık");
  const done = place(at.last);
  await need(done, last[0]);
  await enabled(done);
  return coverLeft;
}

const plain = (s: string) => squash(s).toLocaleLowerCase("tr-TR");

/**
 * sahibinden.com: category, then the long form. Each value is written only if it fits exactly; the rest is
 * named for the user. Stops before the rules, which only a person can accept. A phone or robot check stops it too.
 */
export async function fillSahibinden(page: Page, job: PublishJob, config: PublishConfig, report: Report): Promise<string> {
  const { url, at, fields, sections, categories, verify, last, quarterWord, none: noneText } = config.sahibinden;
  const { appears, need, press, visit, write, upload } = tools(page, "sahibinden.com", config, last);
  const form = job.form ?? {};
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const wanted = categoryPath(form.kategori).map(plain).join(">");
  const category = categories.find((c) => c.map(plain).join(">") === wanted);
  if (!category) throw new PublishStop("Bu ilan türünün formu henüz bilinmiyor. Bilgileri karttan kopyalayın.", true);
  const word = (text: string) => page.getByText(text, { exact: true }).filter({ visible: true }).last();
  const title = page.locator(at.title);
  const left: string[] = [];
  const warning = page.locator(at.warning).filter({ visible: true }).first();
  /** The site's own warnings ("Okudum, anladım") are for a person to read; the app never agrees to one. */
  const read = async () => {
    if (!(await warning.isVisible())) return;
    await toFront(page);
    report("sahibinden.com bir uyarı gösteriyor. Chrome'da okuyup kapatın; sonra kendiliğinden devam eder", true);
    if (!(await warning.waitFor({ state: "hidden", timeout: config.loginWaitMs }).then(() => true, () => false))) throw new PublishStop("sahibinden.com'un uyarısı kapatılmadığı için durduruldu. Okuyup kapatın; kalanını formda tamamlayın.", true);
    report("Forma devam ediliyor", true);
  };
  const tap = async (target: Locator) => {
    await read();
    try {
      await safeClick(target, Math.min(5000, config.stepWaitMs), last);
    } catch (error) {
      if (!(await warning.isVisible())) throw error; // it came up in between
      await read();
      await safeClick(target, config.stepWaitMs, last);
    }
  };
  try {
    await visit(url, word(category[0]).or(title).first(), category[0], report);
    if (!(await title.isVisible())) {
      report(`Kategori seçiliyor: ${category.join(" > ")}`);
      for (const [i, name] of category.entries()) {
        await press(word(name), name);
        // The next list comes a moment later; the last choice brings the button.
        await need(i + 1 < category.length ? word(category[i + 1]) : page.locator(at.next), category[i + 1] ?? "Devam");
      }
      await press(page.locator(at.next), "Devam");
      const deadline = Date.now() + config.stepWaitMs;
      while (!(await title.isVisible()) && !page.url().includes(verify) && Date.now() < deadline) await wait(250);
    }
    await need(title, "İlan Başlığı", 2000);
  } catch (error) {
    if (page.url().includes(verify)) throw new PublishStop("sahibinden.com telefon onayı istiyor. Açılan sekmede siz onaylayın, sonra Yeniden dene'ye basın.", true);
    throw error;
  }

  report("Başlık ve açıklama yazılıyor");
  await title.fill(job.title ?? "", { timeout: config.stepWaitMs });
  if (job.body) await write(page.locator(at.text), job.body);
  report("Fiyat ve ilan bilgileri yazılıyor");
  /** false = the site has no such choice, or the value is not a number. */
  const put = async ({ key, at: place, type }: (typeof fields)[number], value: string): Promise<boolean> => {
    const box = page.locator(place);
    const later = key === "ilçe" || key === "mahalle"; // off or empty until the choice before it
    if (!(await appears(box, 3000)) || (!later && !(await box.isEnabled()))) return false;
    if (type === "select") {
      const same = (s: string) => plain(key === "mahalle" ? s.replace(new RegExp(quarterWord, "iu"), "") : s).replace(",", ".");
      const deadline = Date.now() + Math.min(8000, config.stepWaitMs);
      for (;;) {
        const options = (await box.isEnabled()) ? await box.locator("option").allInnerTexts() : [];
        const hits = options.flatMap((o, i) => (same(o) === same(value) ? [i] : []));
        if (hits.length) {
          await box.selectOption({ index: hits[0] }, { timeout: config.stepWaitMs });
          if (hits.length > 1) left.push(`${FORM_LABELS[key]} (listede aynı addan ${hits.length} tane var, kontrol edin)`);
          return true;
        }
        if (Date.now() > deadline || (options.length > 1 && !later)) return false;
        await wait(300);
      }
    }
    const n = type === "number" ? parseTurkishNumber(value) : null;
    if (type === "number" && (n === null || !Number.isFinite(n))) return false;
    // The box takes whole numbers; a plot is never made bigger than it is.
    const text = n === null ? value : String(Math.floor(n));
    if (n !== null && !Number.isInteger(n)) left.push(`${FORM_LABELS[key]} (küsuratsız yazıldı)`);
    await box.fill("", { timeout: config.stepWaitMs });
    await box.pressSequentially(text, { timeout: config.stepWaitMs, delay: 30 }); // it puts the dots in while typing
    const there = await box.inputValue();
    return n === null ? squash(there) === squash(text) : there.replace(/\D/g, "") === text;
  };
  for (const field of fields) {
    const value = form[field.key];
    if (value ? !(await put(field, value)) : !field.optional) left.push(FORM_LABELS[field.key]);
  }

  report("Özellikler işaretleniyor");
  const features = (form.özellik ?? "").split(",").map(squash).filter(Boolean);
  for (const name of sections) {
    const none = page.getByText(noneText.replace("{bölüm}", name), { exact: true });
    const head = page.locator(at.section, { hasText: name }).first();
    if (!(await none.isVisible()) && (await appears(head, 3000))) await tap(head);
    if (!(await appears(none, 3000))) {
      left.push(name);
      continue;
    }
    let chosen = 0;
    for (const feature of [...features]) {
      if (!(await word(feature).isVisible())) continue;
      await tap(word(feature));
      features.splice(features.indexOf(feature), 1);
      chosen++;
    }
    if (!chosen) await tap(none);
  }
  left.push(...features.map((f) => `${f} (özelliklerde bulunamadı)`));

  const photos = job.files.filter((f) => /\.(jpe?g|png)$/i.test(f));
  if (photos.length < job.files.length) left.push("fotoğraf olmayan dosyalar");
  if (photos.length) {
    await read();
    const count = (n: string) => page.getByText(new RegExp(`^\\s*${n}\\s*/\\s*\\d+\\s*$`)).first();
    const before = parseInt((await count("\\d+").textContent({ timeout: 3000 }).catch(() => "")) || "0", 10);
    await upload(page.locator(at.photos).first(), photos, report);
    if (!(await appears(count(String(before + photos.length)), config.uploadWaitMs))) left.push("fotoğrafların tamamı");
  }
  return ` Haritada yeri ve ilan süresini siz seçin.${left.length ? ` Bakmanız gerekenler: ${[...new Set(left)].join(", ")}.` : ""}`;
}

/**
 * While such a window is open the page under it is locked, and nothing on it can be found. It may come
 * at any moment, so this looks for it as long as the form is being filled. Returns how to stop.
 */
function closeNotes(page: Page, { titles, close }: PublishConfig["notes"]): () => void {
  let on = true;
  const windows = page.locator("[role=dialog], [role=alertdialog]").filter({ visible: true });
  const has = (title: string) => page.getByRole("heading", { name: title, exact: true }).or(page.getByText(title, { exact: true }));
  const note = titles.map((t) => windows.and(page.getByLabel(t, { exact: true })).or(windows.filter({ has: has(t) }))).reduce((a, b) => a.or(b))
    .filter({ hasNot: page.locator("input[type=file], [contenteditable=true], textarea") }).last();
  void (async () => {
    while (on && !page.isClosed()) {
      for (const name of close) {
        const button = note.getByRole("button", { name, exact: true }).first();
        if (on && (await button.isVisible().catch(() => false))) {
          await safeClick(button, 1500).catch(() => {});
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  return () => { on = false; };
}

/** Chrome could not reach the site at all. */
const OFFLINE = /net::ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NETWORK_CHANGED|CONNECTION|UNSAFE_PORT|ADDRESS_UNREACHABLE|TIMED_OUT|PROXY)/;

/** true = the cover could not be put in and is left to the user; a text = what else is left. */
const SITES: Record<"instagram" | "facebook" | "linkedin" | "youtube" | "sahibinden", (page: Page, job: PublishJob, config: PublishConfig, report: Report) => Promise<boolean | string | void>> = { instagram: fillInstagram, facebook: fillFacebook, linkedin: fillLinkedin, youtube: fillYoutube, sahibinden: fillSahibinden };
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
  if (isDaily(page.context())) {
    await dailyToFront(page.context());
    return raiseChrome(null);
  }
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
    let stopNotes = () => {};
    try {
      page = await open();
      stopNotes = closeNotes(page, config.notes);
      await page.bringToFront();
      const site = siteOf(job.platform);
      const report: Report = (text, passing) => {
        current.text = text;
        if (!passing && current.steps.at(-1) !== text) current.steps.push(text);
      };
      let coverLeft = false;
      let rest = "";
      if (job.ai && decide) await prepareWithAi(page, job, config.ai, config, decide, report);
      else if (site) {
        try {
          const result = await SITES[site](page, job, config, report);
          coverLeft = result === true;
          if (typeof result === "string") rest = result;
        } catch (error) {
          // The page is not as expected: an AI looks for the way, from the start and in a new tab.
          const kind = job.kind ?? "gönderi";
          if (OFFLINE.test(String(error)) || (error instanceof PublishStop && error.final) || page.isClosed() || !decide || !canUseAi(job.platform, kind, job.files.length)) throw error;
          log("warn", "publish.ai_takes_over", { share: job.shareId, error: String((error as Error).message ?? error).slice(0, 500) });
          report("Sayfa beklenenden farklı, yapay zeka devraldı");
          if (!isDaily(page.context())) { // there it is the one tab the app may use
            const again = await page.context().newPage();
            await page.close();
            page = again;
            stopNotes();
            stopNotes = closeNotes(page, config.notes);
          }
          await prepareWithAi(page, { ...job, kind }, config.ai, config, decide, report);
          coverLeft = job.cover !== null;
        }
      } else throw new PublishStop("Bu platformda form doldurulamıyor.");
      await toFront(page);
      current.state = "ready";
      current.text = job.platform === "whatsapp" ? "Hazır. Chrome penceresinde kontrol edin; gönder tuşuna siz basın." : site === "facebook" && (job.kind ?? "gönderi") === "gönderi" ? "Hazır. Chrome penceresinde kontrol edin; İleri ve Paylaş'a siz basın."
        : site === "linkedin" ? "Hazır. Chrome penceresinde kontrol edin; Yayınla'ya siz basın."
        : site === "youtube" ? "Hazır. Chrome penceresinde kontrol edin; Yayınla'ya siz basın. Vazgeçerseniz video YouTube Studio'da taslak kalır; oradan silebilirsiniz." : "Hazır. Chrome penceresinde kontrol edin; Paylaş'a siz basın.";
      if (site === "sahibinden") current.text = `Form dolduruldu. Chrome'da her bilgiyi kontrol edin; kuralları onaylayıp Devam Et'e siz basın.${rest} Vazgeçerseniz sahibinden hesabınızda taslak ilan kalabilir; oradan silin.`;
      if (coverLeft) current.text += " Kapak fotoğrafını da siz seçin.";
      log("info", "publish.ready", { share: job.shareId });
    } catch (error) {
      const message = String((error as Error).message ?? error);
      current.state = "stopped";
      current.text = error instanceof PublishStop ? message
        : error instanceof NoExtension ? "Chrome'daki Emlak Asistanı eklentisi kurulu değil ya da cevap vermiyor. Ayarlar'daki Günlük Chrome bölümünden kurun, sonra Yeniden dene'ye basın."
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
    } finally {
      stopNotes();
      // The tab stays with the user; the app has no hold on it any more.
      if (context && isDaily(context)) {
        const daily = context;
        context = null;
        await daily.browser()?.close().catch(() => {});
      }
    }
  }

  return {
    status: () => status,
    canFill(platform: string, kind: string | null, files: number, category?: string): boolean {
      const site = siteOf(platform);
      if (!site || !config[site].kinds.includes(kind ?? "gönderi") || files > config[site].maxFiles) return false;
      if (site === "sahibinden") return config.sahibinden.categories.some((c) => c.map(plain).join(">") === categoryPath(category).map(plain).join(">"));
      return kind === "reels" || kind === "hikaye" ? files === 1 : files > 0 || site === "facebook" || site === "linkedin";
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
