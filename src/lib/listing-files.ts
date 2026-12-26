import { constants, copyFileSync, lstatSync, mkdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { isMedia, isVideo } from "./media";
import { badNamePart, customerDir, foldersIn, plain, type OfficeConfig } from "./office";
import type { Attachment } from "./uploads";

// Copies files dropped into a chat into the listing's own folder. The dropped file and everything
// already in the folder stay as they are: a taken name gets " (2)".

const KINDS = {
  video: { match: /VIDEO/, folder: "VİDEOLAR" },
  photo: { match: /FOTO|RESIM|GORSEL/, folder: "FOTOĞRAFLAR" },
  document: { match: /EVRAK|BELGE/, folder: "EVRAKLAR" },
};

export interface CopiedFile {
  name: string;
  path: string;
  kind: keyof typeof KINDS;
}

export function copyIntoListing(office: OfficeConfig, listing: string, files: Attachment[]): { copied: CopiedFile[]; skipped: string[] } {
  const base = customerDir(office, listing);
  if (!base || lstatSync(base).isSymbolicLink()) throw new Error("listing folder not found");
  const root = realpathSync(office.root);
  const copied: CopiedFile[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    if (badNamePart(file.name)) {
      skipped.push(file.name);
      continue;
    }
    const kind = isVideo(file.name) ? "video" : isMedia(file.name) || /\.(gif|heic)$/i.test(file.name) ? "photo" : "document";
    const inside = path.relative(office.root, base).split(path.sep);
    const known = foldersIn(office, inside).names.find((n) => KINDS[kind].match.test(plain(n)));
    const dir = path.join(base, known ?? KINDS[kind].folder);
    mkdirSync(dir, { recursive: true });
    // A link in the listing could lead out of the office.
    if (!realpathSync(dir).startsWith(root + path.sep)) throw new Error("target folder is outside the office");
    const { name, ext } = path.parse(file.name);
    for (let n = 1; ; n++) {
      const target = path.join(dir, n === 1 ? file.name : `${name} (${n})${ext}`);
      try {
        copyFileSync(file.path, target, constants.COPYFILE_EXCL);
        copied.push({ name: path.basename(target), path: target, kind });
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST" || n >= 1000) throw error;
        if (statSync(target).isFile() && statSync(target).size === file.size) {
          skipped.push(file.name); // the same file is already there
          break;
        }
      }
    }
  }
  return { copied, skipped };
}
