import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { findAreas, type Area } from "./areas";
import { dataRoot, projectRoot } from "./paths";

// The office folder (emlak-ofisim) is the context every AI works in, as a project folder is in an
// IDE. The AIs only read it. The app is the only writer, and it writes only new files into
// <customer>/yapay-zeka/<date time>/ (or yapay-zeka/<date time>/ at the top for general work).
// It never overwrites, moves or deletes anything there.

export interface OfficeConfig {
  root: string;
  customersDir: string;
  /** Holds listings, not a customer: İLANLAR/AKTİF İLANLAR/<listing>/, beside or inside MÜŞTERİLER. */
  listingsDir: string;
  activeListingsDir: string;
  /** Made inside a new listing's folder. */
  newListingFolders?: string[];
  /** Folders whose contents always stay: things may be added, but taking something out only copies it. */
  keepFolders?: string[];
  outputDir: string;
  outputExtensions: string[];
  treeMaxEntries: number;
  inlineTextMaxChars: number;
  uploadMaxBytes: number;
  /** Folders no AI may read even though reading is otherwise open (tokens, browser profiles). */
  denyRead: string[];
  /** Desktop and Downloads: seen by the AIs, and worked in after approval (src/lib/areas.ts). */
  areas?: Area[];
}

export const expandPath = (p: string) => p.replaceAll("{home}", homedir()).replaceAll("{data}", dataRoot()).replaceAll("{app}", projectRoot);

export function loadOffice(): OfficeConfig {
  const raw = JSON.parse(readFileSync(path.join(projectRoot, "config", "office.json"), "utf8")) as OfficeConfig;
  const root = process.env.EMLAK_OFFICE_DIR ?? expandPath(raw.root);
  return { ...raw, root: path.resolve(root), denyRead: raw.denyRead.map(expandPath), areas: findAreas(path.resolve(root)) };
}

export function officeExists(office: OfficeConfig): boolean {
  try {
    return statSync(office.root).isDirectory();
  } catch {
    return false;
  }
}

const visible = (name: string) => !name.startsWith(".");

/** Folder names compared without case, and without the İ/I mix-ups of Turkish keyboards. */
export const fold = (name: string) => name.normalize("NFC").trim().toLocaleUpperCase("tr-TR").replaceAll("İ", "I");

/** Customer folder names under MÜŞTERİLER, alphabetical in Turkish. */
export function listCustomers(office: OfficeConfig): string[] {
  try {
    return readdirSync(path.join(office.root, office.customersDir), { withFileTypes: true })
      .filter((e) => e.isDirectory() && visible(e.name))
      .map((e) => e.name)
      .filter((name) => !isActiveDir(office, name) && stem(name) !== stem(office.listingsDir))
      .sort((a, b) => a.localeCompare(b, "tr"));
  } catch {
    return [];
  }
}

/** How deep in the office the active listings folder may be, wherever it is. */
const LISTINGS_DEPTH = 4;

/** Letters and digits only, no accents: "Aktif İlanlar" and "AKTIF_ILANLAR" look alike. */
export const plain = (name: string) => fold(name).normalize("NFD").replace(/[^A-Z0-9]/g, "");
/** Without the plural and "-ım": İLANLAR, İLANLARIM and İLAN are the same folder to the user. */
const stem = (name: string) => plain(name).replace(/LAR(IM)?$/, "");
const isActiveDir = (office: OfficeConfig, name: string) => plain(name).startsWith(stem(office.activeListingsDir));

/** Folders that hold one listing's papers and pictures, so their parent is a listing itself. */
const CONTENT = /EVRAK|BELGE|TAPU|SOZLESME|FOTO|RESIM|GORSEL|VIDEO|SOSYAL|SECIL|RAPOR/;

export function foldersIn(office: OfficeConfig, parts: string[]): { names: string[]; files: boolean } {
  try {
    const entries = readdirSync(path.join(office.root, ...parts), { withFileTypes: true }).filter((e) => visible(e.name));
    return {
      names: entries.filter((e) => e.isDirectory() && e.name !== office.outputDir).map((e) => e.name),
      files: entries.some((e) => e.isFile() && !/^(desktop\.ini|thumbs\.db)$/i.test(e.name)),
    };
  } catch {
    return { names: [], files: false };
  }
}

/** A path from the office folder as chats store it: from MÜŞTERİLER, so "../İLANLAR/..." is beside it. */
export const fromCustomers = (office: OfficeConfig, officePath: string) => path.posix.relative(office.customersDir, officePath);

/**
 * Every listing inside an "AKTİF İLANLAR" folder (<listing>/, or <customer>/<listing>/), as a path from MÜŞTERİLER with "/" in it
 * ("İLANLAR/AKTİF İLANLAR/Bornova 3+1", or "../İLANLAR/..." when it is beside MÜŞTERİLER).
 * That "/" tells a listing from a customer name.
 */
