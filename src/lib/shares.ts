import { detailLines, type ListingDetails } from "./listing-details";
import { FORM_LABELS, formKey, withListing, type FormKey, type FormValues } from "./listing-form";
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
  /** WhatsApp Status: what the buttons on the way to the file window are called. */
  buttons?: { status: string[]; add: string[]; media: string[] };
}

/** What the user copies one by one into a page the app does not fill in. */
export function copyFields(share: { title: string; text: string; tags: string }, form?: ListingDetails, values?: FormValues): [label: string, value: string][] {
  const words: [string, string][] = [["Başlık", share.title], [form || values ? "Açıklama" : "Metin", share.text], ["Etiketler", share.tags]];
  // Number boxes take digits only, and the listing's own page is not known to the form it is made in.
  const digits = ([label, value]: [string, string]): [string, string] => [label, /^[\d.,]+\s*(TL|m²|m2)$/i.test(value) ? value.replace(/\s*(TL|m²|m2)$/i, "") : value];
  const own = values && Object.keys(values).length ? withListing(values, form) : {};
  const said = (Object.keys(FORM_LABELS) as FormKey[]).flatMap((key): [string, string][] => (own[key] ? [[FORM_LABELS[key], own[key]]] : []));
  const details = form ? detailLines({ ...form, url: null, ...(own.fiyat && { price: null }), ...(own.metrekare && { gross_m2: null }) }) : [];
  return [...words, ...[...said, ...details].map(digits)].filter(([, value]) => value);
}

/** How many shares a day a platform gets unless its config says otherwise (PROMPT.md part 8, rule 4). */
export const DAILY_LIMIT = 3;
export interface PlatformConfig extends PlatformPage {
  label: string;
  dailyLimit?: number;
  /** A listing site: values are copied one by one into its own form, by hand. */
  form?: boolean;
  /** Most hashtags the site takes in one post. */
  tagLimit?: number;
  /** Longest title and text the site takes. With a title of its own, the text is counted without it. */
  limits?: { title?: number; text: number };
  /** A link that opens the site's own post box with the text in it. */
  textUrl?: string;
  /** Kinds that start on another page, e.g. stories. */
  kinds?: Record<string, PlatformPage>;
}

export function loadPlatforms(): Record<string, PlatformConfig> {
  return JSON.parse(readFileSync(path.join(projectRoot, "config", "platforms.json"), "utf8"));
}

/** A photo or video in the user's WhatsApp Status, seen by their contacts; not a message to a person. */
export const isStatus = (share: { platform: string; kind: string | null }) => share.platform === "whatsapp" && share.kind === "durum";

/**
 * "WhatsApp'ta paylaş" means the Status, "Ayşe'ye gönder" a message. The AI says which; when it
 * did not and named nobody, the user's own word decides.
 */
export function whatsappKind(draft: ShareDraft, lastUserText: string): string | null {
  if (draft.platform !== "whatsapp") return draft.kind;
  // An AI may call the Status a story, as on Instagram.
  if (draft.kind === "durum" || (/^(hikaye|hikâye|story|status)$/.test(draft.kind ?? "") && !draft.person && !draft.phone)) return "durum";
  if (draft.kind || draft.person || draft.phone || draft.files.length === 0) return null;
  return /payla[şs]|\bdurum/i.test(lastUserText) ? "durum" : null;
}

/** What the file window's name box takes: one path, or several in quotes. */
export const pathsForDialog = (files: string[]) => (files.length === 1 ? files[0] : files.map((f) => `"${f}"`).join(" "));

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
  files: string[];
  /** For listing sites only. */
  form: FormValues;
}

