import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { uploadsDir } from "../src/lib/uploads";
import { aboutAreas, areaListing, namedFiles, type Area } from "../src/lib/areas";
import { createChatService } from "../src/lib/chat";
import { openDb, type Db } from "../src/lib/db";
import { moveOne, parseEditBlocks, planChanges, planDeletes, planMoves } from "../src/lib/moves";
import type { OfficeConfig } from "../src/lib/office";
import type { Provider, RunContext } from "../src/lib/providers/types";
import { recycle, restore } from "../src/lib/recycle";

// Desktop and Downloads: a throwaway pair, with the office on the desktop as on the real computers.
let dir: string;
let desk: string;
let down: string;
let office: OfficeConfig;
let db: Db;
const saved = process.env.EMLAK_DATA_DIR;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak masa "));
  process.env.EMLAK_DATA_DIR = path.join(dir, "veri");
  [desk, down] = [path.join(dir, "Desktop"), path.join(dir, "Downloads")];
  const areas: Area[] = [
    { id: "desktop", name: "Masaüstü", aliases: ["Desktop"], root: desk }, { id: "downloads", name: "İndirilenler", aliases: ["Downloads"], root: down },
  ];
  office = {
    root: path.join(desk, "emlak-ofisim"), customersDir: "MÜŞTERİLER", listingsDir: "İLANLARIM", activeListingsDir: "AKTİF İLANLARIM",
    outputDir: "yapay-zeka", outputExtensions: ["md", "txt"], treeMaxEntries: 100, inlineTextMaxChars: 5000, uploadMaxBytes: 1000, denyRead: [], areas,
  };
  for (const d of ["MÜŞTERİLER/AYŞE", "FATURALAR"]) mkdirSync(path.join(office.root, d), { recursive: true });
  mkdirSync(path.join(desk, "eski/iç"), { recursive: true });
  mkdirSync(down);
  writeFileSync(path.join(office.root, "MÜŞTERİLER/AYŞE/not.txt"), "ofis");
  writeFileSync(path.join(desk, "notlar.txt"), "bir\r\niki\r\n");
  writeFileSync(path.join(desk, "eski/iç/a.txt"), "a");
  writeFileSync(path.join(down, "tapu.pdf"), "tapu");
  db = openDb(path.join(dir, "test.db"));
});
afterEach(() => {
  db.close();
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

describe("Desktop and Downloads", () => {
  it("reads delete and change blocks and leaves the rest", () => {
    const r = parseEditBlocks("Bakın.\n\n```sil\nMasaüstü/a.txt\n- İndirilenler/b.txt\n```\n\n```değiştir: Masaüstü/n.txt\nyeni\n\nsatır\n```");
    expect(r).toEqual({ deletes: ["Masaüstü/a.txt", "İndirilenler/b.txt"], changes: [{ path: "Masaüstü/n.txt", content: "yeni\n\nsatır" }], rest: "Bakın." });
  });

  it("moves between the places and renames; a taken name, a link or an escape is refused", () => {
    symlinkSync(path.join(dir, "Downloads"), path.join(desk, "kısayol"), "junction");
    const { planned, refused } = planMoves(office, [
      { from: "İndirilenler/tapu.pdf", to: "MÜŞTERİLER/AYŞE" },
      { from: "Desktop/notlar.txt", to: "masaüstü/yeni ad.txt" },
      { from: "MÜŞTERİLER/AYŞE/not.txt", to: "Masaüstü" },
      { from: "Masaüstü/kısayol/tapu.pdf", to: "Masaüstü/x.pdf" },
      { from: "Masaüstü/../Downloads/tapu.pdf", to: "Masaüstü/x.pdf" },
      { from: "Masaüstü", to: "İndirilenler/m" },
      { from: "Masaüstü/emlak-ofisim", to: "İndirilenler" },
    ]);
    expect(planned).toEqual([
      { from: "İndirilenler/tapu.pdf", to: "MÜŞTERİLER/AYŞE/tapu.pdf" },
      { from: "Masaüstü/notlar.txt", to: "Masaüstü/yeni ad.txt" },
      { from: "MÜŞTERİLER/AYŞE/not.txt", to: "Masaüstü/not.txt" },
    ]);
    expect(refused).toHaveLength(4);
  });

  it("never deletes or rewrites anything in the office, whichever way the path is written", () => {
    const paths = ["MÜŞTERİLER/AYŞE/not.txt", "Masaüstü/emlak-ofisim/MÜŞTERİLER/AYŞE/not.txt", "Masaüstü/emlak-ofisim", "Masaüstü/EMLAK-OFISIM/FATURALAR", "Masaüstü", "Masaüstü/yok.txt"];
    expect(planDeletes(office, paths).planned).toEqual([]);
    expect(planChanges(office, paths.map((p) => ({ path: p, content: "x" }))).planned).toEqual([]);
    office.root = path.join(desk, "eski", "iç"); // the office deeper down: the folder around it is safe too
    expect(planDeletes(office, ["Masaüstü/eski"]).refused[0]).toContain("ofis klasörü");
    expect(planDeletes(office, ["Masaüstü/notlar.txt"]).planned).toEqual([{ from: "Masaüstü/notlar.txt", note: "1 KB" }]);
  });

  it("changes only text files, keeping their line ends", () => {
    const { planned, refused } = planChanges(office, [{ path: "Masaüstü/notlar.txt", content: "bir\nüç" }, { path: "İndirilenler/tapu.pdf", content: "x" }]);
    expect(planned).toEqual([{ from: "Masaüstü/notlar.txt", before: "bir\r\niki\r\n", after: "bir\r\nüç\r\n" }]);
    expect(refused[0]).toContain("metin dosyaları");
  });

  it("lists them without the office, and knows when a message is about them", () => {
    const list = areaListing(office, office.areas![0]);
    expect(list).toContain("notlar.txt");
    expect(list).toContain("eski/");
    expect(list).not.toContain("emlak-ofisim/");
    for (const t of ["Masaüstündeki dosya", "indirilenlere bak", "şunu sil", "MASAUSTU"]) expect(aboutAreas(t), t).toBe(true);
    for (const t of ["Silivri'de daire", "yüzde on indirim yap", "ilan metni yaz"]) expect(aboutAreas(t), t).toBe(false);
    expect(namedFiles(office.areas!, "notlar.txt ne diyor", 5000).texts).toEqual([{ path: "Masaüstü/notlar.txt", text: "bir\r\niki\r\n" }]);
  });

  const ANSWER = "Liste hazır.\n\n```sil\nMasaüstü/eski\n```\n\n```değiştir: Masaüstü/notlar.txt\nyeni\n```\n\n```taşı\nİndirilenler/tapu.pdf -> FATURALAR/tapu.pdf\n```";
  function chatWith(id: string, contexts: RunContext[] = [], prompts: string[] = [], answer = ANSWER, bin = new Map<string, string>(), rules?: { areas: []; uploadsOnly: boolean }) {
    const provider: Provider = {
      id, label: id, readsFiles: true, isAvailable: () => true, modelId: (c) => c.model, classifyError: () => null,
      run: async (prompt, _c, _s, context) => { prompts.push(prompt); contexts.push(context!); return { exitCode: 0, stderr: "", ms: 1, timedOut: false, cancelled: false, stdout: answer }; },
      parseOutput: (r) => ({ text: r.stdout, deniedActions: [] }),
    };
    const tier = { model: "m", effort: "low" };
    return createChatService({
      db, role: "ROL", office, isOnline: async () => true, providerFor: () => provider, loadCatalog: async () => [],
      recycle: async (f) => { bin.set(f, "x"); rmSync(f, { recursive: true }); },
      restore: (f) => bin.has(f) && (mkdirSync(f), true),
      config: {
        order: [id], switching: { unknownResetRetryMinutes: 1 }, routing: { strongMinChars: 400, strongWithAttachments: true, strongWithCustomer: false, strongKeywords: [] },
        history: { maxMessages: 12, maxChars: 12000, eventSummaryMax: 15, stateMaxChars: 3000 },
        providers: { [id]: { label: id === "grok" ? "Grok" : "Gemini", command: id, timeoutMs: 1000, args: [], readsFiles: true, tiers: { light: tier, strong: tier }, ...(id === "grok" ? { areas: ["desktop" as const], proposesFileWork: false } : {}), ...rules } },
      },
    });
  }

  it("touches nothing before approval, does all three after it, and undoes all three", async () => {
    const chat = chatWith("agy");
    const state = await chat.send("masaüstünü topla", chat.state().sessionId);
    const id = state.messages.at(-1)!.id;
    expect(state.moves.map((m) => [m.operation, m.status])).toEqual([["move", "proposed"], ["recycle", "proposed"], ["change", "proposed"]]);
    expect(existsSync(path.join(desk, "eski"))).toBe(true);
    expect(readFileSync(path.join(desk, "notlar.txt"), "utf8")).toBe("bir\r\niki\r\n");

    expect((await chat.runMoves(id, "apply")).moveErrors).toEqual([]);
    expect(existsSync(path.join(desk, "eski"))).toBe(false);
    expect(readFileSync(path.join(desk, "notlar.txt"), "utf8")).toBe("yeni\r\n");
    expect(existsSync(path.join(office.root, "FATURALAR/tapu.pdf"))).toBe(true);

    expect((await chat.runMoves(id, "undo")).moveErrors).toEqual([]);
    expect(existsSync(path.join(desk, "eski"))).toBe(true);
    expect(readFileSync(path.join(desk, "notlar.txt"), "utf8")).toBe("bir\r\niki\r\n");
    expect(existsSync(path.join(down, "tapu.pdf"))).toBe(true);

    writeFileSync(path.join(desk, "notlar.txt"), "babam yazdı");
    expect((await chat.runMoves(id, "apply")).moveErrors).toEqual(["notlar.txt: dosya bu arada değişmiş, dokunulmadı"]);
    expect(readFileSync(path.join(desk, "notlar.txt"), "utf8")).toBe("babam yazdı");
  });

  it("Grok sees only the desktop, and its lists are thrown away; a new file is still saved", async () => {
    const [contexts, prompts]: [RunContext[], string[]] = [[], []];
    const chat = chatWith("grok", contexts, prompts, `${ANSWER}\n\n\`\`\`ilan\nişlem: bitti\nad: x\n\`\`\`\n\n\`\`\`dosya: özet.md\nmerhaba\n\`\`\``);
    const state = await chat.send("masaüstünü topla", chat.state().sessionId);
    expect(state.moves).toEqual([]);
    expect(state.messages.at(-1)!.content).toContain("Grok dosya taşıyamaz, silemez ve değiştiremez");
    expect(state.messages.at(-1)!.files_json ?? JSON.stringify(state.messages.at(-1))).toContain("özet.md");
    expect(contexts[0]).toMatchObject({ areas: [{ name: "Masaüstü", root: desk }], denyRead: [down] });
    expect(prompts[0]).toContain("notlar.txt");
    expect(prompts[0]).not.toContain("tapu.pdf");
  });

  it("an AI for uploads only works in the chat's uploads, with the office and both areas closed", async () => {
    const [contexts, prompts]: [RunContext[], string[]] = [[], []];
    const chat = chatWith("grok", contexts, prompts, "Tamam.", undefined, { areas: [], uploadsOnly: true });
    const { sessionId } = await chat.send("masaüstüne bak", chat.state().sessionId);
    expect(contexts[0]).toMatchObject({ cwd: uploadsDir(sessionId), areas: [], denyRead: [desk, down, office.root] });
    expect(prompts[0]).toContain("içlerindeki dosyaları açamazsın");
    expect(prompts[0]).not.toContain("notlar.txt");
  });

  describe("G.M.D: what is in it stays", () => {
    const at = (p: string) => path.join(desk, p);
    beforeEach(() => {
      office.keepFolders = ["G.M.D"];
      for (const d of ["g.m.d/alt", "kutu/GMD 2026", "gmdurum"]) mkdirSync(at(d), { recursive: true });
      mkdirSync(path.join(office.root, "FATURALAR/G.M.D"), { recursive: true });
      for (const f of ["g.m.d/a.txt", "g.m.d/alt/b.txt", "kutu/GMD 2026/c.txt", "gmdurum/d.txt", "gmd not.txt"]) writeFileSync(at(f), f);
      writeFileSync(path.join(office.root, "FATURALAR/G.M.D/e.txt"), "e");
    });

    it("copies out of it, moves into it, and refuses to delete, change or rename there", () => {
      const { planned, refused } = planMoves(office, [
        { from: "Masaüstü/g.m.d/a.txt", to: "MÜŞTERİLER/AYŞE" }, { from: "Masaüstü/G.M.D", to: "İndirilenler/yedek" },
        { from: "FATURALAR/G.M.D/e.txt", to: "Masaüstü" }, { from: "Masaüstü/notlar.txt", to: "Masaüstü/g.m.d" },
        { from: "Masaüstü/gmdurum/d.txt", to: "İndirilenler" }, { from: "Masaüstü/gmd not.txt", to: "İndirilenler" },
        { from: "Masaüstü/g.m.d/a.txt", to: "Masaüstü/g.m.d/yeni.txt" }, { from: "Masaüstü/kutu", to: "İndirilenler/kutu" },
      ]);
      expect(planned.map((p) => [p.from, p.to, Boolean(p.copy)])).toEqual([
        ["Masaüstü/g.m.d/a.txt", "MÜŞTERİLER/AYŞE/a.txt", true], ["Masaüstü/g.m.d", "İndirilenler/yedek", true],
        ["FATURALAR/G.M.D/e.txt", "Masaüstü/e.txt", true], ["Masaüstü/notlar.txt", "Masaüstü/g.m.d/notlar.txt", false],
        ["Masaüstü/gmdurum/d.txt", "İndirilenler/d.txt", false], ["Masaüstü/gmd not.txt", "İndirilenler/gmd not.txt", false],
      ]);
      expect(refused).toHaveLength(2);
      const paths = ["Masaüstü/g.m.d", "Masaüstü/g.m.d/a.txt", "Masaüstü/kutu", "Masaüstü/kutu/GMD 2026/c.txt"];
      expect(planDeletes(office, paths).planned).toEqual([]);
      expect(planChanges(office, [{ path: "Masaüstü/g.m.d/a.txt", content: "x" }]).planned).toEqual([]);
      // A list from before this rule, still waiting for approval.
      expect(() => moveOne(office, { from: "Masaüstü/g.m.d/a.txt", to: "İndirilenler/a.txt" })).toThrow(/G\.M\.D/);
    });

    it("copies after approval; undo takes away the copy, or takes back what was put in", async () => {
      const chat = chatWith("agy", [], [], "Hazır.\n\n```taşı\nMasaüstü/g.m.d -> FATURALAR/kopya\nİndirilenler/tapu.pdf -> Masaüstü/g.m.d\n```");
      const state = await chat.send("g.m.d'yi taşı", chat.state().sessionId);
      const id = state.messages.at(-1)!.id;
      expect(state.moves.map((m) => m.operation)).toEqual(["copy", "move"]);
      expect((await chat.runMoves(id, "apply")).moveErrors).toEqual([]);
      const copy = path.join(office.root, "FATURALAR/kopya");
      for (const root of [at("g.m.d"), copy]) expect(readFileSync(path.join(root, "alt/b.txt"), "utf8")).toBe("g.m.d/alt/b.txt");
      expect(existsSync(at("g.m.d/tapu.pdf"))).toBe(true);
      expect((await chat.runMoves(id, "undo")).moveErrors).toEqual([]);
      expect(existsSync(copy)).toBe(false);
      expect(existsSync(at("g.m.d/a.txt"))).toBe(true);
      expect(existsSync(path.join(down, "tapu.pdf"))).toBe(true);
    });
  });

  it.skipIf(process.platform !== "win32")("really goes into the Recycle Bin and comes back", async () => {
    const file = path.join(desk, "çöp denemesi 'ğ' $x.txt");
    writeFileSync(file, "geri gelmeli");
    await recycle(file);
    expect(existsSync(file)).toBe(false);
    expect(restore(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toBe("geri gelmeli");
    expect(restore(file)).toBe(false);
  }, 60_000);
});