export function listActiveListings(office: OfficeConfig): string[] {
  const out: string[] = [];
  for (const parts of activeDirs(office)) {
    for (const name of foldersIn(office, parts).names) {
      const inner = foldersIn(office, [...parts, name]);
      // Only folders in it, none of them for papers or pictures: a customer with several listings.
      const customer = !inner.files && inner.names.length > 0 && !inner.names.some((n) => CONTENT.test(plain(n)));
      const found = customer ? inner.names.map((n) => [...parts, name, n]) : [[...parts, name]];
      out.push(...found.map((p) => fromCustomers(office, p.join("/"))));
    }
  }
  return out.sort((a, b) => a.localeCompare(b, "tr"));
}

/** Every "AKTİF İLANLAR" folder, as path parts from the office folder. */
export function activeDirs(office: OfficeConfig): string[][] {
  const out: string[][] = [];
  const walk = (parts: string[]) => {
    const { names } = foldersIn(office, parts);
    if (parts.length > 0 && isActiveDir(office, parts[parts.length - 1])) {
      out.push(parts);
    } else if (parts.length < LISTINGS_DEPTH) {
      // The config's spelling of MÜŞTERİLER, so stored paths stay the same whatever the disk says.
      const spell = (n: string) => (parts.length === 0 && fold(n) === fold(office.customersDir) ? office.customersDir : n);
      for (const name of names) walk([...parts, spell(name)]);
    }
  };
  walk([]);
  return out;
}

export const isListing = (name: string) => name.includes("/");
export const folderLabel = (name: string) => name.split("/").at(-1) ?? name;

/** What a listing is called and whose it is; null where nobody wrote it down. */
export interface ListingLabel {
  title: string | null;
  owner: string | null;
}

/** musteri-bilgileri.md, in the folder itself or in any folder directly inside it. */
function infoFiles(dir: string): string[] {
  const read = (d: string) => {
    try {
      return readdirSync(d, { withFileTypes: true }).filter((e) => visible(e.name));
    } catch {
      return [];
    }
  };
  const top = read(dir);
  const isInfo = (name: string) => /^MUSTERIBILGI.*(MD|TXT)$/.test(plain(name));
  return [
    ...top.filter((e) => e.isFile() && isInfo(e.name)).map((e) => path.join(dir, e.name)),
    ...top.filter((e) => e.isDirectory()).flatMap((d) =>
      read(path.join(dir, d.name)).filter((e) => e.isFile() && isInfo(e.name)).map((e) => path.join(dir, d.name, e.name))),
  ];
}

/** "Mülk / Portföy Adı" and "Ad Soyad" from the customer's info file, if there is one. */
function readInfo(dir: string): ListingLabel {
  for (const file of infoFiles(dir)) {
    let text: string;
    try {
      text = readFileSync(file, "utf8").slice(0, 20_000);
    } catch {
      continue;
    }
    const value = (key: string) => {
      for (const line of text.split(/\r?\n/)) {
        const [, name, rest] = /^[\s-]*([^:]+):\s*(.*)$/.exec(line.replaceAll("*", "")) ?? [];
        if (name && fold(name).startsWith(fold(key))) return rest.trim() || null;
      }
      return null;
    };
    return { title: value("Mülk") ?? value("İlan Adı"), owner: value("Ad Soyad") };
  }
  return { title: null, owner: null };
}

/**
 * The name given in the app wins, then the info file, then the folder. A folder that carries its
 * owner's name says nothing about the listing, so its title stays empty.
 */
export function listingLabel(office: OfficeConfig, listing: string, given: Partial<ListingLabel> = {}): ListingLabel {
  const parts = listing.split("/").filter((p) => p !== "..");
  const folder = folderLabel(listing);
  const info = readInfo(path.join(office.root, office.customersDir, ...listing.split("/")));
  const active = parts.findIndex((p) => isActiveDir(office, p));
  const parent = active >= 0 && parts.length - active > 2 ? parts[active + 1] // AKTİF İLANLAR/<customer>/<listing>
    : !listing.startsWith("../") && active > 0 && stem(parts[0]) !== stem(office.listingsDir) ? parts[0] // <customer>/.../AKTİF İLANLAR/<listing>
      : null;
  // Nobody wrote the owner down: once the listing has a name of its own, the folder's name stays beside it.
  const renamed = given.title && !plain(given.title).startsWith(plain(folder)) ? folder : null;
  const owner = given.owner ?? info.owner ?? parent ?? renamed;
  const title = given.title || info.title || (owner && fold(owner) === fold(folder) ? null : folder);
  return { title, owner };
}

