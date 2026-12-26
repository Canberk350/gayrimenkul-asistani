import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createChatService } from "../src/lib/chat";
import { openDb } from "../src/lib/db";
import { NO_DETAILS, type ListingDetails } from "../src/lib/listing-details";
import type { OfficeConfig } from "../src/lib/office";
import type { Provider } from "../src/lib/providers/types";
import { createVideoMaker, ffmpegPath, joinArgs, jpegOrientation, loadVideoConfig, readSpec, textLines, type VideoJob } from "../src/lib/video";

const config = loadVideoConfig();
// The same templates in a small size, so a real render takes a moment.
const small = {
  ...config,
  formats: Object.fromEntries(Object.entries(config.formats).map(([k, f]) => [k, { ...f, width: f.width / 4, height: f.height / 4, safeTop: 0, safeBottom: 20 }])),
  templates: Object.fromEntries(Object.entries(config.templates).map(([k, t]) => [k, { ...t, sceneSeconds: 0.6 }])),
};
const details: ListingDetails = { location: "İzmir, Çiğli", price: 5250000, gross_m2: 2460.45, net_m2: null, rooms: "3+1", deal_type: "sale", url: null };
let dir: string;
let office: OfficeConfig;
const at = (name: string) => path.join(office.root, "İLANLARIM", name);
const make = (args: string[], out: string) => execFileSync(ffmpegPath(), ["-v", "error", "-y", ...args, out]);
const raw = (over: object = {}) => ({ template: "slayt", format: "reels", title: "Işıklı ğüşıöç Ev", scenes: [{ file: "İLANLARIM/salon şöyle.jpg" }], ...over });

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak video "));
  office = {
    root: path.join(dir, "ofis"), customersDir: "MÜŞTERİLER", listingsDir: "İLANLARIM", activeListingsDir: "AKTİF İLANLARIM", outputDir: "yapay-zeka",
    outputExtensions: ["md"], treeMaxEntries: 10, inlineTextMaxChars: 10, uploadMaxBytes: 10, denyRead: [],
  };
  mkdirSync(path.join(office.root, "İLANLARIM"), { recursive: true });
  // Left half red, right half blue: tells which way up a picture ended.
  make(["-f", "lavfi", "-i", "color=red:s=160x240", "-f", "lavfi", "-i", "color=blue:s=160x240", "-filter_complex", "hstack", "-frames:v", "1"], at("salon şöyle.jpg"));
  make(["-f", "lavfi", "-i", "testsrc=s=320x240:d=1"], at("tur.mp4"));
  writeFileSync(at("tapu.pdf"), "tapu");
  writeFileSync(path.join(dir, "gizli.jpg"), "x");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it("accepts only known templates, settings and files of the office", () => {
  expect(readSpec(raw(), office, config).scenes[0].file).toBe(at("salon şöyle.jpg"));
  const bad = (over: object) => () => readSpec(raw(over), office, config);
  expect(bad({ template: "constructor" })).toThrow(/şablonu yok/);
  expect(bad({ format: "tiktok" })).toThrow(/biçimi yok/);
  expect(bad({ scenes: [] })).toThrow(/en az bir/);
  expect(bad({ scenes: Array(21).fill({ file: "İLANLARIM/tur.mp4" }) })).toThrow(/En çok/);
  expect(bad({ scenes: [{ file: "İLANLARIM/tur.mp4", start: "1; rm" }] })).toThrow(/zamanı geçersiz/);
  expect(bad({ scenes: [{ file: "../gizli.jpg" }] })).toThrow(/bulunamadı/);
  expect(bad({ scenes: [{ file: "İLANLARIM/tapu.pdf" }] })).toThrow(/fotoğraf ya da video değil/);
  expect(bad({ music: "../x.mp3" })).toThrow(/müzik/);
});

