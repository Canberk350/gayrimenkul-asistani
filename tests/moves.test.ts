import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createChatService } from "../src/lib/chat";
import { openDb, type Db } from "../src/lib/db";
import { moveOne, parseMoveBlocks, planMoves } from "../src/lib/moves";
import { fromCustomers, type OfficeConfig } from "../src/lib/office";
import { followCustomer, getSession } from "../src/lib/db/queries";
import type { Provider } from "../src/lib/providers/types";

let dir: string;
let office: OfficeConfig;
let db: Db;
const at = (p: string) => path.join(office.root, p);
const read = (p: string) => readFileSync(at(p), "utf8");
const saved = process.env.EMLAK_DATA_DIR;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak taşı "));
  process.env.EMLAK_DATA_DIR = path.join(dir, "veri");
  office = {
    root: path.join(dir, "ofis"), customersDir: "MÜŞTERİLER", listingsDir: "İLANLAR", activeListingsDir: "AKTİF İLANLAR",
    outputDir: "yapay-zeka", outputExtensions: ["md"], treeMaxEntries: 100, inlineTextMaxChars: 1000, uploadMaxBytes: 1000, denyRead: [],
  };
  for (const d of ["MÜŞTERİLER/SERKAN KANAT/EVRAKLAR", "MÜŞTERİLER/REYHAN ÇELİK", "FATURALAR", ".git"]) mkdirSync(at(d), { recursive: true });
  writeFileSync(at("MÜŞTERİLER/SERKAN KANAT/EVRAKLAR/tapu.pdf"), "serkan");
  writeFileSync(at("MÜŞTERİLER/REYHAN ÇELİK/tapu.pdf"), "reyhan");
  db = openDb(path.join(dir, "test.db"));
});
afterEach(() => {
  db.close();
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

const ACTIVE = "MÜŞTERİLER/İLANLAR/AKTİF İLANLAR";

describe("move lists", () => {
  it("reads the block and leaves the rest of the answer", () => {
    const { moves, invalid, rest } = parseMoveBlocks("Liste hazır.\n\n```taşı\nA/b -> C/b\nA/c → C/c\nsaçma\n```");
    expect(moves).toEqual([{ from: "A/b", to: "C/b" }, { from: "A/c", to: "C/c" }]);
    expect(invalid).toEqual(["saçma"]);
    expect(rest).toBe("Liste hazır.");
  });

  it("refuses paths outside the office, hidden ones, main folders, itself and taken names", () => {
    mkdirSync(path.join(dir, "dışarı"));
    symlinkSync(path.join(dir, "dışarı"), at("MÜŞTERİLER/kaçış"), "junction");
    const bad = [
      ["../veri", "FATURALAR/x"], ["MÜŞTERİLER/SERKAN KANAT", "../../x/y"], [".git/config", "FATURALAR/x"],
      ["MÜŞTERİLER", "FATURALAR/M"], ["MÜŞTERİLER/YOK", "FATURALAR/x"], ["MÜŞTERİLER/SERKAN KANAT", "MÜŞTERİLER/SERKAN KANAT/iç/x"],
      ["MÜŞTERİLER/SERKAN KANAT/EVRAKLAR/tapu.pdf", "MÜŞTERİLER/REYHAN ÇELİK/tapu.pdf"],
      ["MÜŞTERİLER/SERKAN KANAT/EVRAKLAR/tapu.pdf", "MÜŞTERİLER/REYHAN ÇELİK"],
      ["MÜŞTERİLER/SERKAN KANAT", "MÜŞTERİLER/kaçış/x"], ["MÜŞTERİLER/kaçış", "FATURALAR/x"],
    ].map(([from, to]) => ({ from, to }));
    const { planned, refused } = planMoves(office, bad);
    expect(planned).toEqual([]);
    expect(refused).toHaveLength(bad.length);
  });

  it("moves a file into a folder and never overwrites one that appeared after the list was shown", () => {
    const { planned } = planMoves(office, [{ from: "MÜŞTERİLER/SERKAN KANAT/EVRAKLAR/tapu.pdf", to: "FATURALAR/2026" }]);
    expect(planned).toEqual([{ from: "MÜŞTERİLER/SERKAN KANAT/EVRAKLAR/tapu.pdf", to: "FATURALAR/2026/tapu.pdf" }]);
    mkdirSync(at("FATURALAR/2026"));
    writeFileSync(at("FATURALAR/2026/tapu.pdf"), "başka");
    expect(() => moveOne(office, planned[0])).toThrow(/aynı adda/);
    expect(read("FATURALAR/2026/tapu.pdf")).toBe("başka");
    expect(read("MÜŞTERİLER/SERKAN KANAT/EVRAKLAR/tapu.pdf")).toBe("serkan");
  });

  it("moves only after approval, takes the chat along, and undo puts everything back", async () => {
    const provider: Provider = {
      id: "agy", label: "Gemini", readsFiles: true, isAvailable: () => true, modelId: (c) => c.model,
      run: async () => ({
        exitCode: 0, stderr: "", ms: 1, timedOut: false, cancelled: false,
        stdout: `Listeyi kontrol edin.\n\n\`\`\`taşı\nMÜŞTERİLER/SERKAN KANAT -> ${ACTIVE}/SERKAN KANAT\nMÜŞTERİLER/YOK -> ${ACTIVE}/YOK\n\`\`\``,
      }),
      parseOutput: (r) => ({ text: r.stdout, deniedActions: [] }),
      classifyError: () => null,
    };
    const tier = { model: "m", effort: "low" };
    const chat = createChatService({
      db, role: "ROL", office, isOnline: async () => true, providerFor: () => provider, loadCatalog: async () => [],
      config: {
        order: ["agy"], switching: { unknownResetRetryMinutes: 1 },
        routing: { strongMinChars: 400, strongWithAttachments: true, strongWithCustomer: false, strongKeywords: [] },
        history: { maxMessages: 12, maxChars: 12000, eventSummaryMax: 15, stateMaxChars: 3000 },
        providers: { agy: { label: "Gemini", command: "agy", timeoutMs: 1000, args: [], readsFiles: true, tiers: { light: tier, strong: tier } } },
      },
    });
    const id = chat.state().sessionId;
    chat.chooseCustomer(id, "SERKAN KANAT");
    const state = await chat.send("Serkan Kanat'ı aktif ilanlara taşı", id);
    const answer = state.messages.at(-1)!;
    expect(answer.content).toBe("Listeyi kontrol edin.\n\n**Taşınamayacaklar:**\n- MÜŞTERİLER/YOK: bulunamadı");
    expect(state.moves).toMatchObject([{ message_id: answer.id, status: "proposed", to_path: `${ACTIVE}/SERKAN KANAT` }]);
    expect(existsSync(at("MÜŞTERİLER/SERKAN KANAT"))).toBe(true);

    const moved = await chat.runMoves(answer.id, "apply");
    expect(moved.moveErrors).toEqual([]);
    expect(moved.customer).toBe("İLANLAR/AKTİF İLANLAR/SERKAN KANAT");
    expect(read(`${ACTIVE}/SERKAN KANAT/EVRAKLAR/tapu.pdf`)).toBe("serkan");
    expect(existsSync(at("MÜŞTERİLER/SERKAN KANAT"))).toBe(false);

    // A name given in the app goes back and forth with the folder.
    const active = "İLANLAR/AKTİF İLANLAR/SERKAN KANAT";
    expect(chat.nameListing(active, "  Osmanlar   Arsa ").labels[active].title).toBe("Osmanlar Arsa");
    expect(() => chat.nameListing("REYHAN ÇELİK", "x")).toThrow(/bulunamadı/);

    const back = await chat.runMoves(answer.id, "undo");
    expect(back.moves[0].status).toBe("undone");
    expect(back.customer).toBe("SERKAN KANAT");
    expect(read("MÜŞTERİLER/SERKAN KANAT/EVRAKLAR/tapu.pdf")).toBe("serkan");
    await chat.runMoves(answer.id, "apply");
    expect(chat.officeInfo().labels[active].title).toBe("Osmanlar Arsa");
  });

  it("the chat follows a folder moved to AKTİF İLANLAR beside MÜŞTERİLER", () => {
    const id = Number(db.prepare("INSERT INTO sessions (day, created_at, updated_at, customer) VALUES ('2026-12-26', 'x', 'x', 'REYHAN ÇELİK')").run().lastInsertRowid);
    followCustomer(db, fromCustomers(office, "MÜŞTERİLER/REYHAN ÇELİK"), fromCustomers(office, "İLANLAR/AKTİF İLANLAR/REYHAN ÇELİK"));
    expect(getSession(db, id)!.customer).toBe("../İLANLAR/AKTİF İLANLAR/REYHAN ÇELİK");
  });
});