/** Only an existing customer or active listing folder, named exactly; never a path someone typed. */
export function customerDir(office: OfficeConfig, name: string): string | null {
  const known = isListing(name) ? listActiveListings(office) : listCustomers(office);
  return known.includes(name) ? path.join(office.root, office.customersDir, ...name.split("/")) : null;
}

/** An indented list of folders and files, like an IDE's file tree. Hidden folders are skipped. */
export function folderTree(dir: string, maxEntries: number): string {
  const lines: string[] = [];
  let truncated = false;
  const walk = (current: string, depth: number) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true }).filter((e) => visible(e.name));
    } catch {
      return;
    }
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, "tr"));
    for (const entry of entries) {
      if (lines.length >= maxEntries) {
        truncated = true;
        return;
      }
      lines.push(`${"  ".repeat(depth)}${entry.name}${entry.isDirectory() ? "/" : ""}`);
      if (entry.isDirectory()) walk(path.join(current, entry.name), depth + 1);
    }
  };
  walk(dir, 0);
  if (truncated) lines.push(`… (liste ${maxEntries} kayıtta kesildi)`);
  return lines.join("\n");
}

const TEXT_EXTENSIONS = new Set([".md", ".txt", ".csv", ".json", ".html"]);

/** Text files under dir, for an AI that cannot open files itself (codex). */
export function readTextFiles(dir: string, maxChars: number, skipDir?: string): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  let used = 0;
  const walk = (current: string) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true }).filter((e) => visible(e.name));
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== skipDir) walk(full);
      } else if (TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        try {
          if (statSync(full).size > maxChars) continue;
          const text = readFileSync(full, "utf8");
          if (used + text.length > maxChars) return;
          used += text.length;
          out.push({ path: full, text });
        } catch {
          // Unreadable files are skipped.
        }
      }
    }
  };
  walk(dir);
  return out;
}