const BLOCK = /^[ \t]*```[ \t]*payla[şs][ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gim;
const MAX_SHARES = 10;
const MAX_FILES = 20;
const lower = (s: string) => s.trim().toLocaleLowerCase("tr-TR");

/** Share requests in an answer: "anahtar: değer" lines, then "metin:" and everything after it. */
export function parseShareBlocks(text: string): { shares: ShareDraft[]; rest: string } {
  const shares: ShareDraft[] = [];
  const rest = text.replace(BLOCK, (_, body: string) => {
    const draft: ShareDraft = { platform: "", kind: null, person: null, phone: null, title: "", text: "", tags: "", files: [], form: {} };
    const lines = body.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const match = /^\s*(platform|tür|tur|kişi|kisi|telefon|dosya|başlık|baslik|etiketler|metin)\s*:\s*(.*)$/i.exec(lines[i]);
      if (!match) {
        const [, word, said] = /^\s*([\p{L}\d²]+)\s*:\s*(.*)$/u.exec(lines[i]) ?? [];
        const field = word ? formKey(word) : null;
        if (field && said.trim()) draft.form[field] = [field === "özellik" ? draft.form[field] : "", said.trim().slice(0, 200)].filter(Boolean).join(", ");
        continue;
      }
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

const PHONE = /(?<![\d.,])(?:(?:\+|00)?90[\s-]?|0)?\(?5\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?![\d])|(?<![\d.,])(?:\+90[\s-]?|0)\(?[2-4]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?![\d])/g;

/**
 * Takes out phone numbers the user did not type. The papers of a listing hold the owner's number,
 * and an AI once put such a number into a public post.
 */
export function dropStrangePhones(text: string, userText: string): { text: string; dropped: string[] } {
  const typed = userText.replace(/\D/g, "");
  const dropped: string[] = [];
  const lines = text.split("\n").flatMap((line) => {
    const before = dropped.length;
    const rest = line.replace(PHONE, (number) => {
      if (typed.includes(number.replace(/\D/g, "").slice(-10))) return number;
      dropped.push(number.trim());
      return "";
    });
    if (dropped.length === before) return [line];
    // Nothing but the number, a sign and a word like "Tel:" was there.
    return /\p{L}{2}/u.test(rest.replace(/tel(efon)?|gsm|cep|whatsapp|iletişim/giu, "")) ? [rest.replace(/[ \t]{2,}/g, " ").replace(/[\s:(/-]+$/, "")] : [];
  });
  if (dropped.length === 0) return { text, dropped };
  return { text: lines.join("\n").trim().replace(/:$/, "."), dropped };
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

/** The site's page, with the text already in it where the site takes one in its link. */
export function pageLink(platform: PlatformConfig, kind: string | null, text: string): string {
  const { url } = pageFor(platform, kind);
  const full = platform.textUrl && text ? platform.textUrl + encodeURIComponent(text) : url;
  return full.length <= MAX_LINK ? full : url;
}

/** Why the site would not take these texts, or null. */
export function tooLong(platform: PlatformConfig, share: { title: string; text: string; tags: string }): string | null {
  const { limits, label } = platform;
  if (!limits) return null;
  if (limits.title && share.title.length > limits.title) return `Başlık çok uzun: ${label} en çok ${limits.title} harf kabul ediyor, bu ${share.title.length}.`;
  const text = fullText(limits.title ? { ...share, title: "" } : share);
  return text.length > limits.text ? `Metin çok uzun: ${label} en çok ${limits.text} harf kabul ediyor, bu ${text.length}.` : null;
}

export function whatsappLink(base: string, text: string, phone: string | null): { url: string; hasText: boolean } {
  const to = phone ? `phone=${phone}&` : "";
  const full = `${base}?${to}text=${encodeURIComponent(text)}`;
  if (full.length <= MAX_LINK) return { url: full, hasText: true };
  return { url: phone ? `${base}?phone=${phone}` : `${base}?text=`, hasText: false };
}

export type Opener = (target: { url?: string; files?: string[]; text?: string }) => Promise<void>;

// Values travel in environment variables, never inside the script, so no text is run as a command.
const SCRIPT = `$ErrorActionPreference='Stop'
if ($env:EMLAK_FILES) { $f = ConvertFrom-Json $env:EMLAK_FILES; Set-Clipboard -LiteralPath ([string[]]@($f)) }
if ($env:EMLAK_TEXT) { Set-Clipboard -Value $env:EMLAK_TEXT }
if ($env:EMLAK_URL) { Start-Process $env:EMLAK_URL }`;

/** Puts files (as Explorer's Ctrl+C does) or a text on the clipboard, then opens the link in its own program. */
export const openInWindows: Opener = async ({ url, files, text }) => {
  await promisify(execFile)(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")],
    {
      windowsHide: true, timeout: 20_000,
      env: { ...process.env, EMLAK_URL: url ?? "", EMLAK_TEXT: text ?? "", EMLAK_FILES: files?.length ? JSON.stringify(files) : "" },
    },
  );
};
