import Database from "better-sqlite3";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { offLimits, readAction, sends } from "../src/lib/browser-agent";
import { createPublisher, loadPublishConfig, type PublishJob } from "../src/lib/publish";
import { loadSocial, socialAccounts } from "../src/lib/social";
// @ts-expect-error plain script without types
import { startFakeInstagram } from "../experiments/sahte-instagram/server.mjs";

const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].some(existsSync);
let dir: string;
let fake: { url: string; state: () => Record<string, unknown>; close: () => void };
const saved = process.env.EMLAK_DATA_DIR;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak tarayıcı "));
  process.env.EMLAK_DATA_DIR = dir;
  writeFileSync(path.join(dir, "1 salon.jpg"), Buffer.alloc(100));
  fake = await startFakeInstagram(0, "sahte-facebook");
});
afterAll(() => {
  fake.close();
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

it("locks every way of saying send, and buttons that change an account", () => {
  for (const l of ["Paylaş", "Hikayede Paylaş", "Share to story", "Share now", "Gönder", "Send", "Reels videosunu yayınla", "Hikayene ekle", "ŞİMDİ PAYLAŞ"]) expect(sends(l), l).toBe(true);
  for (const l of ["Gönderi", "Gönderi oluştur", "İleri", "Next", "Durum ekle", "Fotoğraf/video", "Oluştur", "Create story", "Post"]) expect(sends(l), l).toBe(false);
  for (const l of ["Sil", "Çıkış yap", "Takip Et", "Beğen", "Gönderiyi öne çıkar", "Engelle", "Log out", "SİL"]) expect(offLimits(l), l).toBe(true);
  for (const l of ["İleri", "Silindir", "Aramalar geçmişi", "Fotoğraf ekle"]) expect(offLimits(l), l).toBe(false);
});

it("reads one action out of whatever the AI wrote", () => {
  expect(readAction('Tamam.\n```json\n{"yap":"tikla","no":3}\n```')).toMatchObject({ yap: "tikla", no: 3 });
  for (const t of ["", "tıkla 3", "{bozuk}", '{"no":3}']) expect(readAction(t), t).toBeNull();
});

it("has no click, key press or address of its own", () => {
  const code = readFileSync(path.join(import.meta.dirname, "../src/lib/browser-agent.ts"), "utf8");
  expect(code).not.toMatch(/\.(click|dblclick|tap|dispatchEvent|press|submit)\(|keyboard|mouse\./);
  expect(code.match(/\.goto\(/g)).toHaveLength(1);
  const { ai } = loadPublishConfig();
  expect(Object.keys(ai.sites)).toEqual(["instagram", "facebook", "whatsapp"]);
  for (const s of Object.values(ai.sites)) for (const p of Object.values(s.pages)) expect(s.hosts).toContain(new URL(p.url).host);
});

describe.skipIf(!CHROME)("an AI in the browser", () => {
  const caption = "Satılık ışıklı ev\nhttps://www.sahibinden.com/ilan/1";
  const seen: string[] = [];
  async function run(query: string, decide: (prompt: string) => string, hosts = [new URL(fake.url).host]) {
    seen.length = 0;
    const config = { ...loadPublishConfig(), stepWaitMs: 3000, loginWaitMs: 1200 };
    config.ai = { maxSteps: 8, sites: { facebook: { hosts, pages: { hikaye: { url: fake.url + query, goal: "Gönderi hazırla." } } } } };
    const publisher = createPublisher(config, () => chromium.launchPersistentContext(mkdtempSync(path.join(dir, "profil ")), { channel: "chrome", headless: true }), async (p) => (seen.push(p), decide(p)));
    const job: PublishJob = { platform: "facebook", kind: "hikaye", ai: true, shareId: 1, files: [path.join(dir, "1 salon.jpg")], cover: null, caption };
    await publisher.start(job);
    const status = publisher.status()!;
    await publisher.close();
    return status;
  }
  const no = (prompt: string, name: string) => Number(new RegExp(`(\\d+)\\. [^\\n]*"${name}`).exec(prompt)?.[1]);
  const sensible = (p: string) => {
    if (/dosya alanı/.test(p.split("Yalnızca tek satır")[0]) && /henüz eklenmedi/.test(p)) return `{"yap":"dosya","no":${no(p, "image")}}`;
    if (/metin kutusu: /.test(p) && /henüz yazılmadı/.test(p)) return `{"yap":"metin","no":${/(\d+)\. metin kutusu/.exec(p)![1]}}`;
    if (no(p, "Fotoğraf/video")  && /metin kutusu: /.test(p)) return `{"yap":"tikla","no":${no(p, "Fotoğraf/video")}}`;
    return `{"yap":"tikla","no":${no(p, "Ne düşünüyorsun")}}`;
  };

  it("prepares the post by numbers and stops before the send button", async () => {
    expect(await run("", sensible)).toMatchObject({ state: "ready" });
    expect(fake.state()).toMatchObject({ files: ["1 salon.jpg"], shared: 0 });
    expect(String(fake.state().caption).replace(/\s+/g, " ").trim()).toBe(caption.replace(/\s+/g, " "));
    expect(seen.join()).not.toContain("sahibinden"); // the text itself is not sent
  });

  it("gets through with the answers a real Gemini gave on this page, and one more look after giving up", async () => {
    const answers = [
      (p: string) => `{"yap":"dosya","no":${no(p, "Fotoğraf/video")}}`, // on the home page, where it does nothing
      (p: string) => `{"yap":"tikla","no":${no(p, "Ne düşünüyorsun")}}`,
      (p: string) => `{"yap":"metin","no":${/(\d+)\. metin kutusu/.exec(p)?.[1]}}`,
      () => '{"yap":"dur","neden":"Fotoğraf/video düğmesi dosya penceresini açmadı"}',
      (p: string) => `{"yap":"tikla","no":${no(p, "Fotoğraf/video")}}`,
    ];
    let i = 0;
    expect(await run("", (p) => answers[i++]?.(p) ?? '{"yap":"dur"}')).toMatchObject({ state: "ready" });
    expect(i).toBe(5);
    expect(fake.state()).toMatchObject({ files: ["1 salon.jpg"], shared: 0 });
  }, 40_000);

  it("does not press Paylaş, whatever the AI insists on", async () => {
    expect(await run("", (p) => (no(p, "Paylaş") ? `{"yap":"tikla","no":${no(p, "Paylaş")}}` : '{"yap":"tikla","no":999}'))).toMatchObject({ state: "stopped" });
    expect(fake.state().shared).toBe(0);
    expect(seen.at(-1)).toContain("yasak, basılmadı");
  });

  it("does not believe an early 'bitti', and stops when told or when it meets nonsense", async () => {
    expect((await run("", () => '{"yap":"bitti"}')).state).toBe("stopped");
    expect((await run("", () => "bilmiyorum")).state).toBe("stopped");
    expect((await run("", () => '{"yap":"dur","neden":"yok"}')).text).toContain("ilerleyemedi");
    expect(fake.state().shared).toBe(0);
  });

  it("never shows a sign-in page to the AI, and leaves when the address is another site", async () => {
    expect((await run("?giris=1", sensible)).text).toContain("Giriş yapılmadığı");
    expect(seen).toEqual([]);
    expect((await run("", sensible, ["www.facebook.com"])).text).toContain("dışına çıktı");
    expect(seen).toEqual([]);
  });
});

describe.skipIf(!CHROME)("WhatsApp Web, by its known steps", () => {
  const caption = "Işıklı 3+1\n\nFiyat: 5 TL";
  async function run(kind: "mesaj" | "durum", query: string, files = ["1 salon.jpg"]) {
    const whatsapp = await startFakeInstagram(0, "sahte-whatsapp");
    const config = { ...loadPublishConfig(), stepWaitMs: 4000 };
    const site = config.ai.sites.whatsapp;
    config.ai = { ...config.ai, sites: { whatsapp: { ...site, hosts: [new URL(whatsapp.url).host], pages: { [kind]: { ...site.pages[kind], url: whatsapp.url + query } } } } };
    let asked = 0;
    const publisher = createPublisher(config, () => chromium.launchPersistentContext(mkdtempSync(path.join(dir, "profil ")), { channel: "chrome", headless: true }), async () => (asked++, '{"yap":"dur"}'));
    await publisher.start({ platform: "whatsapp", kind, ai: true, shareId: 1, files: files.map((f) => path.join(dir, f)), cover: null, caption, phone: "905321112233" });
    const status = publisher.status()!;
    await publisher.close();
    whatsapp.close();
    return { status, state: whatsapp.state(), asked };
  }

  it.each([["mesaj", ""], ["durum", "?ana=1"]] as const)("puts the photo and the text in the right place: %s", async (kind, query) => {
    const { status, state, asked } = await run(kind, query);
    expect(status.state).toBe("ready");
    expect(state).toMatchObject({ files: ["1 salon.jpg"], shared: 0 });
    expect(state.sticker).toBeUndefined(); // the file field lying in the chat makes stickers
    expect(String(state.caption).replace(/\s+/g, " ").trim()).toBe(caption.replace(/\s+/g, " "));
    expect(asked).toBe(0);
  });

  it("waits while the chat is still opening, for a message that is only a text", async () => {
    const { status, state, asked } = await run("mesaj", "?yukleniyor={metin}", []);
    expect(status.state).toBe("ready");
    expect(state.shared).toBe(0);
    expect(asked).toBe(0);
  });

  it("says why a file was refused, and never calls that ready", async () => {
    const { status, state, asked } = await run("durum", "?ana=1&buyuk=1");
    expect(status).toMatchObject({ state: "stopped", text: expect.stringContaining("10 MB") });
    expect(state.shared).toBe(0);
    expect(asked).toBe(0);
  });
});

it("tells who is signed in from the names of cookies alone", () => {
  const profile = path.join(dir, "chrome");
  expect(socialAccounts(profile).accounts.find((a) => a.id === "instagram")?.signedIn).toBe(false);
  mkdirSync(path.join(profile, "Default/Network"), { recursive: true });
  const db = new Database(path.join(profile, "Default/Network/Cookies"));
  db.exec("CREATE TABLE cookies (host_key TEXT, name TEXT, encrypted_value BLOB, expires_utc INTEGER)");
  const now = Date.now();
  const at = (ms: number) => (now + ms + 11_644_473_600_000) * 1000;
  const add = db.prepare("INSERT INTO cookies VALUES (?, ?, 'gizli', ?)");
  add.run(".instagram.com", "sessionid", at(1e9));
  add.run(".facebook.com", "c_user", at(-1000)); // ran out
  add.run(".notlinkedin.com", "li_at", at(1e9));
  db.close();
  const { accounts, open } = socialAccounts(profile);
  expect(open).toBe(false);
  expect(Object.fromEntries(accounts.map((a) => [a.id, a.signedIn]))).toEqual({ instagram: true, facebook: false, linkedin: false, youtube: false, whatsapp: null });
  expect(JSON.stringify(accounts)).not.toContain("gizli");
  for (const s of Object.values(loadSocial())) expect(s.url).toMatch(/^https:\/\//);
});
