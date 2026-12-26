import { createReadStream, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { listPictures, type OfficeConfig } from "./office";

// Videos of the office for the share screen: the list to pick from, and the bytes for the player.

const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
};
const MAX_VIDEOS = 500;
const typeOf = (name: string) => TYPES[path.extname(name).toLowerCase()];
export const isMedia = (name: string) => typeOf(name) !== undefined;
export const isVideo = (name: string) => typeOf(name)?.startsWith("video/") === true;

export interface OfficeVideo {
  /** From the office folder, with "/". */
  path: string;
  bytes: number;
}

export function listVideos(office: OfficeConfig): OfficeVideo[] {
  const found: OfficeVideo[] = [];
  const walk = (dir: string) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.name.startsWith(".") || found.length >= MAX_VIDEOS) continue;
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && isVideo(entry.name)) {
        try {
          found.push({ path: path.relative(office.root, full).replaceAll("\\", "/"), bytes: statSync(full).size });
        } catch {
          // Gone while listing.
        }
      }
    }
  };
  walk(office.root);
  return found.sort((a, b) => a.path.localeCompare(b.path, "tr", { numeric: true }));
}

/** The pictures in one listing's folder, newest first: a listing card just made comes on top. */
export function listListingPictures(office: OfficeConfig, dir: string): OfficeVideo[] {
  return listPictures(dir, "").filter((p) => isMedia(p.path))
    .map((p) => ({ full: p.path, stat: statSync(p.path) }))
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs).slice(0, MAX_VIDEOS)
    .map(({ full, stat }) => ({ path: path.relative(office.root, full).replaceAll("\\", "/"), bytes: stat.size }));
}

/** The file, or the part of it a video player asks for with a Range header. */
export function mediaResponse(file: string, range: string | null): Response {
  const size = statSync(file).size;
  const headers: Record<string, string> = {
    "content-type": typeOf(file) ?? "application/octet-stream",
    "accept-ranges": "bytes", "cache-control": "no-store", "x-content-type-options": "nosniff",
    "cross-origin-resource-policy": "same-origin",
  };
  const body = (start: number, end: number) => Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
  const match = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) {
    return new Response(size ? body(0, size - 1) : null, { headers: { ...headers, "content-length": String(size) } });
  }
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  return new Response(body(start, end), {
    status: 206, headers: { ...headers, "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${size}` },
  });
}