/** "2026-12-25 17.50" in Istanbul time. Windows does not allow ":" in names. */
export function stamp(now: Date = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}.${parts.minute}`;
}

export interface FileBlock {
  name: string;
  content: string;
}

// The AI asks for a file by writing a fenced block whose first line is  ```dosya: ad.md
const BLOCK = /^[ \t]*```[ \t]*dosya[ \t]*:[ \t]*([^\n`]+?)[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gim;

/** File requests in an answer, and the answer with those blocks taken out. */
export function parseFileBlocks(text: string): { files: FileBlock[]; rest: string } {
  const files: FileBlock[] = [];
  const rest = text.replace(BLOCK, (_, name: string, content: string) => {
    files.push({ name: name.trim(), content });
    return "";
  });
  return { files, rest: rest.replace(/\n{3,}/g, "\n\n").trim() };
}

const FOLDER_BLOCK = /^[ \t]*```[ \t]*klas[öo]r[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gim;
const MAX_NEW_FOLDERS = 30;
const MAX_FOLDER_DEPTH = 8;

/** Folder requests in an answer (one path per line), and the answer without those blocks. */
export function parseFolderBlocks(text: string): { folders: string[]; rest: string } {
  const folders: string[] = [];
  const rest = text.replace(FOLDER_BLOCK, (_, body: string) => {
    folders.push(...body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
    return "";
  });
  return { folders, rest: rest.replace(/\n{3,}/g, "\n\n").trim() };
}

/** Hidden names, "..", characters Windows refuses, reserved names: never part of a path we act on. */
export const badNamePart = (p: string) =>
  !p || p.length > 200 || /^\.|[.]$|[<>:"|?*\u0000-\u001f]/.test(p) || RESERVED.test(p.split(".")[0]);

/**
 * Creates the folders the AI asked for, inside the office only. It can only add. A part that exists under a slightly different spelling is reused.
 */
export function createFolders(office: OfficeConfig, wanted: string[]): { created: string[]; existing: string[]; refused: string[] } {
  const out = { created: [] as string[], existing: [] as string[], refused: wanted.slice(MAX_NEW_FOLDERS) };
  const realRoot = realpathSync(office.root);
  for (const raw of wanted.slice(0, MAX_NEW_FOLDERS)) {
    const parts = raw.replaceAll("\\", "/").replace(/\/+$/, "").split("/").map((p) => p.trim());
    if (parts.length > MAX_FOLDER_DEPTH || parts.some(badNamePart)) {
      out.refused.push(raw);
      continue;
    }
    try {
      let dir = realRoot;
      let made = false;
      for (const part of parts) {
        const same = readdirSync(dir, { withFileTypes: true }).filter((e) => fold(e.name) === fold(part));
        const match = same.find((e) => e.name === part) ?? same[0];
        // A file or a link with this name: a link could lead out of the office.
        if (match && !match.isDirectory()) throw new Error("not a plain folder");
        dir = path.join(dir, match?.name ?? part);
        if (!match) {
          mkdirSync(dir);
          made = true;
        }
      }
      if (!inside(realRoot, realpathSync(dir))) throw new Error("outside the office");
      (made ? out.created : out.existing).push(path.relative(realRoot, dir).replaceAll("\\", "/"));
    } catch {
      out.refused.push(raw);
    }
  }
  return out;
}

const PICTURE = /\.(png|jpe?g|webp|gif)$/i;
const PICTURE_MAX_BYTES = 20 * 1024 * 1024;
export const isPicture = (file: string, bytes: number) => PICTURE.test(file) && bytes > 0 && bytes <= PICTURE_MAX_BYTES;

/** Photos under dir: those named in the text first, then the chosen ones (SEÇİLENLER), then the rest. */
export function listPictures(dir: string, text: string): { path: string; named: boolean }[] {
  const found: { path: string; rank: number }[] = [];
  const wanted = fold(text);
  const walk = (current: string) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true }).filter((e) => visible(e.name));
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && PICTURE.test(entry.name)) {
        try {
          if (!isPicture(entry.name, statSync(full).size)) continue;
        } catch {
          continue;
        }
        const chosen = path.relative(dir, current).split(path.sep).some((p) => fold(p) === fold("SEÇİLENLER"));
        found.push({ path: full, rank: wanted.includes(fold(entry.name)) ? 0 : chosen ? 1 : 2 });
      }
    }
  };
  walk(dir);
  return found
    .sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path, "tr", { numeric: true }))
    .map(({ path: p, rank }) => ({ path: p, named: rank === 0 }));
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** A plain file name with an allowed extension; no folders, no characters Windows refuses. */
export function safeFileName(raw: string, extensions: string[]): string {
  let name = path.basename(raw.replaceAll("\\", "/"))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[ .]+|[ .]+$/g, "")
    .slice(0, 100);
  const ext = path.extname(name).slice(1).toLowerCase();
  if (!extensions.includes(ext)) name = `${name || "dosya"}.md`;
  const stem = path.basename(name, path.extname(name));
  if (!stem || RESERVED.test(stem)) name = `dosya${path.extname(name)}`;
  return name;
}

export interface WrittenFile {
  name: string;
  path: string;
  bytes: number;
}

/** True if target is inside root once links are resolved. */
function inside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/**
 * Writes the AI's files as new files into <customer or root>/yapay-zeka/<stamp>/. A name that is
 * already taken gets " (2)", " (3)"...: nothing is ever overwritten.
 */
export function writeOutputs(office: OfficeConfig, customer: string | null, files: FileBlock[], now = new Date()): WrittenFile[] {
  if (files.length === 0) return [];
  const dir = makeOutputDir(office, customer, now);

  return files.map((file) => {
    const wanted = safeFileName(file.name, office.outputExtensions);
    const ext = path.extname(wanted);
    const stem = wanted.slice(0, wanted.length - ext.length);
    for (let n = 1; n < 1000; n++) {
      const name = n === 1 ? wanted : `${stem} (${n})${ext}`;
      const target = path.join(dir, name);
      try {
        writeFileSync(target, file.content, { encoding: "utf8", flag: "wx" }); // wx: fails if it exists
        return { name, path: target, bytes: Buffer.byteLength(file.content) };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    throw new Error(`no free name for ${wanted}`);
  });
}

/** Makes <customer or root>/yapay-zeka/<stamp>/, the only place the app writes its own results to. */
export function makeOutputDir(office: OfficeConfig, customer: string | null, now = new Date()): string {
  const realRoot = realpathSync(office.root);
  const base = customer ? customerDir(office, customer) : office.root;
  if (!base) throw new Error(`customer folder not found: ${customer}`);
  // A link or junction could point the customer folder somewhere else; refuse that.
  if (customer && lstatSync(base).isSymbolicLink()) throw new Error("customer folder is a link");
  const outputRoot = path.join(base, office.outputDir);
  if (existsSync(outputRoot) && lstatSync(outputRoot).isSymbolicLink()) throw new Error("output folder is a link");
  const dir = path.join(outputRoot, stamp(now));
  mkdirSync(dir, { recursive: true });
  if (!inside(realRoot, realpathSync(dir))) throw new Error("output folder is outside the office");
  return dir;
}

/** Only files the app wrote can be shown in Explorer: inside the office and under yapay-zeka. */
export function isAppOutput(office: OfficeConfig, target: string): boolean {
  const resolved = path.resolve(target);
  return inside(office.root, resolved) && resolved.split(path.sep).includes(office.outputDir) && existsSync(resolved);
}
