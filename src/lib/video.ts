import { spawn, type ChildProcess } from "node:child_process";
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, closeSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { area, money, type ListingDetails } from "./listing-details";
import { isMedia, isVideo } from "./media";
import { findEntry } from "./moves";
import { foldersIn, plain, type OfficeConfig } from "./office";
import { projectRoot } from "./paths";

// Videos from the user's own photos and clips (PROMPT.md part 6). An AI or the screen only names a
// template and its settings; the ffmpeg command is built here. Every scene is rendered to a file of
// its own, then joined and lettered. Sources are only read; the result is a new file.

export interface VideoConfig {
  fps: number;
  maxScenes: number;
  musicDir: string;
  formats: Record<string, { label: string; width: number; height: number; safeTop: number; safeBottom: number }>;
  templates: Record<string, { label: string; sceneSeconds: number; zoom: number }>;
}

export const loadVideoConfig = (): VideoConfig => JSON.parse(readFileSync(path.join(projectRoot, "config", "video.json"), "utf8"));

/** An error whose text the user sees. */
export class VideoError extends Error {}

export interface Scene {
  file: string;
  /** Where the scene starts in a clip, in seconds; photos ignore it. */
  start: number;
}

export interface VideoSpec {
  template: string;
  format: string;
  title: string;
  scenes: Scene[];
  music: string | null;
}

