import { existsSync, mkdirSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync, type Dirent } from "node:fs";
import { cp, rm } from "node:fs/promises";
import path from "node:path";
import { readUtf8, sizeText } from "./areas";
import { badNamePart, fold, type OfficeConfig } from "./office";
import { projectRoot } from "./paths";

// Moving files and folders inside the office (PROMPT.md part 8, rules 6 and 7). The AI only writes
// a list; the user sees it and presses "Taşı"; "Geri al" puts everything back. Nothing is ever
// overwritten: a taken name stops that move.
// Desktop and Downloads (areas.ts) are open too, and there also deleting (into the Recycle Bin) and
// changing a text file. In the office itself neither exists.

export interface MovePair {
  from: string;
  to: string;
  /** The original stays: it is in a folder whose contents always stay (office.keepFolders). */
  copy?: boolean;
}

/** An error whose text is shown next to the item. */
export class MoveError extends Error {}

const MAX_MOVES = 200;
const MAX_DEPTH = 12;
const FENCE_END = String.raw`[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*\`\`\`[ \t]*$`;
const DELETE_BLOCK = new RegExp(String.raw`^[ \t]*\`\`\`[ \t]*sil${FENCE_END}`, "gim");
const CHANGE_BLOCK = new RegExp(String.raw`^[ \t]*\`\`\`[ \t]*de[ğg]i[şs]tir[ \t]*:[ \t]*([^\n\`]+?)${FENCE_END}`, "gim");
const BLOCK = /^[ \t]*```[ \t]*ta[şs][ıi][ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gim;

/** Move requests in an answer ("eski yol -> yeni yol", one per line), and the answer without them. */
export function parseMoveBlocks(text: string): { moves: MovePair[]; invalid: string[]; rest: string } {
  const moves: MovePair[] = [];
  const invalid: string[] = [];
  const rest = text.replace(BLOCK, (_, body: string) => {
    for (const line of body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      const sides = line.split(/\s*(?:->|→|=>)\s*/);
      if (sides.length === 2 && sides[0] && sides[1] && moves.length < MAX_MOVES) moves.push({ from: sides[0], to: sides[1] });
      else invalid.push(line);
    }
    return "";
  });
  return { moves, invalid, rest: rest.replace(/\n{3,}/g, "\n\n").trim() };
}

export interface TextChange {
  path: string;
  content: string;
}

/** Delete requests (one path per line) and new texts for files, and the answer without them. */
export function parseEditBlocks(text: string): { deletes: string[]; changes: TextChange[]; rest: string } {
  const deletes: string[] = [];
  const changes: TextChange[] = [];
  const rest = text
    .replace(DELETE_BLOCK, (_, body: string) => {
      deletes.push(...body.split(/\r?\n/).map((l) => l.trim().replace(/^- /, "")).filter(Boolean));
      return "";
    })
    .replace(CHANGE_BLOCK, (_, file: string, content: string) => {
      changes.push({ path: file.trim(), content });
      return "";
    });
  return { deletes: deletes.slice(0, MAX_MOVES), changes: changes.slice(0, 20), rest: rest.replace(/\n{3,}/g, "\n\n").trim() };
}

function split(raw: string): string[] {
  const parts = raw.replaceAll("\\", "/").replace(/\/+$/, "").split("/").map((p) => p.trim());
  if (parts.length > MAX_DEPTH || parts.some(badNamePart)) throw new MoveError("yol geçersiz");
  // MÜŞTERİLER, FATURALAR, AGENTS.md... are the office itself.
  if (parts.length < 2) throw new MoveError("ofisin ana klasörleri ve dosyaları taşınamaz");
  return parts;
}

/** The entry with this name in dir; the exact spelling first, then one that differs only in case or İ/I. */
function find(dir: string, name: string): Dirent | undefined {
  const same = readdirSync(dir, { withFileTypes: true }).filter((e) => fold(e.name) === fold(name));
  const match = same.find((e) => e.name === name) ?? (same.length === 1 ? same[0] : undefined);
  if (!match && same.length > 1) throw new MoveError("aynı adda birden çok dosya var");
  if (match && !match.isDirectory() && !match.isFile()) throw new MoveError("bağlantılar taşınamaz");
  return match;
}

interface Place {
  /** Real folder the parts start from: the office, the Desktop or Downloads. */
  root: string;
  parts: string[];
  inOffice: boolean;
}

const startsWith = (parts: string[], head: string[]) => head.every((h, i) => parts[i] !== undefined && fold(h) === fold(parts[i]));

/** Which folder a path is in. "Masaüstü/emlak-ofisim/x" is the office, with the office's rules. */
function locate(office: OfficeConfig, raw: string, isTarget = false): Place {
  const parts = raw.trim().replaceAll("\\", "/").replace(/\/+$/, "").split("/").map((p) => p.trim());
  const area = office.areas?.find((a) => [a.name, ...a.aliases].some((n) => fold(n) === fold(parts[0])));
  const root = realpathSync(office.root);
  if (!area) return { root, parts: split(raw), inOffice: true };
  const areaRoot = realpathSync(area.root);
  const rest = parts.slice(1);
  if (rest.length > MAX_DEPTH || rest.some((p) => badNamePart(p) || /^(desktop\.ini|thumbs\.db)$/i.test(p))) throw new MoveError("yol geçersiz");
  for (const own of [root, projectRoot]) {
    const inside = path.relative(areaRoot, own);
    if (inside === "" || inside.startsWith("..") || path.isAbsolute(inside)) continue;
    const head = inside.split(path.sep);
    if (startsWith(rest, head)) {
      if (own === root && rest.length > head.length) return { root, parts: split(rest.slice(head.length).join("/")), inOffice: true };
      throw new MoveError(own === root ? "ofis klasörünün kendisine dokunulamaz" : "uygulamanın kendi klasörüne dokunulamaz");
    }
    // A folder that has the office or the app somewhere in it.
    if (!isTarget && rest.length && startsWith(head, rest)) throw new MoveError("içinde ofis klasörü ya da uygulama var");
  }
  if (rest.length === 0 && !isTarget) throw new MoveError(`${area.name} klasörünün kendisine dokunulamaz`);
  return { root: areaRoot, parts: rest, inOffice: false };
}

/** An existing file or folder in the office, on the Desktop or in Downloads. */
export function findAnywhere(office: OfficeConfig, raw: string): { full: string; isFile: boolean; inOffice: boolean } {
  const { root, parts, inOffice } = locate(office, raw);
  return { ...walk(root, parts), inOffice };
}

interface Resolved {
  source: string;
  target: string;
  /** Parent folders of the target that do not exist yet, outermost first. */
  missing: string[];
}

/** An existing file or folder inside the office. Paths cannot leave it: no "..", no links. */
export function findEntry(office: OfficeConfig, raw: string): { full: string; isFile: boolean } {
  return walk(realpathSync(office.root), split(raw));
}

function walk(root: string, parts: string[]): { full: string; isFile: boolean } {
  let full = root;
  let isFile = false;
  for (const part of parts) {
    const entry: Dirent | undefined = isFile ? undefined : find(full, part);
    if (!entry) throw new MoveError("bulunamadı");
    full = path.join(full, entry.name);
    isFile = entry.isFile();
  }
  return { full, isFile };
}

/** Checks one move against the disk as it is now. */
function resolve(office: OfficeConfig, move: MovePair): Resolved {
  const { full: source, isFile: sourceIsFile } = findAnywhere(office, move.from);

  const { root, parts: wanted } = locate(office, move.to, true);
  if (wanted.length === 0) wanted.push(path.basename(source)); // "-> Masaüstü"
  // "…/FOTOĞRAFLAR" for a photo means "into that folder", also when it does not exist yet.
  if (sourceIsFile && path.extname(wanted[wanted.length - 1]).toLowerCase() !== path.extname(source).toLowerCase()) {
    wanted.push(path.basename(source));
  }
  let target = root;
  const missing: string[] = [];
  for (let i = 0; i < wanted.length; i++) {
    const last = i === wanted.length - 1;
    const entry: Dirent | undefined = missing.length ? undefined : find(target, wanted[i]);
    target = path.join(target, entry?.name ?? wanted[i]);
    if (target === source && last) throw new MoveError("zaten orada");
    if (!entry && !last) missing.push(target);
    if (entry?.isFile()) throw new MoveError(last ? "orada aynı adda bir dosya var" : "hedef bir klasör değil");
    // The target is an existing folder: move into it, keeping the name.
    if (entry && last) wanted.push(path.basename(source));
    if (wanted.length > MAX_DEPTH + 1) throw new MoveError("orada aynı adda bir klasör var");
  }
  if (target.startsWith(source + path.sep)) throw new MoveError("bir klasör kendi içine taşınamaz");
  return { source, target, missing };
}

/** A full path as it is shown and stored: from the office folder, or "Masaüstü/...". */
function relative(office: OfficeConfig, full: string): string {
  const within = (root: string) => {
    const rel = path.relative(realpathSync(root), full);
    return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? rel.replaceAll("\\", "/") : null;
  };
  const inOffice = within(office.root);
  if (inOffice) return inOffice;
  for (const area of office.areas ?? []) {
    const rel = within(area.root);
    if (rel) return `${area.name}/${rel}`;
  }
  throw new MoveError("yol geçersiz");
}

/** The keepFolders entry a folder's name stands for: "G.M.D", "gmd" and "GMD 2026" are the same. */
function keepName(office: OfficeConfig, name: string): string | undefined {
  return office.keepFolders?.find((k) => {
    const letters = [...fold(k)].filter((c) => /[\p{L}\p{N}]/u.test(c));
    return new RegExp(`^${letters.join("[^\\p{L}\\p{N}]*")}(?!\\p{L})`, "u").test(fold(name));
  });
}

/** The keep folder that a path is in, or is itself. */
function keptIn(office: OfficeConfig, full: string, isFile: boolean): string | undefined {
  const parts = relative(office, full).split("/");
  return (isFile ? parts.slice(0, -1) : parts).map((p) => keepName(office, p)).find(Boolean);
}

/** A keep folder somewhere inside this one. */
function keptWithin(office: OfficeConfig, dir: string): string | undefined {
  if (!office.keepFolders?.length) return undefined;
  const open = [dir];
  while (open.length) {
    const current = open.pop()!;
    try {
      for (const e of readdirSync(current, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const name = keepName(office, e.name);
        if (name) return name;
        open.push(path.join(current, e.name));
      }
    } catch {
      // Not readable: nothing to find there.
    }
  }
  return undefined;
}

/** Nothing in a keep folder is deleted, changed or taken away, by whichever way it is asked. */
function mustNotBeKept(office: OfficeConfig, full: string, isFile: boolean): void {
  const kept = keptIn(office, full, isFile);
  if (kept) throw new MoveError(`${kept} klasöründekilere dokunulmaz; gerekirse kendiniz silin`);
  const inner = isFile ? undefined : keptWithin(office, full);
  if (inner) throw new MoveError(`içinde ${inner} klasörü var, ona dokunulmaz`);
}

/** The list shown to the user, with the full new path of each item; nothing is touched yet. */
export function planMoves(office: OfficeConfig, moves: MovePair[]): { planned: MovePair[]; refused: string[] } {
  const planned: MovePair[] = [];
  const refused: string[] = [];
  for (const move of moves) {
    try {
      const { source, target } = resolve(office, move);
      const pair: MovePair = { from: relative(office, source), to: relative(office, target) };
      const isFile = statSync(source).isFile();
      const kept = keptIn(office, source, isFile);
      if (kept) {
        if (keptIn(office, target, true)) throw new MoveError(`${kept} klasöründekilerin yeri ve adı değişmez`);
        pair.copy = true;
      } else mustNotBeKept(office, source, isFile);
      if (planned.some((p) => fold(p.to) === fold(pair.to) || (p.from === pair.from && !pair.copy))) throw new MoveError("listede iki kez var");
      planned.push(pair);
    } catch (error) {
      refused.push(`${move.from}: ${reason(error)}`);
    }
  }
  return { planned, refused };
}

/** Copies one approved item and leaves the original alone. A copy that fails half way is taken away again. */
export async function copyOne(office: OfficeConfig, move: MovePair): Promise<void> {
  const { source, target, missing } = resolve(office, move);
  if (relative(office, target) !== move.to) throw new MoveError("orada aynı adda bir klasör var");
  if (existsSync(target)) throw new MoveError("orada aynı adda bir dosya var");
  try {
    for (const dir of missing) mkdirSync(dir);
    await cp(source, target, { recursive: true, force: false, errorOnExist: true, preserveTimestamps: true });
  } catch (error) {
    await rm(target, { recursive: true, force: true }).catch(() => {}); // Did not exist before: only our half copy.
    throw new MoveError(reason(error));
  }
}

/** The copy the app made, for undoing it; never something in a keep folder. */
export function copiedItem(office: OfficeConfig, raw: string): string {
  const { full, isFile } = findAnywhere(office, raw);
  mustNotBeKept(office, full, isFile);
  return full;
}

/** Does one approved move. Throws MoveError, and then nothing has moved. "undo" may take back what was just put into a keep folder. */
export function moveOne(office: OfficeConfig, move: MovePair, undo = false): void {
  const { source, target, missing } = resolve(office, move);
  if (!undo) mustNotBeKept(office, source, statSync(source).isFile());
  // Approved for exactly this path; if something appeared there meanwhile, do not improvise.
  if (relative(office, target) !== move.to) throw new MoveError("orada aynı adda bir klasör var");
  try {
    for (const dir of missing) mkdirSync(dir);
    renameSync(source, target);
  } catch (error) {
    throw new MoveError(reason(error));
  }
}

const ONLY_AREAS = "ofis klasöründe silme ve içerik değiştirme yok; yalnızca yeri değişebilir";

/** Every file under a folder, up to a limit, so the user sees how much goes with it. */
function countFiles(dir: string, limit = 5000): number {
  let count = 0;
  const open = [dir];
  while (open.length && count < limit) {
    try {
      for (const e of readdirSync(open.pop()!, { withFileTypes: true })) {
        if (e.isDirectory()) open.push(path.join(e.parentPath, e.name));
        else count++;
      }
    } catch {
      // Not readable: not counted.
    }
  }
  return count;
}

/** The delete list shown to the user; nothing is touched yet. */
export function planDeletes(office: OfficeConfig, paths: string[]): { planned: { from: string; note: string }[]; refused: string[] } {
  const planned: { from: string; note: string }[] = [];
  const refused: string[] = [];
  for (const raw of paths) {
    try {
      const { full, isFile, inOffice } = findAnywhere(office, raw);
      mustNotBeKept(office, full, isFile);
      if (inOffice) throw new MoveError(ONLY_AREAS);
      const from = relative(office, full);
      if (planned.some((p) => p.from === from || from.startsWith(`${p.from}/`))) throw new MoveError("listede iki kez var");
      planned.push({ from, note: isFile ? sizeText(statSync(full).size) : `klasör, içinde ${countFiles(full)} dosya` });
    } catch (error) {
      refused.push(`${raw}: ${reason(error)}`);
    }
  }
  return { planned, refused };
}

/** The real path of an approved delete, checked again against the disk. */
export function deletable(office: OfficeConfig, raw: string): string {
  const { full, isFile, inOffice } = findAnywhere(office, raw);
  mustNotBeKept(office, full, isFile);
  if (inOffice) throw new MoveError(ONLY_AREAS);
  return full;
}

/** Where something from the Recycle Bin goes back to: a free name in a folder that still exists. */
export function restorePlace(office: OfficeConfig, raw: string): string {
  const { root, parts, inOffice } = locate(office, raw);
  if (inOffice) throw new MoveError(ONLY_AREAS);
  const parent = walk(root, parts.slice(0, -1));
  if (parent.isFile) throw new MoveError("bulunamadı");
  if (find(parent.full, parts[parts.length - 1])) throw new MoveError("orada aynı adda bir dosya var");
  return path.join(parent.full, parts[parts.length - 1]);
}

function textFile(office: OfficeConfig, raw: string): { full: string; text: string } {
  const { full, isFile, inOffice } = findAnywhere(office, raw);
  mustNotBeKept(office, full, isFile);
  if (inOffice) throw new MoveError(ONLY_AREAS);
  if (!isFile || !office.outputExtensions.includes(path.extname(full).slice(1).toLowerCase())) throw new MoveError("yalnızca metin dosyalarının içi değiştirilebilir");
  if (statSync(full).size > office.inlineTextMaxChars * 4) throw new MoveError("dosya çok büyük");
  const text = readUtf8(full);
  if (text === null || text.length > office.inlineTextMaxChars) throw new MoveError("bu metin dosyası uygulamada değiştirilemiyor");
  return { full, text };
}

/** The new texts shown to the user beside the present ones. Line ends and BOM stay as they are in the file. */
export function planChanges(office: OfficeConfig, changes: TextChange[]): { planned: { from: string; before: string; after: string }[]; refused: string[] } {
  const planned: { from: string; before: string; after: string }[] = [];
  const refused: string[] = [];
  for (const change of changes) {
    try {
      const { full, text: before } = textFile(office, change.path);
      const from = relative(office, full);
      let after = change.content.replace(/\r\n/g, "\n");
      if (/\n$/.test(before) && !after.endsWith("\n")) after += "\n";
      if (before.includes("\r\n")) after = after.replaceAll("\n", "\r\n");
      if (before.startsWith("\ufeff") && !after.startsWith("\ufeff")) after = `\ufeff${after}`;
      if (after === before) throw new MoveError("değişen bir şey yok");
      if (planned.some((p) => p.from === from)) throw new MoveError("listede iki kez var");
      planned.push({ from, before, after });
    } catch (error) {
      refused.push(`${change.path}: ${reason(error)}`);
    }
  }
  return { planned, refused };
}

/** Writes an approved text; only if the file still says what it said when the list was shown. */
export function writeChange(office: OfficeConfig, raw: string, expected: string, text: string): void {
  const { full, text: now } = textFile(office, raw);
  if (now !== expected) throw new MoveError("dosya bu arada değişmiş, dokunulmadı");
  writeFileSync(full, text, "utf8");
}

export function reason(error: unknown): string {
  if (error instanceof MoveError) return error.message;
  const code = (error as NodeJS.ErrnoException).code ?? "";
  if (code === "EXDEV") return "farklı diskler arasında taşınamıyor";
  return ["EPERM", "EBUSY", "EACCES"].includes(code) ? "başka bir programda açık olabilir, kapatıp tekrar deneyin" : "yapılamadı";
}
