import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { dataRoot, projectRoot } from "./paths";

// The office folder (emlak-ofisim) is the context every AI works in, as a project folder is in an
// IDE. The AIs only read it. The app is the only writer, and it writes only new files into
// <customer>/yapay-zeka/<date time>/ (or yapay-zeka/<date time>/ at the top for general work).
// It never overwrites, moves or deletes anything there.

export interface OfficeConfig {
  root: string;
  customersDir: string;
  /** Holds listings, not a customer: MÜŞTERİLER/İLANLAR/AKTİF İLANLAR/<listing>/. */
  listingsDir: string;
  activeListingsDir: string;
  outputDir: string;
  outputExtensions: string[];
  treeMaxEntries: number;
  inlineTextMaxChars: number;
  uploadMaxBytes: number;
  /** Folders no AI may read even though reading is otherwise open (tokens, browser profiles). */
  denyRead: string[];
}

export const expandPath = (p: string) => p.replaceAll("{home}", homedir()).replaceAll("{data}", dataRoot());

export function loadOffice(): OfficeConfig {
  const raw = JSON.parse(readFileSync(path.join(projectRoot, "config", "office.json"), "utf8")) as OfficeConfig;
  const root = process.env.EMLAK_OFFICE_DIR ?? expandPath(raw.root);
  return { ...raw, root: path.resolve(root), denyRead: raw.denyRead.map(expandPath) };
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
      .filter((name) => ![office.listingsDir, office.activeListingsDir].some((d) => fold(d) === fold(name)))
      .sort((a, b) => a.localeCompare(b, "tr"));
  } catch {
    return [];
  }
}

/** How deep under MÜŞTERİLER the active listings folder may be: also finds <customer>/İLANLAR/AKTİF İLANLAR. */
const LISTING_DEPTH = 3;

/**
 * Every folder inside an "AKTİF İLANLAR" folder, as a path under MÜŞTERİLER with "/" in it
 * ("İLANLAR/AKTİF İLANLAR/Bornova 3+1"). That "/" tells a listing from a customer name.
 */
export function listActiveListings(office: OfficeConfig): string[] {
  const out: string[] = [];
  const walk = (parts: string[]) => {
    let names: string[];
    try {
      names = readdirSync(path.join(office.root, office.customersDir, ...parts), { withFileTypes: true })
        .filter((e) => e.isDirectory() && visible(e.name)).map((e) => e.name);
    } catch {
      return;
    }
    if (parts.length > 0 && fold(parts[parts.length - 1]) === fold(office.activeListingsDir)) {
      out.push(...names.filter((n) => n !== office.outputDir).map((n) => [...parts, n].join("/")));
    } else if (parts.length < LISTING_DEPTH) {
      for (const name of names) walk([...parts, name]);
    }
  };
  walk([]);
  return out.sort((a, b) => a.localeCompare(b, "tr"));
}

export const isListing = (name: string) => name.includes("/");
export const folderLabel = (name: string) => name.split("/").at(-1) ?? name;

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

/** Only files the app wrote can be shown in Explorer: inside the office and under yapay-zeka. */
export function isAppOutput(office: OfficeConfig, target: string): boolean {
  const resolved = path.resolve(target);
  return inside(office.root, resolved) && resolved.split(path.sep).includes(office.outputDir) && existsSync(resolved);
}