const BLOCK = /^[ \t]*```[ \t]*video[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gim;

/** A video an AI asked for: {"sablon","bicimler","baslik","sahneler":[{"dosya","saniye"}]}. Checked later by readSpec. */
export function parseVideoBlock(text: string): { request: Record<string, unknown> | null; invalid: boolean; rest: string } {
  let request: Record<string, unknown> | null = null;
  let invalid = false;
  const rest = text.replace(BLOCK, (_, body: string) => {
    try {
      const raw = JSON.parse(body) as Record<string, unknown>;
      const scenes = Array.isArray(raw.sahneler) ? raw.sahneler : [];
      request ??= {
        template: raw.sablon, formats: raw.bicimler, title: raw.baslik,
        scenes: scenes.map((s) => (typeof s === "string" ? { file: s } : { file: s?.dosya, start: s?.saniye ?? 0 })),
      };
    } catch {
      invalid = true;
    }
    return "";
  });
  return { request, invalid, rest: rest.replace(/\n{3,}/g, "\n\n").trim() };
}

/** Checks every setting against config and the disk. Nothing from outside reaches ffmpeg unchecked. */
export function readSpec(raw: unknown, office: OfficeConfig, config: VideoConfig): VideoSpec {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const template = String(input.template ?? "");
  const format = String(input.format ?? "");
  if (!Object.hasOwn(config.templates, template)) throw new VideoError("Bu video şablonu yok.");
  if (!Object.hasOwn(config.formats, format)) throw new VideoError("Bu video biçimi yok.");
  const list = Array.isArray(input.scenes) ? input.scenes : [];
  if (list.length === 0) throw new VideoError("Video için en az bir fotoğraf ya da video seçin.");
  if (list.length > config.maxScenes) throw new VideoError(`En çok ${config.maxScenes} sahne seçilebilir.`);
  const scenes = list.map((item) => {
    const { file, start = 0 } = (item && typeof item === "object" ? item : {}) as { file?: unknown; start?: unknown };
    if (typeof start !== "number" || !Number.isFinite(start) || start < 0 || start > 6 * 3600) throw new VideoError("Sahne zamanı geçersiz.");
    let full: string;
    try {
      full = findEntry(office, String(file ?? "")).full;
    } catch {
      throw new VideoError(`Dosya bulunamadı: ${String(file ?? "")}`);
    }
    if (!isMedia(full)) throw new VideoError(`${path.basename(full)} fotoğraf ya da video değil.`);
    return { file: full, start };
  });
  const music = input.music ? musicFiles(office, config).find((m) => m.name === input.music)?.path : null;
  if (music === undefined) throw new VideoError("Bu müzik bulunamadı.");
  return { template, format, scenes, music, title: String(input.title ?? "").replace(/\s+/g, " ").trim().slice(0, 80) };
}

export function musicFiles(office: OfficeConfig, config: VideoConfig): { name: string; path: string }[] {
  const folder = foldersIn(office, []).names.find((n) => plain(n) === plain(config.musicDir));
  if (!folder) return [];
  const dir = path.join(office.root, folder);
  return readdirSync(dir).filter((n) => /\.(mp3|m4a|wav|ogg)$/i.test(n)).sort().map((name) => ({ name, path: path.join(dir, name) }));
}

/** The EXIF orientation of a JPEG (1-8). Phones store portrait photos lying down; ffmpeg ignores the tag. */
export function jpegOrientation(file: string): number {
  if (!/\.jpe?g$/i.test(file)) return 1;
  const b = Buffer.alloc(128 * 1024);
  const fd = openSync(file, "r");
  const size = readSync(fd, b, 0, b.length, 0);
  closeSync(fd);
  for (let at = 2; at + 4 < size && b[at] === 0xff;) {
    const length = b.readUInt16BE(at + 2);
    if (b[at + 1] === 0xe1 && b.toString("latin1", at + 4, at + 8) === "Exif") {
      const tiff = at + 10;
      const little = b.toString("latin1", tiff, tiff + 2) === "II";
      const u16 = (o: number) => (o + 2 > size ? 0 : little ? b.readUInt16LE(o) : b.readUInt16BE(o));
      const u32 = (o: number) => (o + 4 > size ? 0 : little ? b.readUInt32LE(o) : b.readUInt32BE(o));
      const ifd = tiff + u32(tiff + 4);
      for (let i = 0; i < u16(ifd); i++) {
        if (u16(ifd + 2 + i * 12) === 0x0112) return u16(ifd + 2 + i * 12 + 8) || 1;
      }
    }
    if (b[at + 1] === 0xda) break;
    at += 2 + length;
  }
  return 1;
}

const TURN: Record<number, string> = {
  2: "hflip,", 3: "hflip,vflip,", 4: "vflip,", 5: "transpose=0,", 6: "transpose=1,", 7: "transpose=3,", 8: "transpose=2,",
};

/** Fills the frame: the picture in the middle, a blurred copy of it behind. */
function fit(turn: string, w: number, h: number): string {
  const height = `max(ih*min(${w}/iw\\,${h}/ih)\\,min(0.42*${h}\\,ih*max(${w}/iw\\,${h}/ih)))`;
  return `[0:v]${turn}split[a][b];[a]scale=${w / 4}:${h / 4}:force_original_aspect_ratio=increase,crop=${w / 4}:${h / 4},boxblur=12:2,eq=brightness=-0.12,scale=${w}:${h}[bg];` +
    `[b]scale=-2:'${height}',crop='min(iw\\,${w})':'min(ih\\,${h})'[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`;
}

export function sceneArgs(scene: Scene, seconds: number, spec: VideoSpec, config: VideoConfig, turn: string, out: string, first = false): string[] {
  const { width: w, height: h } = config.formats[spec.format];
  const { fps } = config;
  const frames = Math.round(seconds * fps);
  // The very first picture is often the cover, so it is never black.
  const fades = `${first ? "" : `fade=in:0:${Math.round(fps * 0.25)},`}fade=out:${frames - Math.round(fps * 0.25)}:${Math.round(fps * 0.25)}`;
  const encode = ["-frames:v", String(frames), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(fps), "-y", out];
  if (isVideo(scene.file)) {
    // A clip shorter than its scene holds its last picture.
    return ["-ss", String(scene.start), "-t", String(seconds), "-i", scene.file, "-filter_complex",
      `${fit("", w, h)},fps=${fps},setsar=1,format=yuv420p,${fades}[v]`, "-map", "[v]", ...encode];
  }
  const zoom = config.templates[spec.template].zoom;
  // Zooming a larger picture keeps the slow movement smooth.
  return ["-i", scene.file, "-filter_complex",
    `${fit(turn, w * 2, h * 2)},zoompan=z='1+${zoom}*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${w}x${h}:fps=${fps},setsar=1,format=yuv420p,${fades}[v]`,
    "-map", "[v]", ...encode];
}

export interface TextLine {
  text: string;
  size: number;
  y: number;
  /** Part of the video it is on screen, 0 to 1. */
  from: number;
  to: number;
}

/** Breaks a text into lines of at most max letters, at spaces. */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word.slice(0, max));
  }
  return lines;
}

