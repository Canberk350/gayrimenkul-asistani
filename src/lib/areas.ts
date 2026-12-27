import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fold, isPicture, plain, type OfficeConfig } from "./office";
import { projectRoot } from "./paths";

// Desktop and Downloads: outside the office, but the AIs may see them, and may propose moving, changing
// and deleting there. In paths they are the first part: "Masaüstü/fatura.pdf".

export type AreaId = "desktop" | "downloads";
export interface Area {
  id: AreaId;
  name: string;
  /** What else an AI may call it. */
  aliases: string[];
  root: string;
}

/** The office folder is on the desktop the user sees (OneDrive may have moved that one). */
export function findAreas(officeRoot: string): Area[] {
  const home = homedir();
  const parent = path.dirname(officeRoot);
  const desktops = [
    ...(/^(DESKTOP|MASAUSTU)$/.test(plain(path.basename(parent))) ? [parent] : []),
    path.join(home, "Desktop"), path.join(home, "OneDrive", "Desktop"), path.join(home, "OneDrive", "Masaüstü"),
  ];
  const first = (dirs: string[]) => dirs.find((d) => existsSync(/*turbopackIgnore: true*/ d));
  const desktop = first(desktops);
  const downloads = first([path.join(home, "Downloads")]);
  return [
    ...(desktop ? [{ id: "desktop" as const, name: "Masaüstü", aliases: ["Desktop"], root: desktop }] : []),
    ...(downloads ? [{ id: "downloads" as const, name: "İndirilenler", aliases: ["Downloads", "İndirmeler"], root: downloads }] : []),
  ];
}

const HIDDEN = /^(\.|~\$|desktop\.ini$|thumbs\.db$)/i;
const MAX_ENTRIES = 150;
const MAX_INSIDE = 15;

interface Entry { name: string; full: string; folder: boolean; size: number; time: number }

function entries(dir: string): Entry[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => !HIDDEN.test(e.name) && (e.isFile() || e.isDirectory()))
      .flatMap((e) => {
        const full = path.join(dir, e.name);
        try {
          const s = statSync(full);
          return [{ name: e.name, full, folder: e.isDirectory(), size: s.size, time: s.mtimeMs }];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.time - a.time);
  } catch {
    return [];
  }
}

const day = (ms: number) => new Date(ms).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" });
export const sizeText = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** The app and the office have their own rules and are left out of the lists. */
const ownFolder = (office: OfficeConfig, full: string) => [office.root, projectRoot].some((p) => path.relative(p, full) === "");

/** What lies in an area, newest first, and a little of what is in its folders. */
export function areaListing(office: OfficeConfig, area: Area): string {
  const all = entries(area.root).filter((e) => !ownFolder(office, e.full));
  const lines: string[] = [];
  for (const e of all) {
    if (lines.length >= MAX_ENTRIES) break;
    if (!e.folder) {
      lines.push(`${e.name} (${day(e.time)}, ${sizeText(e.size)})`);
      continue;
    }
    const inside = entries(e.full);
    lines.push(`${e.name}/ (${day(e.time)}, ${inside.length} öğe)`, ...inside.slice(0, MAX_INSIDE).map((i) => `  ${i.name}${i.folder ? "/" : ""}`));
    if (inside.length > MAX_INSIDE) lines.push(`  … ve ${inside.length - MAX_INSIDE} öğe daha`);
  }
  if (lines.length > MAX_ENTRIES) lines.splice(MAX_ENTRIES);
  const cut = all.length > 0 && lines.length >= MAX_ENTRIES ? "\n… (liste kesildi, en yeniler yukarıda)" : "";
  return `${area.name} (${area.root}):\n${lines.join("\n") || "(boş)"}${cut}`;
}

const ABOUT = /MASA ?USTU|DESKTOP|INDIR(?!IM)|DOWNLOAD|\bSIL(?!IVRI)|TEMIZLE|GERI DONUSUM|COP KUTUSU|BILGISAYARIM/;
/** Whether the lists are worth sending: they are long, and mostly not about the question. */
export const aboutAreas = (...texts: string[]) => texts.some((t) => ABOUT.test(fold(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "")));

/** Files of the areas that the message names, for an AI that cannot open files itself. */
export function namedFiles(areas: Area[], text: string, maxChars: number): { texts: { path: string; text: string }[]; pictures: string[] } {
  const wanted = fold(text);
  const texts: { path: string; text: string }[] = [];
  const pictures: string[] = [];
  let left = maxChars;
  for (const area of areas) {
    const top = entries(area.root);
    for (const e of [...top, ...top.filter((t) => t.folder).flatMap((t) => entries(t.full))]) {
      const stem = fold(path.parse(e.name).name);
      if (e.folder || stem.length < 3 || !(wanted.includes(fold(e.name)) || wanted.includes(stem))) continue;
      if (isPicture(e.name, e.size)) pictures.push(e.full);
      else if (/\.(md|txt|csv|json|html)$/i.test(e.name) && e.size <= left) {
        const content = readUtf8(e.full);
        if (content === null) continue;
        left -= content.length;
        texts.push({ path: `${area.name}/${path.relative(area.root, e.full).replaceAll("\\", "/")}`, text: content });
      }
    }
  }
  return { texts, pictures };
}

/** The text of a file, with its BOM if it has one; null if it is not UTF-8. */
export function readUtf8(file: string): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
  } catch {
    return null;
  }
}
