import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createFolders, customerDir, folderTree, isAppOutput, listActiveListings, listingLabel, listCustomers, listPictures, parseFileBlocks, parseFolderBlocks, safeFileName, stamp, writeOutputs,
  type OfficeConfig,
} from "../src/lib/office";
import { picturesFor } from "../src/lib/chat";
import { prepareCodex } from "../src/lib/providers/codex";
import { folderName, officePath, type OfficeInfo } from "../src/app/components/types";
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
    root, customersDir: "MÜŞTERİLER", listingsDir: "İLANLAR", activeListingsDir: "AKTİF İLANLAR", outputDir: "yapay-zeka", outputExtensions: ["md", "txt", "csv", "html", "json"],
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

  it("lists active listings, directly or under a customer, and never as customers", () => {
    const base = mkdtempSync(path.join(tmpdir(), "emlak ilan "));
    try {
      const other = { ...office, root: base };
      expect(listActiveListings(other)).toEqual([]);
      for (const d of ["İLANLAR/Aktif İlanlar/Bornova 3+1", "İLANLAR/SATILAN/Eski", "SELİN AKTAŞ/İLANLAR/AKTİF İLANLAR/Villa"]) {
        mkdirSync(path.join(base, "MÜŞTERİLER", d), { recursive: true });
      }
      const direct = "İLANLAR/Aktif İlanlar/Bornova 3+1";
      expect(listActiveListings(other)).toEqual([direct, "SELİN AKTAŞ/İLANLAR/AKTİF İLANLAR/Villa"]);
      expect(listCustomers(other)).toEqual(["SELİN AKTAŞ"]);
      expect(customerDir(other, "İLANLAR/SATILAN/Eski")).toBeNull();
      expect(customerDir(other, "İLANLAR/Aktif İlanlar/../../SELİN AKTAŞ")).toBeNull();
      const [file] = writeOutputs(other, direct, [{ name: "ilan.md", content: "x" }]);
      expect(file.path.startsWith(path.join(base, "MÜŞTERİLER", "İLANLAR", "Aktif İlanlar", "Bornova 3+1", "yapay-zeka"))).toBe(true);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it("finds AKTİF İLANLAR beside MÜŞTERİLER and shows each listing with its owner", () => {
    const base = mkdtempSync(path.join(tmpdir(), "emlak yan "));
    try {
      const other = { ...office, root: base };
      const listing = (name: string, info?: string) => {
        mkdirSync(path.join(base, "İLANLAR/AKTİF İLANLAR", name, "EVRAKLAR"), { recursive: true });
        if (info !== undefined) writeFileSync(path.join(base, "İLANLAR/AKTİF İLANLAR", name, "EVRAKLAR/musteri-bilgileri.md"), info);
      };
      const info = (owner: string, title: string) => `\ufeff# Müşteri & Portföy Bilgileri\r\n\r\n- **Ad Soyad:** ${owner}\r\n- **Telefon:** \r\n- **Mülk / Portföy Adı:** ${title}\r\n`;
      mkdirSync(path.join(base, "MÜŞTERİLER/ERGÜN KARABACAK"), { recursive: true });
      listing("NAZAN ÖZAYDIN", info("NAZAN ÖZAYDIN", ""));
      listing("REYHAN ÇELİK", info("REYHAN ÇELİK", "Urla Taş Ev"));
      listing("Bayındır Zeytinlik", info("IŞIL İNCE", ""));
      listing("Boş");
      const at = (name: string) => `../İLANLAR/AKTİF İLANLAR/${name}`;
      const listings = listActiveListings(other);
      expect(listings).toEqual(["Bayındır Zeytinlik", "Boş", "NAZAN ÖZAYDIN", "REYHAN ÇELİK"].map(at));
      expect(listCustomers(other)).toEqual(["ERGÜN KARABACAK"]);
      expect(customerDir(other, at("REYHAN ÇELİK"))).toBe(path.join(base, "İLANLAR", "AKTİF İLANLAR", "REYHAN ÇELİK"));
      expect(customerDir(other, "../İLANLAR")).toBeNull();
      expect(customerDir(other, "../../kaçak")).toBeNull();
      expect(writeOutputs(other, at("Boş"), [{ name: "a.md", content: "x" }])).toHaveLength(1);

      const long = "Urla Yelaltı Deniz Manzaralı Müstakil 4+1 Villa";
      const screen = (given: Record<string, string> = {}) => {
        const labels = Object.fromEntries(listings.map((l) => [l, listingLabel(other, l, { title: given[l] })]));
        const o = { customersDir: "MÜŞTERİLER", labels } as unknown as OfficeInfo;
        expect(officePath(listings[0], o)).toBe("İLANLAR/AKTİF İLANLAR/Bayındır Zeytinlik");
        return listings.map((l) => folderName(l, o));
      };
      expect(screen()).toEqual(["Bayındır Zeytinlik (Işıl İnce)", "Boş", "Nazan Özaydın (ilan adı yok)", "Urla Taş Ev (Reyhan Çelik)"]);
      expect(screen({ [at("NAZAN ÖZAYDIN")]: long })[2]).toBe("Urla Yelaltı Deniz Manzaralı Mü… (Nazan Özaydın)");
      expect(folderName("ERGÜN KARABACAK", null)).toBe("ERGÜN KARABACAK");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it("does not depend on one folder layout", () => {
    const base = mkdtempSync(path.join(tmpdir(), "emlak düzen "));
    try {
      const other = { ...office, root: base };
      const make = (p: string, text?: string) => {
        mkdirSync(path.join(base, text === undefined ? p : path.dirname(p)), { recursive: true });
        if (text !== undefined) writeFileSync(path.join(base, p), text);
      };
      make("MÜŞTERİLER/ERGÜN KARABACAK/EVRAKLAR");
      make("İlanlar/Aktif Ilanlar/REYHAN ÇELİK/Urla Taş Ev/Fotolar"); // customer, then listing
      make("İlanlar/Aktif Ilanlar/REYHAN ÇELİK/Çeşme Arsa");
      make("İlanlar/Aktif Ilanlar/NAZAN ÖZAYDIN/tapu.pdf", "x"); // files directly inside, no info file
      make("İlanlar/Aktif Ilanlar/SERKAN KANAT/Belgeler/Müşteri Bilgileri.md", "Ad Soyad: SERKAN KANAT\nMülk Adı: Osmanlar Arsa");
      make("İlanlar/Aktif Ilanlar/ÖZKAN ÖNDER/desktop.ini", "x"); // empty for the user
      make("İlanlar/Satılanlar/ESKİ");
      const at = "../İlanlar/Aktif Ilanlar/";
      const given = { [`${at}NAZAN ÖZAYDIN`]: "Kemalpaşa Kagir Ev" } as Record<string, string>;
      const listings = listActiveListings(other);
      const o = { labels: Object.fromEntries(listings.map((l) => [l, listingLabel(other, l, { title: given[l] })])) } as unknown as OfficeInfo;
      expect(listings.map((l) => folderName(l, o)).sort()).toEqual([
        "Kemalpaşa Kagir Ev (Nazan Özaydın)", "Osmanlar Arsa (Serkan Kanat)", "Urla Taş Ev (Reyhan Çelik)", "ÖZKAN ÖNDER", "Çeşme Arsa (Reyhan Çelik)",
      ].sort());
      expect(customerDir(other, `${at}REYHAN ÇELİK/Urla Taş Ev`)).not.toBeNull();
      // The folder may also stand alone at the top.
      make("AKTİF İLANLAR/Bornova 3+1");
      expect(listActiveListings(other)).toContain("../AKTİF İLANLAR/Bornova 3+1");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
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

describe("folders from answers", () => {
  it("creates folders only inside the office and reuses existing spellings", () => {
    const { folders, rest } = parseFolderBlocks("Açıyorum.\n\n```klasör\nmüşteriler/ilanlar/AKTİF İLANLAR/Bornova 3+1\n../kaçak\n.git/x\nC:/Windows/x\nMÜŞTERİLER/SELİN AKTAŞ\nMÜŞTERİLER/SELİN AKTAŞ/EVRAKLAR/tapu.txt/x\n```");
    expect(rest).toBe("Açıyorum.");
    const result = createFolders(office, folders);
    expect(result.created).toEqual(["MÜŞTERİLER/ilanlar/AKTİF İLANLAR/Bornova 3+1"]);
    expect(result.existing).toEqual(["MÜŞTERİLER/SELİN AKTAŞ"]);
    expect(result.refused).toEqual(["../kaçak", ".git/x", "C:/Windows/x", "MÜŞTERİLER/SELİN AKTAŞ/EVRAKLAR/tapu.txt/x"]);
    expect(existsSync(path.join(root, "..", "kaçak"))).toBe(false);
    expect(readFileSync(path.join(root, "MÜŞTERİLER/SELİN AKTAŞ/EVRAKLAR/tapu.txt"), "utf8")).toBe(SOURCE);
    expect(listActiveListings(office).at(-1)).toContain("Bornova 3+1");
  });
});

describe("pictures for ChatGPT", () => {
  it("sends uploads always, folder photos only when asked for or named", () => {
    const dir = path.join(root, "MÜŞTERİLER/ÖMER DEMİRCİ");
    mkdirSync(path.join(dir, "FOTOĞRAFLAR/SEÇİLENLER"), { recursive: true });
    for (const f of ["a.jpg", "b.jpg", "SEÇİLENLER/salon.jpg", "tapu.pdf"]) writeFileSync(path.join(dir, "FOTOĞRAFLAR", f), "x");
    const rules = { max: 3, folderWords: ["foto"] };
    const upload = { id: "1", name: "ss.png", size: 5, path: "C:/u/ss.png" };
    const names = (text: string) => picturesFor(rules, text, [upload], dir).map((p) => path.basename(p));
    expect(names("Merhaba")).toEqual(["ss.png"]);
    expect(names("Fotoğraflara bak")).toEqual(["ss.png", "salon.jpg", "a.jpg"]);
    expect(names("B.JPG nasıl?")).toEqual(["ss.png", "b.jpg"]);
    expect(listPictures(dir, "")).toHaveLength(3);
    const args = prepareCodex({ files: {}, args: ["exec", "--json", "-"] }, { cwd: dir, readable: [], denyRead: [], images: ["C:/a b/ş.png"] }, "C:/ayar");
    expect(args.args.slice(0, 2)).toEqual(["exec", "--image=C:/a b/ş.png"]);
    expect(args.args.slice(-2)).toEqual(["--json", "-"]);
    expect(args.args.filter((a) => a.startsWith("mcp_servers.")).map((a) => a.split("=")[0])).toEqual(["mcp_servers.dosyalar.command", "mcp_servers.dosyalar.args"]);
    expect(args.files["dosya-okuyucu.json"]).toEqual({ office: dir, extra: [], areas: [], deny: [] });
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
