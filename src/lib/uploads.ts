import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./paths";

// Files added with the + button or by dragging. They stay in the app's own folder, never in
// emlak-ofisim, one folder per chat. The AIs read them from here.

export interface Attachment {
  id: string;
  name: string;
  size: number;
  path: string;
}

const ID = /^\d{13}-[^\\/:*?"<>|]{1,120}$/;

export function uploadsDir(sessionId: number): string {
  const dir = path.join(dataDir("uploads"), String(sessionId));
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function cleanUploadName(raw: string): string {
  const name = path.basename(raw.replaceAll("\\", "/"))
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[ .]+|[ .]+$/g, "")
    .slice(-100);
  return name || "dosya";
}

export function saveUpload(sessionId: number, rawName: string, bytes: Uint8Array): Attachment {
  const name = cleanUploadName(rawName);
  const dir = uploadsDir(sessionId);
  for (let tries = 0; tries < 5; tries++) {
    const id = `${Date.now() + tries}-${name}`;
    const target = path.join(dir, id);
    try {
      writeFileSync(target, bytes, { flag: "wx" });
      return { id, name, size: bytes.byteLength, path: target };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error("could not store upload");
}

/** An upload of this chat, by the id the browser got back; anything else is refused. */
export function findUpload(sessionId: number, id: string): Attachment | null {
  if (!ID.test(id)) return null;
  const target = path.join(uploadsDir(sessionId), id);
  if (!existsSync(target)) return null;
  return { id, name: id.slice(14), size: statSync(target).size, path: target };
}