it("writes only the listing's own numbers, clear of Instagram's buttons, and never puts text in the command", () => {
  for (const format of Object.keys(config.formats)) {
    for (const template of Object.keys(config.templates)) {
      const spec = readSpec(raw({ format, template, title: "Fiyatı 1 TL: 'tırnak' %{pts}" }), office, config);
      const lines = textLines(spec, details, config);
      const text = lines.map((l) => l.text).join("|");
      expect(text).toContain("5.250.000 TL");
      expect(text).toContain("2.460,45 m²");
      const f = config.formats[format];
      expect(lines.every((l) => l.y >= f.safeTop && l.y + l.size <= f.height - f.safeBottom)).toBe(true);
      expect(joinArgs(lines, 6, spec, config).join(" ")).not.toMatch(/tırnak|5\.250|pts/);
    }
  }
  expect(textLines(readSpec(raw({ title: "" }), office, config), NO_DETAILS, config)).toEqual([]);
});

function job(spec: VideoJob["spec"], done: { path: string; bytes: number }[]): VideoJob {
  return { sessionId: 1, spec, details, target: () => ({ dir: path.join(office.root, "yapay-zeka"), name: "Ev.mp4" }), onDone: (f) => void done.push(f) };
}
const info = (file: string) => {
  try {
    return execFileSync(ffmpegPath(), ["-hide_banner", "-i", file], { stdio: "pipe" }).toString();
  } catch (error) {
    return String((error as { stderr: Buffer }).stderr);
  }
};
const pixel = (file: string, x: string, y: string) =>
  [...execFileSync(ffmpegPath(), ["-v", "error", "-ss", "0.3", "-i", file, "-frames:v", "1", "-vf", `crop=2:2:${x}:${y},scale=1:1`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])];

it("makes a video from a lying-down phone photo and a clip; sources stay untouched and nothing is overwritten", async () => {
  // Orientation 6: the phone was upright, so the left side (red) belongs on top.
  const jpg = readFileSync(at("salon şöyle.jpg"));
  const exif = Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from("Exif\0\0"), ...Buffer.from("MM"), 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  writeFileSync(at("telefon.jpg"), Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]));
  expect([jpegOrientation(at("salon şöyle.jpg")), jpegOrientation(at("telefon.jpg"))]).toEqual([1, 6]);
  const before = readFileSync(at("telefon.jpg"));

  const maker = createVideoMaker(small);
  const done: { path: string; bytes: number }[] = [];
  const spec = readSpec(raw({ title: "Ev", scenes: [{ file: "İLANLARIM/telefon.jpg" }, { file: "İLANLARIM/tur.mp4", start: 0.2 }] }), office, small);
  await maker.start(job(spec, done));
  expect(maker.status()).toMatchObject({ state: "done", percent: 100 });
  expect(info(done[0].path)).toMatch(/270x480.*30 fps/);
  // The first picture is the cover on most platforms: not black.
  const first = execFileSync(ffmpegPath(), ["-v", "error", "-i", done[0].path, "-frames:v", "1", "-vf", "crop=2:2:iw/2:ih*0.2,scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  expect(Math.max(...first)).toBeGreaterThan(100);
  expect(info(done[0].path)).toMatch(/Duration: 00:00:01\.2/);
  const [top, middle] = [pixel(done[0].path, "iw/2", "ih*0.2"), pixel(done[0].path, "iw/2", "ih*0.7")];
  expect(top[0]).toBeGreaterThan(top[2]);
  expect(middle[2]).toBeGreaterThan(middle[0]);
  expect(readFileSync(at("telefon.jpg")).equals(before)).toBe(true);

  await maker.start(job({ ...spec, format: "youtube", template: "tanitim" }, done));
  expect(path.basename(done[1].path)).toBe("Ev (2).mp4");
  expect(info(done[1].path)).toMatch(/480x270/);
}, 60_000);