/** What is written on the video. Price and size only ever come from the listing's own details. */
export function textLines(spec: VideoSpec, details: ListingDetails, config: VideoConfig): TextLine[] {
  const { width: w, height: h, safeBottom, safeTop } = config.formats[spec.format];
  const tall = h > w;
  const kind = details.deal_type && (details.deal_type === "sale" ? "SATILIK" : "KİRALIK");
  const price = [kind, details.price !== null && money(details.price)].filter(Boolean).join("  ·  ");
  const size = details.gross_m2 ?? details.net_m2;
  const facts = [details.rooms, size !== null && `${area(size)}${details.gross_m2 === null ? " net" : ""}`].filter(Boolean).join("  ·  ");
  const block = (texts: string[], px: number, from: number, to: number, bottom: number): TextLine[] => {
    const step = Math.round(px * 1.3);
    return texts.map((text, i) => ({ text, size: px, from, to, y: bottom - (texts.length - i) * step }));
  };
  const floor = h - safeBottom;
  if (spec.template === "tanitim") {
    // One message at a time, large.
    const parts = [wrap(spec.title, tall ? 20 : 34), [price], [facts, details.location ?? ""]].map((p) => p.filter(Boolean)).filter((p) => p.length);
    return parts.flatMap((p, i) => block(p, tall ? 78 : 72, i / parts.length, (i + 1) / parts.length, floor));
  }
  const small = block([price, facts, details.location ?? ""].filter(Boolean), tall ? 52 : 44, 0, 1, floor);
  const title = block(spec.title ? wrap(spec.title, tall ? 24 : 44) : [], tall ? 66 : 56, 0, 1, (small[0]?.y ?? floor) - 14);
  const all = [...title, ...small];
  if (all.some((l) => l.y < safeTop)) throw new VideoError("Başlık çok uzun. Biraz kısaltın.");
  return all;
}

