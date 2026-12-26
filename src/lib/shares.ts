import { execFile } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { findEntry, reason } from "./moves";
import type { OfficeConfig } from "./office";
import { projectRoot } from "./paths";
import type { Attachment } from "./uploads";

// Sharing (PROMPT.md part 7). The AI writes the text and names the files; the app opens the chat or
// page with them ready. The last "Gönder" or "Paylaş" is always the user's: nothing here sends.

interface PlatformPage {
  url: string;
  steps: string[];
}
export interface PlatformConfig extends PlatformPage {
  label: string;
  /** Kinds that start on another page, e.g. stories. */
  kinds?: Record<string, PlatformPage>;
}

export function loadPlatforms(): Record<string, PlatformConfig> {
  return JSON.parse(readFileSync(path.join(projectRoot, "config", "platforms.json"), "utf8"));
}

export function pageFor(platform: PlatformConfig, kind: string | null): PlatformPage {
  return (kind && platform.kinds?.[kind]) || platform;
}

export interface ShareFile {
  name: string;
  path: string;
  bytes: number;
}

export interface ShareDraft {
  platform: string;
  kind: string | null;
  person: string | null;
  phone: string | null;
  title: string;
  text: string;
  tags: string;
  /** Number of the frame suggested as cover, from the numbered frames sent with the request. */
  cover: number | null;
  files: string[];
}

const BLOCK = /^[ \t]*```[ \t]*payla[şs][ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gim;
const MAX_SHARES = 10;
const MAX_FILES = 20;
const lower = (s: string) => s.trim().toLocaleLowerCase("tr-TR");

/** Share requests in an answer: "anahtar: değer" lines, then "metin:" and everything after it. */
export function parseShareBlocks(text: string): { shares: ShareDraft[]; rest: string } {
  const shares: ShareDraft[] = [];
  const rest = text.replace(BLOCK, (_, body: string) => {
    const draft: ShareDraft = { platform: "", kind: null, person: null, phone: null, title: "", text: "", tags: "", cover: null, files: [] };
    const lines = body.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const match = /^\s*(platform|tür|tur|kişi|kisi|telefon|dosya|başlık|baslik|etiketler|kapak|metin)\s*:\s*(.*)$/i.exec(lines[i]);
      if (!match) continue;
      const value = match[2].trim();
      const key = lower(match[1]);
      if (key === "metin") {
        draft.text = [value, ...lines.slice(i + 1)].join("\n").trim();
        break;
      }
      if (!value) continue;
      if (key === "platform") draft.platform = value.toLowerCase();
      else if (key === "tür" || key === "tur") draft.kind = lower(value);
      else if (key === "telefon") draft.phone = value;
      else if (key === "dosya") draft.files.push(value);
      else if (key === "başlık" || key === "baslik") draft.title = value;
      else if (key === "etiketler") draft.tags = value;
      else if (key === "kapak") draft.cover = /^[1-8]$/.test(value) ? Number(value) : null;
      else draft.person = value;
    }
    if (shares.length < MAX_SHARES) shares.push(draft);
    return "";
  });
  return { shares, rest: rest.replace(/\n{3,}/g, "\n\n").trim() };
}

/** Title, text and tags as one text, the way they are pasted or filled in. */
export const fullText = (s: { title: string; text: string; tags: string }) =>
  [s.title, s.text, s.tags].map((p) => p.trim()).filter(Boolean).join("\n\n");

/** "0532 111 22 33" as WhatsApp wants it: 905321112233. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, "").replace(/^00/, "");
  if (/^0?5\d{9}$/.test(digits)) digits = `90${digits.slice(-10)}`;
  return /^\d{10,15}$/.test(digits) ? digits : null;
}

/** Only a number the user typed is used, so text inside a document can never pick the recipient. */
export function phoneFromUser(raw: string | null, userText: string): string | null {
  const phone = raw && normalizePhone(raw);
  return phone && userText.replace(/\D/g, "").includes(phone.slice(-10)) ? phone : null;
}

/** Files by office path, or by the name of something uploaded in this chat. */
export function resolveShareFiles(
  office: OfficeConfig | undefined, uploads: Attachment[], names: string[],
): { files: ShareFile[]; missing: string[] } {
  const files: ShareFile[] = [];
  const missing: string[] = names.slice(MAX_FILES);
  for (const raw of names.slice(0, MAX_FILES)) {
    const upload = uploads.findLast((u) => lower(u.name) === lower(raw));
    if (upload) {
      files.push({ name: upload.name, path: upload.path, bytes: upload.size });
      continue;
    }
    try {
      if (!office) throw new Error("no office");
      const { full, isFile } = findEntry(office, raw);
      if (!isFile) throw new Error("folder");
      files.push({ name: path.basename(full), path: full, bytes: statSync(full).size });
    } catch (error) {
      missing.push(`${raw} (${reason(error)})`);
    }
  }
  return { files, missing };
}

// Windows refuses longer links; the text is then pasted by hand.
const MAX_LINK = 2000;

export function whatsappLink(base: string, text: string, phone: string | null): { url: string; hasText: boolean } {
  const to = phone ? `phone=${phone}&` : "";
  const full = `${base}?${to}text=${encodeURIComponent(text)}`;
  if (full.length <= MAX_LINK) return { url: full, hasText: true };
  return { url: phone ? `${base}?phone=${phone}` : `${base}?text=`, hasText: false };
}

export type Opener = (target: { url?: string; files?: string[] }) => Promise<void>;

// Values travel in environment variables, never inside the script, so no text is run as a command.
const SCRIPT = `$ErrorActionPreference='Stop'
if ($env:EMLAK_FILES) { $f = ConvertFrom-Json $env:EMLAK_FILES; Set-Clipboard -LiteralPath ([string[]]@($f)) }
if ($env:EMLAK_URL) { Start-Process $env:EMLAK_URL }`;

/** Puts files on the clipboard as Explorer's Ctrl+C does, then opens the link in its own program. */
export const openInWindows: Opener = async ({ url, files }) => {
  await promisify(execFile)(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")],
    {
      windowsHide: true, timeout: 20_000,
      env: { ...process.env, EMLAK_URL: url ?? "", EMLAK_FILES: files?.length ? JSON.stringify(files) : "" },
    },
  );
};