it("puts a video asked for in the chat back into that chat, with the listing's price", async () => {
  const listing = "../İLANLARIM/AKTİF İLANLARIM/Urla Ev";
  mkdirSync(path.join(office.root, "İLANLARIM/AKTİF İLANLARIM/Urla Ev"), { recursive: true });
  mkdirSync(path.join(office.root, "MÜŞTERİLER"), { recursive: true });
  const saved = process.env.EMLAK_DATA_DIR;
  process.env.EMLAK_DATA_DIR = path.join(dir, "veri");
  const db = openDb(path.join(dir, "video.db"));
  try {
    let answer = 'Olur.\n\n```video\n{"sablon":"slayt","bicimler":["hikaye"],"baslik":"Ev","sahneler":["İLANLARIM/salon şöyle.jpg"]}\n```';
    const jobs: VideoJob[] = [];
    const maker = createVideoMaker(small);
    const provider: Provider = {
      id: "agy", label: "Gemini", readsFiles: true, isAvailable: () => true, modelId: (c) => c.model,
      run: async () => ({ exitCode: 0, stdout: answer, stderr: "", ms: 1, timedOut: false, cancelled: false }),
      parseOutput: (r) => ({ text: r.stdout, deniedActions: [] }), classifyError: () => null,
    };
    const tier = { model: "m", effort: "low" };
    let finished: Promise<void> = Promise.resolve();
    const chat = createChatService({
      db, role: "ROL", office, isOnline: async () => true, providerFor: () => provider, loadCatalog: async () => [], opener: async () => {},
      videoMaker: { ...maker, start: (j, log) => (jobs.push(j), (finished = maker.start(j, log))) },
      config: {
        order: ["agy"], switching: { unknownResetRetryMinutes: 1 }, routing: { strongMinChars: 400, strongWithAttachments: true, strongWithCustomer: false, strongKeywords: [] },
        history: { maxMessages: 12, maxChars: 12000, eventSummaryMax: 15, stateMaxChars: 3000 },
        providers: { agy: { label: "Gemini", command: "agy", timeoutMs: 1000, args: [], readsFiles: true, tiers: { light: tier, strong: tier } } },
      },
    });
    const { sessionId } = chat.chooseCustomer(chat.newChat().sessionId, listing);
    chat.nameListing(listing, "", "", { price: "5.250.000" });
    const state = await chat.send("video yap", sessionId);
    expect(state.messages.at(-1)!.content).toBe("Olur.\n\nVideo hazırlanıyor; bitince bu sohbete gelir.");
    expect(jobs[0].details.price).toBe(5250000);
    await finished;
    const file = JSON.parse(chat.state(sessionId).messages.at(-1)!.files_json!)[0];
    expect(file.path).toMatch(/Urla Ev\\yapay-zeka\\[^\\]+\\Ev - Hikaye\.mp4$/);
    answer = '```video\n{"sablon":"slayt","bicimler":["reels"],"sahneler":["../gizli.jpg"]}\n```';
    expect((await chat.send("bir daha", sessionId)).messages.at(-1)!.content).toContain("Video başlatılamadı: Dosya bulunamadı");
  } finally {
    db.close();
    if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
    else process.env.EMLAK_DATA_DIR = saved;
  }
}, 60_000);

it("makes one video at a time and can be stopped", async () => {
  const maker = createVideoMaker(small);
  const done: { path: string; bytes: number }[] = [];
  const spec = readSpec(raw({ scenes: Array(10).fill({ file: "İLANLARIM/salon şöyle.jpg" }) }), office, small);
  const running = maker.start(job(spec, done));
  expect(() => maker.start(job(spec, done))).toThrow(/Başka bir video/);
  expect(maker.cancel()).toBe(true);
  await running;
  expect(maker.status()!.state).toBe("cancelled");
  expect(done).toEqual([]);
  expect(existsSync(path.join(office.root, "yapay-zeka", "Ev (3).mp4"))).toBe(false);
}, 60_000);
