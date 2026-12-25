import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  customerDir, folderTree, isAppOutput, listCustomers, parseFileBlocks, safeFileName, stamp, writeOutputs,
  type OfficeConfig,
} from "../src/lib/office";
import { cleanUploadName, findUpload, saveUpload } from "../src/lib/uploads";

let root: string;
let office: OfficeConfig;
const SOURCE = "Tapu bilgisi: dokunulmayacak.";

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "emlak-ofisim test "));
  for (const d of ["MÜŞTERİLER/SELİN AKTAŞ/EVRAKLAR", "MÜŞTERİLER/ÖMER DEMİRCİ/FOTOĞRAFLAR", ".git", "FATURALAR"]) {
    mkdirSync(path.join(root, d), { recursive: true });
  }
  writeFileSync(path.join(root, "MÜŞTERİLER/SELİN AKTAŞ/EVRAKLAR/tapu.txt"), SOURCE, "utf8");
  office = {
    root, customersDir: "MÜŞTERİLER", outputDir: "yapay-zeka", outputExtensions: ["md", "txt", "csv", "html", "json"],
    treeMaxEntries: 100, inlineTextMaxChars: 10_000, uploadMaxBytes: 1_000_000, denyRead: [],
  };
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("office folder", () => {
  it("lists customers in Turkish order and accepts only existing folder names", () => {
    expect(listCustomers(office)).toEqual(["ÖMER DEMİRCİ", "SELİN AKTAŞ"]);
    expect(customerDir(office, "SELİN AKTAŞ")).toBe(path.join(root, "MÜŞTERİLER", "SELİN AKTAŞ"));
    expect(customerDir(office, "../FATURALAR")).toBeNull();
    expect(customerDir(office, "SERKAN")).toBeNull();
  });

  it("shows a file tree without hidden folders", () => {
    const tree = folderTree(root, 100);
    expect(tree).toContain("MÜŞTERİLER/");
    expect(tree).toContain("      tapu.txt");
    expect(tree).not.toContain(".git");
    expect(folderTree(root, 2)).toMatch(/kesildi/);
  });

  it("names folders by Istanbul date and time without colons", () => {
    expect(stamp(new Date("2026-12-25T14:50:00Z"))).toBe("2026-12-25 17.50");
  });
});

describe("files from answers", () => {
  it("takes file blocks out of the answer", () => {
    const answer = "İlanı hazırladım.\n\n```dosya: ilan metni.md\n# Satılık\n3+1 daire\n```\n\nBaşka bir şey?";
    const { files, rest } = parseFileBlocks(answer);
    expect(files).toEqual([{ name: "ilan metni.md", content: "# Satılık\n3+1 daire" }]);
    expect(rest).toBe("İlanı hazırladım.\n\nBaşka bir şey?");
    expect(parseFileBlocks("```md\nnormal kod\n```").files).toEqual([]);
  });

  it("makes names safe: no folders, no odd characters, allowed extensions only", () => {
    const ext = office.outputExtensions;
    expect(safeFileName("../../EVRAKLAR/tapu.txt", ext)).toBe("tapu.txt");
    expect(safeFileName("C:\\Windows\\x.md", ext)).toBe("x.md");
    expect(safeFileName("rapor:<ocak>?.md", ext)).toBe("raporocak.md");
    expect(safeFileName("virüs.exe", ext)).toBe("virüs.exe.md");
    expect(safeFileName("CON.txt", ext)).toBe("dosya.txt");
    expect(safeFileName("...", ext)).toBe("dosya.md");
  });

  it("writes only new files under the customer's yapay-zeka/<stamp>/ and never touches sources", () => {
    const now = new Date("2026-12-25T14:50:00Z");
    const first = writeOutputs(office, "SELİN AKTAŞ", [
      { name: "ilan.md", content: "bir" },
      { name: "../EVRAKLAR/tapu.txt", content: "kötü" },
    ], now);
    const second = writeOutputs(office, "SELİN AKTAŞ", [{ name: "ilan.md", content: "iki" }], now);
    const dir = path.join(root, "MÜŞTERİLER", "SELİN AKTAŞ", "yapay-zeka", "2026-12-25 17.50");
    expect(first.map((f) => f.path)).toEqual([path.join(dir, "ilan.md"), path.join(dir, "tapu.txt")]);
    expect(second[0].path).toBe(path.join(dir, "ilan (2).md"));
    expect(readFileSync(path.join(dir, "ilan.md"), "utf8")).toBe("bir");
    expect(readFileSync(path.join(root, "MÜŞTERİLER/SELİN AKTAŞ/EVRAKLAR/tapu.txt"), "utf8")).toBe(SOURCE);
    expect(readdirSync(path.join(root, "MÜŞTERİLER/SELİN AKTAŞ/EVRAKLAR"))).toEqual(["tapu.txt"]);
    expect(isAppOutput(office, first[0].path)).toBe(true);
    expect(isAppOutput(office, path.join(root, "MÜŞTERİLER/SELİN AKTAŞ/EVRAKLAR/tapu.txt"))).toBe(false);
  });

  it("puts general work under the office's own yapay-zeka folder and refuses unknown customers", () => {
    const [file] = writeOutputs(office, null, [{ name: "not.txt", content: "x" }], new Date("2026-12-25T15:00:00Z"));
    expect(file.path).toBe(path.join(root, "yapay-zeka", "2026-12-25 18.00", "not.txt"));
    expect(() => writeOutputs(office, "YOK BÖYLE", [{ name: "a.md", content: "x" }])).toThrow();
  });
});

describe("uploads", () => {
  it("stores uploads in the app folder per chat and finds them only by their id", () => {
    const saved = saveUpload(7, "C:\\fake\\Daire fotoğrafı.jpg", new Uint8Array([1, 2, 3]));
    expect(saved.name).toBe("Daire fotoğrafı.jpg");
    expect(findUpload(7, saved.id)?.size).toBe(3);
    expect(findUpload(8, saved.id)).toBeNull();
    expect(findUpload(7, "../../data/emlak.db")).toBeNull();
    expect(cleanUploadName("a<b>:c?.pdf")).toBe("abc.pdf");
  });
});