/** Joins the scenes and writes the texts. Names are relative to the work folder, so nothing needs escaping. */
export function joinArgs(lines: TextLine[], total: number, spec: VideoSpec, config: VideoConfig): string[] {
  const { width: w } = config.formats[spec.format];
  const filters: string[] = [];
  for (const key of new Set(lines.map((l) => l.from))) {
    const group = lines.filter((l) => l.from === key);
    const top = group[0].y - 28;
    const bottom = Math.max(...group.map((l) => l.y + Math.round(l.size * 1.3))) + 10;
    const on = `enable='between(t,${(key * total).toFixed(2)},${(group[0].to * total).toFixed(2)})'`;
    filters.push(`drawbox=x=0:y=${top}:w=${w}:h=${bottom - top}:color=black@0.5:t=fill:${on}`);
    filters.push(`drawbox=x=0:y=${top}:w=14:h=${bottom - top}:color=0xE11B22:t=fill:${on}`);
    for (const l of group) {
      filters.push(`drawtext=fontfile=font.ttf:textfile=t${lines.indexOf(l)}.txt:expansion=none:fontsize=${l.size}:fontcolor=white:x=(w-text_w)/2:y=${l.y}:${on}`);
    }
  }
  const audio = spec.music ? ["-stream_loop", "-1", "-i", spec.music] : ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"];
  return ["-f", "concat", "-safe", "0", "-i", "list.txt", ...audio, "-t", total.toFixed(3),
    "-filter_complex", `[0:v]${filters.length ? filters.join(",") : "null"}[v];[1:a]afade=t=out:st=${Math.max(0, total - 1.5).toFixed(2)}:d=1.5[a]`,
    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-y", "out.mp4"];
}

export const ffmpegPath = () => path.join(projectRoot, "node_modules", "@ffmpeg-installer", "win32-x64", "ffmpeg.exe");
const FONT = path.join(process.env.WINDIR ?? "C:\\Windows", "Fonts", "segoeuib.ttf");

export interface VideoStatus {
  id: number;
  state: "running" | "done" | "failed" | "cancelled";
  percent: number;
  text: string;
}

export interface VideoJob {
  sessionId: number;
  spec: VideoSpec;
  details: ListingDetails;
  /** Where the finished video goes: a new folder made by the caller, and a free name in it. */
  target: () => { dir: string; name: string };
  onDone: (file: { name: string; path: string; bytes: number }) => void;
}

/** One video at a time, in the background. */
export function createVideoMaker(config = loadVideoConfig()) {
  let status: VideoStatus | null = null;
  let child: ChildProcess | null = null;
  let cancelled = false;
  let nextId = 1;

  const ffmpeg = (args: string[], cwd: string, onSeconds: (s: number) => void) =>
    new Promise<void>((resolve, reject) => {
      const ps = spawn(ffmpegPath(), ["-hide_banner", "-nostdin", "-loglevel", "error", "-progress", "pipe:1", ...args], { cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      child = ps;
      let err = "";
      ps.stdout.on("data", (d) => {
        const us = [...String(d).matchAll(/out_time_ms=(\d+)/g)].at(-1)?.[1];
        if (us) onSeconds(Number(us) / 1e6);
      });
      ps.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
      ps.on("error", reject);
      ps.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err || `ffmpeg ${code}`))));
    });

  async function render(job: VideoJob, current: VideoStatus): Promise<{ name: string; path: string; bytes: number }> {
    const { spec } = job;
    const seconds = config.templates[spec.template].sceneSeconds;
    const total = seconds * spec.scenes.length;
    const lines = textLines(spec, job.details, config);
    const work = mkdtempSync(path.join(tmpdir(), "emlak-video-"));
    // Scenes are about two thirds of the work, joining the rest.
    const progress = (done: number) => (current.percent = Math.min(99, Math.round(done * 100)));
    try {
      copyFileSync(FONT, path.join(work, "font.ttf"));
      lines.forEach((l, i) => writeFileSync(path.join(work, `t${i}.txt`), l.text, "utf8"));
      for (const [i, scene] of spec.scenes.entries()) {
        current.text = `Sahne ${i + 1} / ${spec.scenes.length} hazırlanıyor`;
        await ffmpeg(sceneArgs(scene, seconds, spec, config, TURN[jpegOrientation(scene.file)] ?? "", `s${i}.mp4`, i === 0), work,
          (s) => progress(((i + Math.min(1, s / seconds)) / spec.scenes.length) * 0.65));
        if (cancelled) throw new Error("cancelled");
      }
      writeFileSync(path.join(work, "list.txt"), spec.scenes.map((_, i) => `file 's${i}.mp4'`).join("\n"));
      current.text = "Yazılar ekleniyor";
      await ffmpeg(joinArgs(lines, total, spec, config), work, (s) => progress(0.65 + (s / total) * 0.35));
      if (cancelled) throw new Error("cancelled");
      const { dir, name } = job.target();
      mkdirSync(dir, { recursive: true });
      const { name: stem, ext } = path.parse(name);
      for (let n = 1; ; n++) {
        const file = path.join(dir, n === 1 ? name : `${stem} (${n})${ext}`);
        if (existsSync(file) && n < 1000) continue;
        copyFileSync(path.join(work, "out.mp4"), file, constants.COPYFILE_EXCL);
        return { name: path.basename(file), path: file, bytes: statSync(file).size };
      }
    } finally {
      rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); // this run's own temporary files
    }
  }

  return {
    status: () => status,
    /** Resolves when the video is finished, failed or was cancelled; status() tells which. */
    start(job: VideoJob, log: (error: string) => void = () => {}): Promise<void> {
      if (status?.state === "running") throw new VideoError("Başka bir video hazırlanıyor. Bitmesini bekleyin ya da durdurun.");
      textLines(job.spec, job.details, config); // a title that does not fit is said at once
      const current: VideoStatus = { id: nextId++, state: "running", percent: 0, text: "Başlıyor" };
      status = current;
      cancelled = false;
      return render(job, current).then((file) => {
        job.onDone(file);
        Object.assign(current, { state: "done", percent: 100, text: "Video hazır." });
      }).catch((error) => {
        if (cancelled) Object.assign(current, { state: "cancelled", text: "Video durduruldu." });
        else {
          log(String((error as Error).message ?? error));
          Object.assign(current, { state: "failed", text: "Video hazırlanamadı. Seçtiğiniz dosyalardan biri açılamıyor olabilir." });
        }
      }).finally(() => { child = null; });
    },
    cancel(): boolean {
      if (status?.state !== "running") return false;
      cancelled = true;
      child?.kill();
      return true;
    },
  };
}

export type VideoMaker = ReturnType<typeof createVideoMaker>;
