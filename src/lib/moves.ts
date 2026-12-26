import { mkdirSync, readdirSync, realpathSync, renameSync, type Dirent } from "node:fs";
import path from "node:path";
import { badNamePart, fold, type OfficeConfig } from "./office";

// Moving files and folders inside the office (PROMPT.md part 8, rules 6 and 7). The AI only writes
// a list; the user sees it and presses "Taşı"; "Geri al" puts everything back. Nothing is ever
// overwritten or deleted: a taken name stops that move.

export interface MovePair {
  from: string;
  to: string;
}

/** An error whose text is shown next to the item. */
export class MoveError extends Error {}

const MAX_MOVES = 200;
const MAX_DEPTH = 12;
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

interface Resolved {
  source: string;
  target: string;
  /** Parent folders of the target that do not exist yet, outermost first. */
  missing: string[];
}

/** An existing file or folder inside the office. Paths cannot leave it: no "..", no links. */
export function findEntry(office: OfficeConfig, raw: string): { full: string; isFile: boolean } {
  let full = realpathSync(office.root);
  let isFile = false;
  for (const part of split(raw)) {
    const entry: Dirent | undefined = isFile ? undefined : find(full, part);
    if (!entry) throw new MoveError("bulunamadı");
    full = path.join(full, entry.name);
    isFile = entry.isFile();
  }
  return { full, isFile };
}

/** Checks one move against the disk as it is now. */
function resolve(office: OfficeConfig, move: MovePair): Resolved {
  const root = realpathSync(office.root);
  const { full: source, isFile: sourceIsFile } = findEntry(office, move.from);

  const wanted = split(move.to);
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

const relative = (office: OfficeConfig, full: string) => path.relative(realpathSync(office.root), full).replaceAll("\\", "/");

/** The list shown to the user, with the full new path of each item; nothing is touched yet. */
export function planMoves(office: OfficeConfig, moves: MovePair[]): { planned: MovePair[]; refused: string[] } {
  const planned: MovePair[] = [];
  const refused: string[] = [];
  for (const move of moves) {
    try {
      const { source, target } = resolve(office, move);
      const pair = { from: relative(office, source), to: relative(office, target) };
      if (planned.some((p) => fold(p.to) === fold(pair.to) || p.from === pair.from)) throw new MoveError("listede iki kez var");
      planned.push(pair);
    } catch (error) {
      refused.push(`${move.from}: ${reason(error)}`);
    }
  }
  return { planned, refused };
}

/** Does one approved move. Throws MoveError, and then nothing has moved. */
export function moveOne(office: OfficeConfig, move: MovePair): void {
  const { source, target, missing } = resolve(office, move);
  // Approved for exactly this path; if something appeared there meanwhile, do not improvise.
  if (relative(office, target) !== move.to) throw new MoveError("orada aynı adda bir klasör var");
  try {
    for (const dir of missing) mkdirSync(dir);
    renameSync(source, target);
  } catch (error) {
    throw new MoveError(reason(error));
  }
}

export function reason(error: unknown): string {
  if (error instanceof MoveError) return error.message;
  const code = (error as NodeJS.ErrnoException).code ?? "";
  return ["EPERM", "EBUSY", "EACCES"].includes(code) ? "başka bir programda açık olabilir, kapatıp tekrar deneyin" : "taşınamadı";
}
