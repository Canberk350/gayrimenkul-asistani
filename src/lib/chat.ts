import { lookup } from "node:dns/promises";
import { NoExtension, connectDailyChrome } from "./daily-chrome";
import { findExtension } from "./chrome-profile";
import { createExtensionGuide } from "./extension-guide";
import { chromePath } from "./social";
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config";
import { loadConfig, loadRole } from "./config";
import { getDb, type Db } from "./db";
import { agyResetTime } from "./accounts";
import {
  addChanges, addDeletes, addEvent, addMessage, addMoves, addShare, approveShare, setShareFiles, createChat, currentChat, failStaleRunning, finishMessage, followCustomer, getProviderStatuses, getSession, getShare,
  getSessionState, getSetting, listSessions, localDay, messageMoves, markShareOpened, messageSession, sessionEvents, sessionMessages, sessionMoves, sessionShares, setCustomer,
  setMoveStatus, setProviderStatus, setSessionState, setSetting, updateMessage,
  type FileMove, type Message, type Session, type SessionSummary,
} from "./db/queries";
import { log } from "./log";
import {
  BUSY_TEXT, EMPTY_TEXT, FILES_SAVED_TEXT, FILE_SAVE_FAILED_TEXT, NOTHING_TO_RETRY_TEXT,
  TOO_LONG_TEXT, UNKNOWN_CUSTOMER_TEXT, UNKNOWN_UPLOAD_TEXT, UNKNOWN_MODEL_TEXT, allExhaustedText, busySwitchText, errorText, failedSwitchText, loginSwitchText, progressText, slowSwitchText,
} from "./messages-tr";
import { catalog, validManual, type ProviderCatalog } from "./models";
import {
  createFolders, customerDir, folderLabel, fromCustomers, listingLabel, plain, folderTree, isListing, isPicture, listActiveListings, listCustomers, listPictures, loadOffice, officeExists, parseFileBlocks, parseFolderBlocks, readTextFiles, writeOutputs,
  type ListingLabel, type OfficeConfig, type WrittenFile, makeOutputDir, safeFileName,
} from "./office";
import {
  createListing, findFinished, finishMove, listingFolder, matchListing, parseListingBlocks, reopenMove,
} from "./listings";
import { aboutAreas, areaListing, namedFiles, type Area } from "./areas";
import { copiedItem, copyOne, deletable, findEntry, moveOne, parseEditBlocks, parseMoveBlocks, planChanges, planDeletes, planMoves, reason, restorePlace, writeChange } from "./moves";
import { recycle as recycleInWindows, restore as restoreFromBin, type Recycle } from "./recycle";
import { providerFor } from "./providers";
import type { Provider, RunContext } from "./providers/types";
import {
  earliestReset, isExhausted, normalizeSelection, parseResetTime, planCandidates, possessive, quotaNotice,
  readableTime, tierFor, type Selection,
} from "./routing";
import {
  dropStrangePhones, normalizePhone, fullText, isStatus, loadPlatforms, openInWindows, pageFor, parseShareBlocks, pathsForDialog, phoneFromUser, resolveShareFiles, whatsappKind, whatsappLink,
  type Opener, type ShareFile,
} from "./shares";
import { isMedia, isVideo, listVideos } from "./media";
import {
  DetailError, NO_DETAILS, detailLines, ensureListing, getListing, readDetails, saveDetails, syncStatus, type ListingDetails,
} from "./listing-details";
import { copyIntoListing } from "./listing-files";
import { VideoError, createVideoMaker, loadVideoConfig, musicFiles, parseVideoBlock, readSpec, type VideoMaker, type VideoStatus } from "./video";
import { buildReport, reportMarkdown, reportRequest } from "./reports";
import { DAILY_LIMIT, copyFields, pageLink, tooLong } from "./shares";
import { PublicationError, claim, contentHash, getPublication, settle, type Publication } from "./publications";
import { createAttacher, searchNames, type Attacher } from "./whatsapp";
import { priceConflict, withListing, type FormValues } from "./listing-form";
import { PublishStop, createPublisher, launchChrome, loadPublishConfig, type PublishStatus, type Publisher } from "./publish";
import { dataDir } from "./paths";
import { loadTags, lowerTagsIn, tagLine } from "./tags";
import { extractState, stateForPrompt, type ConversationState } from "./state";
import { findUpload, uploadsDir, type Attachment } from "./uploads";

export const MAX_MESSAGE_CHARS = 20_000;
export const MAX_ATTACHMENTS = 20;
const MAX_SHARE_CHARS = 5000;
const MAX_COVER_BYTES = 10 * 1024 * 1024;

/** An error whose message is safe to show the user as it is. */
export class UserError extends Error {}

export interface ChatState {
  sessionId: number;
  day: string;
  today: string;
  /** The topic during the chat's first day, the date it was started after that. */
  title: string | null;
  /** The topic from the first question, always. */
  topic: string | null;
  customer: string | null;
  selection: Selection;
  /** Each AI in config order and whether its allowance is used up, for the model menu. */
  providers: ProviderInfo[];
  busy: boolean;
  runningSessionId: number | null;
  /** What the AI is doing now, in plain words; null when nothing runs. */
  activity: string | null;
  messages: Message[];
  /** Move lists proposed in this chat's answers, with what happened to each item. */
  moves: FileMove[];
  shares: ShareCard[];
  /** The form being filled in Chrome, or the last one. */
  publish: PublishStatus | null;
  /** The video being made, or the last one. */
  video: VideoStatus | null;
  sessions: SessionSummary[];
}

/** A prepared share under an answer: what the user sees and checks before opening the platform. */
export interface ShareCard {
  id: number;
  message_id: number;
  platform: string;
  label: string;
  kind: string | null;
  person: string | null;
  phone: string | null;
  title: string;
  text: string;
  tags: string;
  has_cover: boolean;
  files: { name: string; bytes: number }[];
  steps: string[];
  /** The app fills the form in Chrome by itself; otherwise it opens the page and the user pastes. */
  fills: boolean;
  /** An AI can prepare it in the browser, if the user asks for that. */
  ai: boolean;
  approved_at: string | null;
  opened_at: string | null;
  publication: Pick<Publication, "status" | "day"> | null;
  needs_link: boolean;
  fields: [label: string, value: string][];
}

export interface ProviderInfo {
  id: string;
  label: string;
  exhausted: boolean;
  resetsAt: string | null;
  /** Plain text for the menu, e.g. "Hakkı 1 Ocak 13:00'e kadar doldu"; null when usable. */
  note: string | null;
}

export interface ChatDeps {
  /** Into and out of the Recycle Bin; tests replace them. */
  recycle?: Recycle;
  restore?: (file: string) => boolean;
  db: Db;
  role: string;
  config: Pick<AppConfig, "order" | "routing" | "switching" | "history" | "providers">;
  providerFor: (id: string) => Provider;
  loadCatalog: () => Promise<ProviderCatalog[]>;
  /** The office folder; without it the AIs work without files (tests, or the folder is missing). */
  office?: OfficeConfig;
  isOnline?: () => Promise<boolean>;
  /** Asks a CLI itself when its allowance comes back, if the error text did not say. */
  quotaResetAt?: (providerId: string) => Promise<string | null>;
  now?: () => Date;
  /** Opens a chat or page in Windows; replaced in tests. */
  opener?: Opener;
  publisher?: Publisher;
  attacher?: Attacher;
  videoMaker?: VideoMaker;
}

const BROWSER_ANSWER_MS = 25_000;
const SELECTION_KEY = "selection";
const NAMES_KEY = "listing_labels";
/** The adviser's own number: the only one that may stand in a public text without being typed in the chat. */
const DAILY_KEY = "chrome.daily";
const PHONE_KEY = "agent.phone";
const MAX_LISTING_NAME = 80;
const TEXT_ATTACHMENT = /\.(txt|md|csv|json|html?)$/i;

async function defaultIsOnline(): Promise<boolean> {
  try {
    await Promise.race([
      lookup("www.google.com"),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000)),
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Role + office context + the chat's state and event summary + recent conversation + the new
 * message (PROMPT.md 4.3). CLI intermediate output is never sent back: only finished answers.
 */
export function buildPrompt(
  role: string, history: Message[], text: string, limits: Pick<AppConfig["history"], "maxMessages" | "maxChars">,
  context = "", memory = "",
): string {
  const usable = history.filter((m) => m.status === "done" && m.role !== "notice").slice(-limits.maxMessages);
  const lines: string[] = [];
  let chars = 0;
  for (const m of usable.toReversed()) {
    const line = `${m.role === "user" ? "Danışman" : "Asistan"}: ${m.content}`;
    if (chars + line.length > limits.maxChars) break;
    lines.unshift(line);
    chars += line.length;
  }
  const parts = [role];
  if (context) parts.push(context);
  if (memory) parts.push(memory);
  if (lines.length > 0) parts.push(`Bu sohbetin son kısmı:\n${lines.join("\n\n")}`);
  parts.push(`Danışmanın yeni mesajı:\n${text}`);
  return parts.join("\n\n---\n\n");
}

interface ContextInput {
  office?: OfficeConfig;
  customer: string | null;
  attachments: Attachment[];
  readsFiles: boolean;
  /** It sees only the uploads; the office is names only. */
  uploadsOnly?: boolean;
  /** Pictures sent along with the message, in this order. */
  images?: string[];
  /** A listing's name and owner in one line, for the AI. */
  labelOf?: (listing: string) => string;
  /** What the user filled in under "İlan bilgileri". */
  details?: ListingDetails;
  /** Put the folder's text files in the prompt even for an AI that can open them: every file it opens is one more wait. */
  inline?: boolean;
  /** Desktop and Downloads, when the question is about them and this AI may see them. */
  areas?: Area[];
  /** Texts of files there that the message names, for an AI that cannot open files. */
  areaTexts?: { path: string; text: string }[];
}

/** The pictures sent along with the message; uploads come first. */
export function picturesFor(
  rules: { max: number; folderWords: string[] } | undefined, text: string, attachments: Attachment[], dir: string | null,
): string[] {
  if (!rules) return [];
  const uploads = attachments.filter((a) => isPicture(a.name, a.size)).map((a) => a.path);
  const lower = text.toLocaleLowerCase("tr-TR");
  const all = rules.folderWords.some((w) => lower.includes(w));
  const folder = dir ? listPictures(dir, text).filter((p) => all || p.named).map((p) => p.path) : [];
  return [...uploads, ...folder].slice(0, rules.max);
}

/** What the AI is told about the office folder, this chat's customer and the uploads. */
export function officeContext({ office, customer, attachments, readsFiles, uploadsOnly = false, images = [], labelOf = folderLabel, inline = false, details, areas = [], areaTexts = [] }: ContextInput): string {
  const parts: string[] = [];
  if (!office || !officeExists(office)) {
    parts.push(`Ofis klasörü bu bilgisayarda bulunamadı${office ? ` (${office.root})` : ""}. Dosyalara bakamazsın; yalnızca mesajlardaki bilgilerle çalış.`);
  } else {
    const dir = customer ? customerDir(office, customer) : null;
    if (dir && customer) {
      parts.push(`Bu sohbet ${isListing(customer) ? `**${labelOf(customer)}** aktif ilanıyla` : `**${customer}** müşterisiyle`} ilgili. Klasörü: ${dir}\nHazırladığın dosyalar bu klasörün \`${office.outputDir}/<tarih saat>/\` klasörüne kaydedilir.`);
      const known = details ? detailLines(details) : [];
      if (known.length) parts.push(`Danışmanın girdiği ilan bilgileri (kesin; dosyada farklısı varsa bunları kullan):\n${known.map(([k, v]) => `- ${k}: ${v}`).join("\n")}`);
      parts.push(`Klasörün içeriği:\n${folderTree(dir, office.treeMaxEntries)}`);
    } else {
      parts.push(`Bu sohbet belirli bir ilana ya da müşteriye bağlı değil. Hazırladığın dosyalar ofisin \`${office.outputDir}/<tarih saat>/\` klasörüne kaydedilir.\nMüşteriler: ${listCustomers(office).join(", ") || "(yok)"}\nAktif ilanlar: ${listActiveListings(office).map((l) => (labelOf(l) === folderLabel(l) ? labelOf(l) : `${labelOf(l)} [klasör: ${folderLabel(l)}]`)).join(", ") || "(yok)"}`);
      parts.push(`Ofis klasörünün içeriği:\n${folderTree(office.root, office.treeMaxEntries)}`);
    }
    if (uploadsOnly) {
      parts.push("Yukarıdaki klasörlerde yalnızca adları görürsün, içlerindeki dosyaları açamazsın. Açabildiklerin yalnızca danışmanın bu sohbete eklediği dosyalardır. Başka bir dosyanın içi gerekiyorsa danışmandan onu sohbete eklemesini ya da üstten Gemini'yi veya ChatGPT'yi seçmesini iste; görmediğin bir dosyayı anlatma.");
    } else if (readsFiles && inline) {
      const texts = dir ? readTextFiles(dir, office.inlineTextMaxChars) : [];
      if (texts.length > 0) {
        parts.push(`Klasördeki metin dosyaları aşağıda; bunları ve klasörü yeniden açma. Başka dosyayı yalnızca gerçekten gerekiyorsa aç:\n${texts
          .map((t) => `### ${path.relative(office.root, t.path)}\n${t.text}`).join("\n\n")}`);
      }
    }
    if (!readsFiles) {
      // Give it the text files it would have read.
      const texts = dir ? readTextFiles(dir, office.inlineTextMaxChars) : [];
      if (texts.length > 0) {
        parts.push(`Bu yapay zeka dosya açamadığı için klasördeki metin dosyaları aşağıda (PDF'ler yok):\n${texts
          .map((t) => `### ${path.relative(office.root, t.path)}\n${t.text}`).join("\n\n")}`);
      } else {
        parts.push("Bu yapay zeka dosya açamaz; yalnızca yukarıdaki dosya adlarını görebilir.");
      }
    }
  }
  if (office && areas.length > 0) {
    parts.push(`Danışmanın bilgisayarından, en yeniler üstte. Bloklarda bu yolları kullan (örnek: ${areas[0].name}/dosya.pdf):\n\n${areas.map((a) => areaListing(office, a)).join("\n\n")}`);
    if (areaTexts.length > 0) parts.push(`Adı geçen metin dosyaları:\n${areaTexts.map((t) => `### ${t.path}\n${t.text}`).join("\n\n")}`);
  }
  if (attachments.length > 0) {
    const listed = attachments.map((a) => `- ${a.name}: ${a.path}`).join("\n");
    parts.push(`Danışman bu mesajla dosya ekledi${readsFiles ? " (okuyabilirsin)" : ""}:\n${listed}`);
    if (!readsFiles) {
      for (const a of attachments.filter((a) => TEXT_ATTACHMENT.test(a.name) && a.size < 200_000)) {
        try {
          parts.push(`### Ek: ${a.name}\n${readFileSync(a.path, "utf8")}`);
        } catch {
          // Shown by name only.
        }
      }
    }
  }
  if (images.length > 0) {
    parts.push(`Şu görseller bu mesaja eklendi, sırasıyla (bunları görebilirsin):\n${images.map((p, i) => `${i + 1}. ${path.basename(p)}`).join("\n")}`);
  } else if (!readsFiles) {
    parts.push("Bu mesajda görsel yok. Klasördeki fotoğrafları görmen gerekiyorsa danışmandan mesajında \"fotoğraflara bak\" demesini iste; görmediğin bir fotoğrafı anlatma.");
  }
  return parts.join("\n\n");
}

const SUMMARY_EVENTS = ["chat.customer", "files.written", "files.copied", "video.created", "folders.created", "files.move_proposed", "files.moved", "files.move_undone", "files.duplicated", "files.recycled", "files.restored", "files.changed", "files.change_undone", "share.proposed", "share.approved", "share.opened", "share.published", "share.abandoned", "provider.switched", "chat.queued"];

const clock = (iso: string) =>
  new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** agy links the files it mentions; a long local path is noise on screen and in copied text. */
export const plainFileLinks = (text: string) => text.replace(/\[([^\]\n]+)\]\(file:\/\/[^)\n]*\)/g, "$1");

/** What happened in this chat so far, in plain lines, so a new AI does not redo finished work. */
export function eventSummary(
  events: { type: string; detail_json: string; created_at: string }[], labelOf: (id: string) => string, root?: string,
): string {
  const lines = events.flatMap((e) => {
    let d: Record<string, unknown>;
    try {
      d = JSON.parse(e.detail_json) as Record<string, unknown>;
    } catch {
      return [];
    }
    const at = clock(e.created_at);
    switch (e.type) {
      case "chat.customer":
        return [`${at}: ${d.customer ? `Sohbet ${folderLabel(String(d.customer))} ${isListing(String(d.customer)) ? "ilanına" : "müşterisine"} bağlandı.` : "Sohbet genel olarak işaretlendi."}`];
      case "files.written": {
        const paths = Array.isArray(d.paths) ? d.paths.map((p) => (root ? path.relative(root, String(p)) : String(p))) : [];
        return paths.length ? [`${at}: Kaydedilen dosyalar (tamam, tekrar yazma): ${paths.join(", ")}`] : [];
      }
      case "files.copied": {
        const paths = Array.isArray(d.paths) ? d.paths.map((p) => (root ? path.relative(root, String(p)) : String(p))) : [];
        return paths.length ? [`${at}: Danışman şu dosyaları ilan klasörüne ekledi: ${paths.join(", ")}`] : [];
      }
      case "video.created":
        return [`${at}: Video hazırlandı: ${root ? path.relative(root, String(d.path)) : String(d.path)}`];
      case "folders.created":
        return Array.isArray(d.paths) ? [`${at}: Açılan klasörler: ${d.paths.join(", ")}`] : [];
      case "share.proposed":
        return [`${at}: ${String(d.platform)} paylaşım kartı hazırlandı.`];
      case "share.approved":
        return [`${at}: Danışman ${String(d.platform)} paylaşımını onayladı.`];
      case "share.opened":
        return [`${at}: Danışman ${String(d.platform)} paylaşımını açtı (gönderip göndermediği bilinmiyor).`];
      case "share.published":
        return [`${at}: Danışman ${String(d.platform)} paylaşımını yaptığını söyledi.`];
      case "share.abandoned":
        return [`${at}: Danışman ${String(d.platform)} paylaşımından vazgeçti.`];
      case "files.move_proposed":
        return [`${at}: ${String(d.count)} öğelik dosya listesi gösterildi; danışman onaylayınca yapılır.`];
      case "files.duplicated":
      case "files.recycled":
      case "files.restored":
      case "files.changed":
      case "files.change_undone": {
        const what = { "files.duplicated": "Kopyalandı, aslı yerinde", "files.recycled": "Geri Dönüşüm Kutusu'na gitti", "files.restored": "Geri Dönüşüm Kutusu'ndan döndü", "files.changed": "İçi değişti", "files.change_undone": "İçi eski hâline döndü" }[e.type];
        return Array.isArray(d.paths) && d.paths.length ? [`${at}: ${what}: ${d.paths.slice(0, 15).join("; ")}${d.paths.length > 15 ? ` ve ${d.paths.length - 15} öğe daha` : ""}`] : [];
      }
      case "files.moved":
      case "files.move_undone":
        return Array.isArray(d.moves) && d.moves.length
          ? [`${at}: ${e.type === "files.moved" ? "Taşındı" : "Geri alındı"}: ${d.moves.slice(0, 15).join("; ")}${d.moves.length > 15 ? ` ve ${d.moves.length - 15} öğe daha` : ""}`]
          : [];
      case "provider.switched":
        if (d.reason === "busy") return [`${at}: ${labelOf(String(d.from))} çok yoğundu, o mesajı ${labelOf(String(d.to))} cevapladı.`];
        return [`${at}: ${possessive(labelOf(String(d.from)))} kullanım hakkı doldu${d.to ? `, ${labelOf(String(d.to))} devraldı` : ""}.`];
      case "chat.queued":
        return [`${at}: Bütün yapay zekaların hakkı dolduğu için istek bekletildi.`];
      default:
        return [];
    }
  });
  return lines.length ? `Bu sohbette olanlar (eskiden yeniye):\n${lines.map((l) => `- ${l}`).join("\n")}` : "";
}

const HANDOVER = "Not: Bu sohbete daha önce başka bir yapay zeka cevap veriyordu; hakkı dolduğu ya da çok yoğun olduğu için sen devralıyorsun. Durumdaki ve olaylardaki bilgilerle kaldığı yerden devam et; tamamlanmış işleri baştan yapma, yarım iş varsa önce danışmana nerede kaldığını kısaca söyle.";

export function createChatService(deps: ChatDeps) {
  const isOnline = deps.isOnline ?? defaultIsOnline;
  const now = deps.now ?? (() => new Date());
  const { config } = deps;
  const platforms = loadPlatforms();
  const opener = deps.opener ?? openInWindows;
  const publisher = deps.publisher ?? createPublisher(loadPublishConfig(), () => (dailyChrome() ? connectEveryday() : launchChrome()), decideInBrowser);
  // With its own opener (tests) nothing is typed into the real WhatsApp.
  const attacher = deps.attacher ?? (deps.opener ? undefined : createAttacher());
  const videoConfig = loadVideoConfig();
  const videoMaker = deps.videoMaker ?? createVideoMaker(videoConfig);
  let stopVideos = false;
  /** The share being prepared outside the app: a form in Chrome or a WhatsApp message. */
  const publishStatus = () => (publisher.status()?.state === "running" ? publisher.status() : attacher?.status() ?? publisher.status());
  let running: { controller: AbortController; sessionId: number; activity: string | null } | null = null;

  let browserAi: string | null = null;
  /** One small question about a page, to the first AI that may fill forms and answers. */
  async function decideInBrowser(prompt: string): Promise<string> {
    const statuses = new Map(getProviderStatuses(deps.db).map((s) => [s.provider, s]));
    const able = config.order.filter((id) => config.providers[id] && config.providers[id].fillsForms !== false && deps.providerFor(id).isAvailable()
      && !isExhausted(statuses.get(id), now(), config.switching.unknownResetRetryMinutes));
    able.sort((a, b) => Number(b === browserAi) - Number(a === browserAi)); // the one that answered last time
    for (const id of able) {
      const provider = deps.providerFor(id);
      const result = await provider.run(prompt, config.providers[id].tiers.light, AbortSignal.timeout(BROWSER_ANSWER_MS));
      const reply = provider.parseOutput(result);
      const kind = provider.classifyError(result, reply);
      if (kind === null) {
        browserAi = id;
        return reply.text;
      }
      log("warn", "browser_ai.failed", { provider: id, kind });
    }
    throw new PublishStop("Yapay zeka şu an cevap vermiyor. Aşağıdaki adımlarla kendiniz tamamlayın.");
  }

  /** Shares are prepared in the user's everyday Chrome, through the app's extension. On once the extension has answered. */
  function dailyChrome(): boolean {
    return getSetting<boolean>(deps.db, DAILY_KEY) === true;
  }
  const chromeGuide = createExtensionGuide(() => setDailyChrome(true));
  /** The extension is missing. Not asked of someone who chose the separate window. */
  function offerChrome(): boolean {
    const chosen = getSetting<boolean>(deps.db, DAILY_KEY);
    return chromePath() !== null && (chosen === undefined || (chosen && ["missing", "disabled"].includes(findExtension().state)));
  }
  /** Without the extension Chrome would only show a page that says "engellendi". */
  async function connectEveryday() {
    const { state } = findExtension();
    if (chromePath() && (state === "missing" || state === "disabled")) throw new NoExtension(state);
    return connectDailyChrome();
  }
  async function setDailyChrome(on: boolean): Promise<void> {
    if (publisher.status()?.state === "running") throw new UserError("Bir paylaşım dolduruluyor. Bitmesini bekleyin.");
    if (on) {
      try {
        await (await connectEveryday()).browser()?.close();
      } catch (error) {
        log("warn", "daily_chrome.no_answer", { error: String(error).slice(0, 300) });
        throw new UserError(error instanceof NoExtension && error.message === "chrome" ? "Google Chrome bulunamadı. Chrome kurulu olmalı."
          : error instanceof NoExtension && error.message === "missing" ? "Eklenti Chrome'da henüz kurulu değil. Kurulumu başlat'a basın."
          : error instanceof NoExtension && error.message === "disabled" ? "Eklenti Chrome'da kapalı duruyor. Kurulumu başlat'a basın; nereden açılacağı gösterilir."
          : "Eklenti cevap vermedi. Kurulumu başlat'a basıp yeniden deneyin.");
      }
    }
    setSetting(deps.db, DAILY_KEY, on);
  }

  /** The sign-in window and the form window share a profile. A prepared post is never closed on the user. */
  function needShareWindowClosed(): void {
    if (publisher.status()?.state === "running") throw new UserError("Bir paylaşım dolduruluyor. Bitmesini bekleyin.");
    if (publisher.isOpen()) throw new UserError("Hazırlanan paylaşımın Chrome penceresi açık. Önce onu bitirip pencereyi kapatın.");
  }

  /** AIs whose servers were full during sharing work, until when. */
  const busyUntil = new Map<string, number>();

  /** Sharing work, or going on with it: such messages do not wait in a queue. */
  function isSharing(text: string, history: Message[]): boolean {
    const lower = text.toLocaleLowerCase("tr-TR");
    if (config.routing.sharing?.keywords.some((k) => lower.includes(k))) return true;
    const last = history.findLast((m) => m.role === "assistant" && m.status === "done");
    return last !== undefined && Boolean(config.routing.sharing) && sessionShares(deps.db, messageSession(deps.db, last.id) ?? -1).some((s) => s.message_id === last.id);
  }

  const labelOf = (id: string) => config.providers[id]?.label ?? id;

  function selection(): Selection {
    return normalizeSelection(getSetting<unknown>(deps.db, SELECTION_KEY));
  }

  async function setSelection(next: unknown): Promise<Selection> {
    const raw = (next ?? {}) as { mode?: unknown };
    let clean: Selection;
    if (raw.mode === "auto") {
      clean = { mode: "auto" };
    } else {
      const list = await deps.loadCatalog();
      if (!validManual(list, raw as never)) throw new UserError(UNKNOWN_MODEL_TEXT);
      const m = raw as { provider: string; model: string; effort: string };
      clean = { mode: "manual", provider: m.provider, model: m.model, effort: m.effort };
    }
    setSetting(deps.db, SELECTION_KEY, clean);
    addEvent(deps.db, null, "selection.changed", clean);
    return clean;
  }

  function providerInfo(): ProviderInfo[] {
    const statuses = new Map(getProviderStatuses(deps.db).map((s) => [s.provider, s]));
    const at = now();
    return config.order.map((id) => {
      const row = statuses.get(id);
      const exhausted = isExhausted(row, at, config.switching.unknownResetRetryMinutes);
      const resetsAt = exhausted ? row?.resets_at ?? null : null;
      return {
        id, label: labelOf(id), exhausted, resetsAt,
        note: exhausted ? (resetsAt ? `Hakkı doldu, ${readableTime(resetsAt, at)} yenilenir` : "Hakkı şimdilik doldu") : null,
      };
    });
  }

  function open(sessionId?: number): Session {
    return (sessionId !== undefined && getSession(deps.db, sessionId)) || currentChat(deps.db);
  }

  /** The given chat, or today's latest. Chats from earlier days can be continued too. */
  function state(sessionId?: number): ChatState {
    const session = open(sessionId);
    const sessions = listSessions(deps.db, session.id);
    return {
      sessionId: session.id,
      day: session.day,
      today: localDay(),
      title: sessions.find((s) => s.id === session.id)?.title ?? session.title,
      topic: session.title,
      customer: session.customer,
      selection: selection(),
      providers: providerInfo(),
      busy: running !== null,
      runningSessionId: running?.sessionId ?? null,
      activity: running?.activity ?? null,
      messages: sessionMessages(deps.db, session.id),
      moves: sessionMoves(deps.db, session.id),
      shares: shareCards(session.id),
      publish: publishStatus(),
      video: videoMaker.status(),
      sessions,
    };
  }

  /** An empty chat for today; an already empty one is reused instead of piling up. */
  function newChat(): ChatState {
    const latest = currentChat(deps.db);
    const empty = sessionMessages(deps.db, latest.id).length === 0;
    const session = empty ? latest : createChat(deps.db);
    if (empty && latest.customer) setCustomer(deps.db, latest.id, null);
    return state(session.id);
  }

  const listingNames = () => getSetting<Record<string, Partial<ListingLabel>>>(deps.db, NAMES_KEY) ?? {};

  function listingText(listing: string): string {
    if (!deps.office) return folderLabel(listing);
    const { title, owner } = listingLabel(deps.office, listing, listingNames()[listing]);
    return title && owner && title !== owner ? `${title} (sahibi: ${owner})` : title ?? owner ?? folderLabel(listing);
  }

  /** The office folder as the screens need it. */
  function officeInfo() {
    const { office } = deps;
    if (!office) throw new UserError("Ofis klasörü ayarlanmamış.");
    const exists = officeExists(office);
    const listings = exists ? listActiveListings(office) : [];
    const names = listingNames();
    const labels: Record<string, ListingLabel> = Object.fromEntries(listings.map((l) => [l, listingLabel(office, l, names[l])]));
    const details: Record<string, ListingDetails> = Object.fromEntries(listings.map((l) => [l, getListing(deps.db, l) ?? NO_DETAILS]));
    return { root: office.root, exists, customersDir: office.customersDir, customers: exists ? listCustomers(office) : [], listings, labels, details, phone: agentPhone() };
  }

  const agentPhone = () => getSetting<string>(deps.db, PHONE_KEY) ?? "";

  function setAgentPhone(raw: string): { phone: string } {
    const phone = raw.replace(/\s+/g, " ").trim();
    if (phone && (phone.length > 25 || !normalizePhone(phone))) throw new UserError("Telefon numarası okunamadı. Örnek: 0532 111 22 33");
    setSetting(deps.db, PHONE_KEY, phone);
    return { phone };
  }

  /** Remembers a name or owner for a listing; empty values go back to what the folder says. */
  function rememberListing(listing: string, given: Partial<ListingLabel>): void {
    const { [listing]: _old, ...others } = listingNames();
    const clean = (s?: string | null) => s?.replace(/\s+/g, " ").trim().slice(0, MAX_LISTING_NAME) || null;
    const next = { title: clean(given.title), owner: clean(given.owner) };
    setSetting(deps.db, NAMES_KEY, next.title || next.owner ? { ...others, [listing]: next } : others);
  }

  /** New and finished listings an answer announced (```ilan). What really happened goes under it. */
  function manageListings(session: Session, messageId: number, provider: string, text: string): string {
    const { requests, rest } = parseListingBlocks(text);
    if (requests.length === 0) return text;
    const { office } = deps;
    if (!office || !officeExists(office)) return [rest, "Ofis klasörü bulunamadığı için ilan klasörüne dokunulamadı."].filter(Boolean).join("\n\n");
    const notes: string[] = [];
    const moves: { from: string; to: string }[] = [];
    for (const { action, title, owner } of requests) {
      const listings = Object.entries(officeInfo().labels);
      if (action === "finished") {
        const listing = title ? matchListing(listings, title) : session.customer && listings.some(([l]) => l === session.customer) ? session.customer : null;
        if (!listing) {
          notes.push(`Hangi ilanın bittiği anlaşılamadı${title ? ` (${title})` : ""}. Aktif ilanlar: ${listings.map(([l]) => listingText(l)).join(", ") || "yok"}.`);
          continue;
        }
        moves.push(finishMove(office, listing, localDay()));
        notes.push(`**${listingText(listing)}** aktif ilanlardan çıkarılacak. Aşağıdaki **Taşı** düğmesine basın.`);
        continue;
      }
      const folder = title && listingFolder(title);
      if (!title || !folder) {
        notes.push("İlanın adı olmadığı için klasör açılmadı.");
        continue;
      }
      const same = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && plain(a) === plain(b));
      const known = listings.find(([l, label]) => same(label.title, title) || same(folderLabel(l), folder))
        // The owner's folder is already active but has no listing name yet: this is its name.
        ?? listings.find(([l, label]) => same(folderLabel(l), owner) && (!label.title || same(label.title, owner)));
      if (known) {
        const [listing, label] = known;
        const old = listingNames()[listing];
        rememberListing(listing, { title: same(label.title, title) ? old?.title : title, owner: owner ?? old?.owner });
        notes.push(`**${listingText(listing)}** zaten aktif ilanlarda.`);
        continue;
      }
      const finished = findFinished(office, folder);
      if (finished) {
        moves.push(reopenMove(office, finished));
        notes.push(`**${folderLabel(finished)}** daha önce bitmiş bir ilan. Yeniden aktif yapmak için aşağıdaki **Taşı** düğmesine basın.`);
        continue;
      }
      try {
        const listing = createListing(office, folder);
        rememberListing(listing, { title: folder === title ? null : title, owner });
        if (!session.customer) {
          setCustomer(deps.db, session.id, listing);
          session.customer = listing; // Files in this same answer belong there too.
        }
        ensureListing(deps.db, listing, listingText(listing));
        addEvent(deps.db, session.id, "folders.created", { paths: [path.posix.join(office.customersDir, listing)] });
        notes.push(`**${listingText(listing)}** aktif ilanlara eklendi.`);
      } catch (error) {
        log("error", "listing.create_failed", { error: String(error) });
        notes.push(`"${title}" için klasör açılamadı.`);
      }
    }
    if (moves.length && !mayProposeFileWork(provider)) return [rest, noFileWork(provider)].filter(Boolean).join("\n\n");
    if (moves.length) {
      const { planned, refused } = planMoves(office, moves);
      if (planned.length) {
        addMoves(deps.db, messageId, planned);
        addEvent(deps.db, session.id, "files.move_proposed", { count: planned.length });
      }
      notes.push(...refused.map((r) => `Taşınamaz: ${r}`));
    }
    return [rest, ...notes].filter(Boolean).join("\n\n");
  }

  /** The user's own name and details for a listing, kept by the app; nothing in the office folder changes. */
  function nameListing(listing: string, title: string, owner = "", details?: Record<string, unknown>) {
    if (!deps.office || !isListing(listing) || !customerDir(deps.office, listing)) throw new UserError("Bu ilan bulunamadı. Sayfayı yenileyin.");
    let clean: ListingDetails | undefined;
    try {
      clean = details && readDetails(details);
    } catch (error) {
      if (error instanceof DetailError) throw new UserError(error.message);
      throw error;
    }
    rememberListing(listing, { title, owner });
    if (clean) saveDetails(deps.db, ensureListing(deps.db, listing, listingText(listing)).id, clean);
    return officeInfo();
  }

  /** Ties a chat to a customer folder (null = general). Only existing folders are accepted. */
  function chooseCustomer(sessionId: number, customer: string | null): ChatState {
    const session = getSession(deps.db, sessionId);
    if (!session) throw new UserError(UNKNOWN_CUSTOMER_TEXT);
    if (customer !== null && !(deps.office && customerDir(deps.office, customer))) throw new UserError(UNKNOWN_CUSTOMER_TEXT);
    setCustomer(deps.db, sessionId, customer);
    if (customer && isListing(customer)) ensureListing(deps.db, customer, listingText(customer));
    addEvent(deps.db, sessionId, "chat.customer", { customer });
    return state(sessionId);
  }

  /** "İlan klasörüne kaydet" under a message: copies its files into the chat's listing. */
  function keepUploads(messageId: number): { folder: string; copied: number; skipped: number } {
    const { db, office } = deps;
    const sessionId = messageSession(db, messageId);
    const session = sessionId === undefined ? undefined : getSession(db, sessionId);
    if (!session?.customer || !office || !customerDir(office, session.customer)) throw new UserError("Önce yukarıdan ilanı seçin.");
    const ids = JSON.parse(sessionMessages(db, session.id).find((m) => m.id === messageId)?.attachments_json ?? "[]") as { id: string }[];
    const uploads = ids.flatMap(({ id }) => findUpload(session.id, id) ?? []);
    if (uploads.length === 0) throw new UserError("Bu mesajdaki dosyalar bulunamadı.");
    try {
      const { copied, skipped } = copyIntoListing(office, session.customer, uploads);
      if (copied.length) addEvent(db, session.id, "files.copied", { paths: copied.map((f) => f.path) });
      return { folder: listingText(session.customer), copied: copied.length, skipped: skipped.length };
    } catch (error) {
      log("error", "files.copy_failed", { error: String(error) });
      throw new UserError("Dosyalar kaydedilemedi. Klasördeki bir dosya başka programda açıksa kapatıp tekrar deneyin.");
    }
  }

  function videoInfo() {
    const pick = (o: Record<string, { label: string }>) => Object.entries(o).map(([id, { label }]) => ({ id, label }));
    return {
      templates: pick(videoConfig.templates), formats: pick(videoConfig.formats), maxScenes: videoConfig.maxScenes,
      music: deps.office && officeExists(deps.office) ? musicFiles(deps.office, videoConfig).map((m) => m.name) : [],
      video: videoMaker.status(),
    };
  }

  /** Starts a video per format, one after the other. The result comes into the chat as an answer. */
  function startVideo(sessionId: number | undefined, input: Record<string, unknown>): { video: VideoStatus | null } {
    const { db, office } = deps;
    const session = sessionId === undefined ? undefined : getSession(db, sessionId);
    if (!session || !office || !officeExists(office)) throw new UserError("Sohbet ya da ofis klasörü bulunamadı.");
    const customer = session.customer && customerDir(office, session.customer) ? session.customer : null;
    const details = (customer && getListing(db, customer)) || NO_DETAILS;
    const formats = [...new Set(Array.isArray(input.formats) ? input.formats.map(String) : [])];
    if (formats.length === 0) throw new UserError("Videonun nerede kullanılacağını seçin.");
    try {
      const jobs = formats.map((format) => {
        const spec = readSpec({ ...input, format }, office, videoConfig);
        const label = videoConfig.formats[format].label;
        const name = safeFileName(`${(spec.title || (customer && folderLabel(customer)) || "Video").replaceAll(".", " ")} - ${label.replaceAll("/", "")}.mp4`, ["mp4"]);
        return { sessionId: session.id, spec, details, target: () => ({ dir: makeOutputDir(office, customer), name }), onDone: (file: WrittenFile) => {
          const answer = addMessage(db, session.id, { role: "assistant", content: "", status: "running" });
          finishMessage(db, answer.id, "done", `Videonuz hazır (${label}). İzleyip beğenirseniz **Paylaşım hazırla** ile paylaşabilirsiniz.`, { files: [file] });
          addEvent(db, session.id, "video.created", { path: file.path, template: spec.template, format });
        } };
      });
      stopVideos = false;
      const failed = (error: string) => log("error", "video.failed", { error });
      const first = videoMaker.start(jobs[0], failed);
      void (async () => {
        await first;
        for (const job of jobs.slice(1)) {
          if (stopVideos || videoMaker.status()?.state !== "done") return;
          await videoMaker.start(job, failed);
        }
      })().catch((error) => failed(String(error)));
    } catch (error) {
      if (error instanceof VideoError) throw new UserError(error.message);
      throw error;
    }
    return { video: videoMaker.status() };
  }

  function cancelVideo(): boolean {
    stopVideos = true;
    return videoMaker.cancel();
  }

  /** A video the user asked for in the chat; the AI only chose the template and the files. */
  function makeVideo(session: Session, text: string): string {
    const { request, invalid, rest } = parseVideoBlock(text);
    if (!request && !invalid) return text;
    let note = "Video isteği anlaşılamadı. Üstteki **Video yap** düğmesini kullanabilirsiniz.";
    if (request) {
      try {
        startVideo(session.id, request);
        note = "Video hazırlanıyor; bitince bu sohbete gelir.";
      } catch (error) {
        note = `Video başlatılamadı: ${error instanceof UserError ? error.message : "beklenmeyen bir sorun oldu."}`;
      }
    }
    return [rest, note].filter(Boolean).join("\n\n");
  }

  /** Makes the folders asked for and says in the answer what really happened, whatever the AI wrote. */
  function makeFolders(session: Session, text: string): string {
    const { folders, rest } = parseFolderBlocks(text);
    if (folders.length === 0) return text;
    const notes: string[] = [];
    try {
      if (!deps.office || !officeExists(deps.office)) throw new Error("office folder missing");
      const { created, existing, refused } = createFolders(deps.office, folders);
      const list = (title: string, paths: string[]) => paths.length && notes.push(`**${title}**\n${paths.map((p) => `- ${p}`).join("\n")}`);
      list("Açılan klasörler:", created);
      list("Zaten vardı:", existing);
      list("Açılamadı:", refused);
      if (created.length) addEvent(deps.db, session.id, "folders.created", { paths: created });
      if (refused.length) log("warn", "folders.refused", { count: refused.length });
    } catch (error) {
      log("error", "folders.failed", { error: String(error) });
      notes.push("Klasör açılamadı.");
    }
    return [rest, ...notes].filter(Boolean).join("\n\n");
  }

  /** False for an AI that may only read and make new files; whatever it asks for is not even shown. */
  const mayProposeFileWork = (provider: string) => config.providers[provider]?.proposesFileWork !== false;
  const noFileWork = (provider: string) => `${config.providers[provider]?.label ?? "Bu yapay zeka"} dosya taşıyamaz, silemez ve değiştiremez. Üstten Gemini'yi ya da ChatGPT'yi seçip yeniden isteyin.`;

  /** Stores an answer's lists (move, delete, change) for the user to approve. Nothing happens to a file here. */
  function proposeFileWork(session: Session, messageId: number, provider: string, text: string): string {
    const { moves, invalid, rest: withoutMoves } = parseMoveBlocks(text);
    const { deletes, changes, rest } = parseEditBlocks(withoutMoves);
    if (moves.length + invalid.length + deletes.length + changes.length === 0) return text;
    if (!mayProposeFileWork(provider)) {
      log("warn", "files.work_refused", { provider, count: moves.length + deletes.length + changes.length });
      return [rest, noFileWork(provider)].filter(Boolean).join("\n\n");
    }
    if (!deps.office || !officeExists(deps.office)) return [rest, "Ofis klasörü bulunamadığı için dosya işlemi yapılamaz."].filter(Boolean).join("\n\n");
    const move = planMoves(deps.office, moves);
    const remove = planDeletes(deps.office, deletes);
    const change = planChanges(deps.office, changes);
    if (move.planned.length) addMoves(deps.db, messageId, move.planned);
    if (remove.planned.length) addDeletes(deps.db, messageId, remove.planned);
    if (change.planned.length) addChanges(deps.db, messageId, change.planned);
    const count = move.planned.length + remove.planned.length + change.planned.length;
    if (count) addEvent(deps.db, session.id, "files.move_proposed", { count });
    const list = (title: string, refused: string[]) => (refused.length ? `**${title}:**\n${refused.map((r) => `- ${r}`).join("\n")}` : "");
    return [
      rest || (count ? "Yapılacakları aşağıda listeledim." : ""),
      list("Taşınamayacaklar", [...move.refused, ...invalid.map((line) => `${line}: anlaşılamadı`)]),
      list("Silinemeyecekler", remove.refused), list("Değiştirilemeyecekler", change.refused),
    ].filter(Boolean).join("\n\n");
  }

  const listingOf = (sessionId: number) => {
    const customer = getSession(deps.db, sessionId)?.customer;
    return customer ? getListing(deps.db, customer) : undefined;
  };

  /** Everything but a WhatsApp message to a person counts as publishing. */
  const isPublic = (share: { platform: string; kind: string | null }) => share.platform !== "whatsapp" || isStatus(share);

  /** Writes the share into the ledger before anything opens; says no to repeats and past the daily limit. */
  async function reserve(share: { id: number; platform: string; kind: string | null }, sessionId: number, label: string, text: string, files: ShareFile[]): Promise<number | null> {
    if (!isPublic(share)) return null;
    const hash = await contentHash(text, files.map((f) => f.path));
    try {
      return claim(deps.db, {
        shareId: share.id, listingId: listingOf(sessionId)?.id ?? null, platform: share.platform, label, kind: share.kind?.trim().toLocaleLowerCase("tr-TR") || "gönderi", hash,
        day: localDay(now()), limit: platforms[share.platform].dailyLimit ?? DAILY_LIMIT,
      });
    } catch (error) {
      if (error instanceof PublicationError) throw new UserError(error.message);
      throw error;
    }
  }

  /** "Paylaştım", "Paylaşmadım" or "Emin değilim" under a card. */
  function settleShare(id: number, answer: unknown): ChatState {
    const share = getShare(deps.db, id);
    const sessionId = share && messageSession(deps.db, share.message_id);
    if (!share?.publication_id || sessionId === undefined) throw new UserError("Bu paylaşım bulunamadı.");
    if (answer !== "published" && answer !== "abandoned" && answer !== "unknown") throw new UserError("Bu seçenek yok.");
    if (settle(deps.db, share.publication_id, answer)) {
      addEvent(deps.db, sessionId, `share.${answer}`, { platform: platforms[share.platform]?.label ?? share.platform });
    }
    return state(sessionId);
  }

  const formOf = (share: { form_json: string | null }): FormValues => JSON.parse(share.form_json ?? "{}");

  /** The app fills in the form itself, unless the AI that wrote the texts is set not to (Grok). */
  function fillsFor(share: { platform: string; kind: string | null; message_id: number; form_json: string | null }, files: number): boolean {
    const by = sessionMessages(deps.db, messageSession(deps.db, share.message_id) ?? -1).find((m) => m.id === share.message_id)?.provider;
    return !(by && config.providers[by]?.fillsForms === false) && publisher.canFill(share.platform, share.kind, files, formOf(share).kategori);
  }

  /** What an AI in the browser would be asked to prepare; a message needs the number to find the chat by. */
  const aiKind = (share: { platform: string; kind: string | null; phone: string | null }) =>
    share.platform !== "whatsapp" ? share.kind ?? "gönderi" : isStatus(share) ? "durum" : share.phone ? "mesaj" : "";

  function publicationOf(id: number | null): ShareCard["publication"] {
    const row = getPublication(deps.db, id);
    return row ? { status: row.status, day: row.day } : null;
  }

  function shareCards(sessionId: number): ShareCard[] {
    const listing = listingOf(sessionId);
    return sessionShares(deps.db, sessionId).flatMap(({ files_json, form_json, cover_path, publication_id, ...row }) => {
      const platform = platforms[row.platform];
      if (!platform) return [];
      const files = (JSON.parse(files_json) as ShareFile[]).map(({ name, bytes }) => ({ name, bytes }));
      return [{ ...row, label: platform.label, files, steps: pageFor(platform, row.kind).steps, has_cover: cover_path !== null, fills: fillsFor({ ...row, form_json }, files.length), ai: publisher.canUseAi(row.platform, aiKind(row), files.length),
        publication: publicationOf(publication_id),
        needs_link: isPublic(row) && !platform.form && !/https?:\/\//.test(row.text),
        fields: row.platform === "whatsapp" ? [] : copyFields(row, platform.form ? listing : undefined, platform.form ? formOf({ form_json }) : undefined),
      }];
    });
  }

  /** Stores the shares an answer prepared, for the user to check and open. Nothing is sent. */
  function proposeShares(session: Session, messageId: number, text: string): string {
    const { shares, rest } = parseShareBlocks(text);
    if (shares.length === 0) return text;
    const messages = sessionMessages(deps.db, session.id).filter((m) => m.role === "user");
    const userText = messages.map((m) => m.content).join("\n");
    const uploads = messages
      .flatMap((m) => JSON.parse(m.attachments_json ?? "[]") as { id: string }[])
      .flatMap((a) => findUpload(session.id, a.id) ?? []);
    const problems: string[] = [];
    let ready = 0;
    for (const share of shares) {
      const platform = platforms[share.platform];
      if (!platform) {
        problems.push(`${share.platform || "Platform yazılmamış"}: bu platform desteklenmiyor`);
        continue;
      }
      const { files, missing } = resolveShareFiles(deps.office, uploads, share.files);
      problems.push(...missing.map((m) => `${platform.label}: dosya eklenemedi: ${m}`));
      if (!share.text && !share.title && files.length === 0) continue;
      // "tür: satılık" and the like belong to the category; a listing form has no kinds.
      const kind = platform.form ? null : whatsappKind(share, messages.at(-1)?.content ?? "");
      if (isStatus({ platform: share.platform, kind }) && (files.length === 0 || !files.every((f) => isMedia(f.name)))) {
        problems.push("WhatsApp Durum için fotoğraf ya da video gerekiyor. Hangisi paylaşılsın?");
        continue;
      }
      const checked = dropStrangePhones(share.text, `${userText}\n${agentPhone()}`);
      if (checked.dropped.length) {
        share.text = checked.text;
        problems.push(`${platform.label}: metindeki telefon numarası (${checked.dropped.join(", ")}) çıkarıldı, çünkü siz yazmadınız; belgelerden gelmiş olabilir. Kendi numaranızsa bir kez **Ayarlar**'a yazın`);
      }
      const conflict = platform.form ? priceConflict(share.form, listingOf(session.id)) : null;
      if (conflict) problems.push(`${platform.label}: ${conflict}`);
      const social = share.platform !== "whatsapp" && !platform.form;
      const words = social ? { text: lowerTagsIn(share.text), tags: tagLine(share.tags, loadTags(), platform.tagLimit) } : { text: share.text, tags: share.tags };
      addShare(deps.db, messageId, {
        platform: share.platform, kind, person: share.person,
        phone: phoneFromUser(share.phone, userText), title: share.title, ...words, files_json: JSON.stringify(files),
        form_json: platform.form ? JSON.stringify(share.form) : null,
      });
      addEvent(deps.db, session.id, "share.proposed", { platform: platform.label });
      ready++;
    }
    const note = problems.length ? `**Dikkat:**\n${problems.map((p) => `- ${p}`).join("\n")}` : "";
    return [rest || (ready ? "Paylaşım hazır, aşağıdan kontrol edin." : ""), note].filter(Boolean).join("\n\n");
  }

  function storedShare(id: number) {
    const share = getShare(deps.db, id);
    const sessionId = share && messageSession(deps.db, share.message_id);
    const platform = share && platforms[share.platform];
    if (!share || sessionId === undefined || !platform) throw new UserError("Bu paylaşım bulunamadı.");
    const files = JSON.parse(share.files_json) as ShareFile[];
    const gone = files.find((f) => !existsSync(f.path));
    if (gone) throw new UserError(`${gone.name} artık yerinde değil. Paylaşımı yeniden hazırlatın.`);
    return { share, sessionId, platform, files };
  }

  /** The other videos of the listing a card's video lies in, to change it for. */
  function shareVideos(id: number): { videos: string[] } {
    const { files } = storedShare(id);
    if (!deps.office || files.length !== 1 || !isVideo(files[0].name)) return { videos: [] };
    const own = path.relative(deps.office.root, files[0].path).replaceAll("\\", "/");
    if (own.startsWith("..") || path.isAbsolute(own)) return { videos: [] }; // came with the chat
    const base = [...listActiveListings(deps.office), ...listCustomers(deps.office)]
      .map((c) => path.relative(deps.office!.root, customerDir(deps.office!, c) ?? deps.office!.root).replaceAll("\\", "/")).find((dir) => dir && own.startsWith(`${dir}/`));
    if (!base) return { videos: [] };
    const videos = listVideos(deps.office).map((v) => v.path).filter((p) => p.startsWith(`${base}/`));
    return { videos: [own, ...videos.filter((p) => p !== own)] };
  }

  function changeShareVideo(id: number, wanted: unknown): ChatState {
    const { share, sessionId } = storedShare(id);
    if (publisher.status()?.state === "running") throw new UserError("Bir paylaşım dolduruluyor. Bitmesini bekleyin.");
    const status = publicationOf(share.publication_id)?.status;
    if (status && status !== "abandoned") throw new UserError("Bu kart açılmış. Önce paylaşıp paylaşmadığınızı işaretleyin.");
    // Only from the list the card itself offers.
    if (!shareVideos(id).videos.includes(String(wanted))) throw new UserError("Bu video bulunamadı.");
    const { full } = findEntry(deps.office!, String(wanted));
    setShareFiles(deps.db, id, JSON.stringify([{ name: path.basename(full), path: full, bytes: statSync(full).size }]));
    return state(sessionId);
  }

  /** "Onayla ve başlat": stores what the user approved, then fills the form or opens the page. */
  async function startShare(id: number, input: Record<string, unknown>): Promise<ChatState & { hasText: boolean }> {
    const { share, sessionId, platform, files } = storedShare(id);
    const field = (key: string) => String(input[key] ?? "").replace(/\r\n/g, "\n").trim();
    const approved = { title: field("title"), text: field("text"), tags: field("tags") };
    const text = fullText(approved);
    if (text.length > MAX_SHARE_CHARS) throw new UserError("Metin çok uzun. Biraz kısaltın.");
    const long = tooLong(platform, approved);
    if (long) throw new UserError(long);
    if (!text && files.length === 0) throw new UserError("Paylaşılacak bir şey yok.");
    if (publisher.status()?.state === "running") throw new UserError("Başka bir paylaşım dolduruluyor. Bitmesini bekleyin.");

    let cover: string | null = null;
    const image = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(input.cover ?? ""));
    if (image) {
      const bytes = Buffer.from(image[1], "base64");
      if (bytes.length > MAX_COVER_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new UserError("Kapak resmi kullanılamadı. Başka bir kare seçin.");
      const dir = path.join(dataDir("data"), "kapaklar");
      mkdirSync(dir, { recursive: true });
      cover = path.join(dir, `kapak-${id}.jpg`);
      writeFileSync(cover, bytes);
    }
    const reserved = await reserve(share, sessionId, platform.label, text, files);
    approveShare(deps.db, id, { ...approved, cover_path: cover });
    addEvent(deps.db, sessionId, "share.approved", { platform: platform.label });

    const ai = input.ai === true && publisher.canUseAi(share.platform, aiKind(share), files.length);
    if (!ai && !fillsFor(share, files.length)) return openShare(id);
    attacher?.clear();
    const started = publisher.start({ platform: share.platform, shareId: id, files: files.map((f) => f.path), cover, caption: text, title: approved.title, body: fullText({ ...approved, title: "" }), kind: aiKind(share), phone: share.phone, ai, ...(platform.form && { form: withListing(formOf(share), listingOf(sessionId)) }) });
    if (!started && reserved !== null && share.opened_at === null) settle(deps.db, reserved, "abandoned");
    if (!started) throw new UserError("Başka bir paylaşım dolduruluyor. Bitmesini bekleyin.");
    void started.then(() => {
      const now = publisher.status();
      if (now?.shareId !== id || now.state !== "ready") return;
      markShareOpened(deps.db, id);
      addEvent(deps.db, sessionId, "share.opened", { platform: platform.label });
    }).catch((error) => log("error", "share.after_fill_failed", { error: String(error) }));
    return { ...state(sessionId), hasText: true };
  }

  /** Opens the chat or page. In a WhatsApp message the files are added too, or else wait on the clipboard for Ctrl+V. */
  async function openShare(id: number): Promise<ChatState & { hasText: boolean }> {
    const { share, sessionId, platform, files } = storedShare(id);
    if (!share.approved_at) throw new UserError("Önce paylaşımı onaylayın.");
    const reserved = await reserve(share, sessionId, platform.label, fullText(share), files);
    const whatsapp = share.platform === "whatsapp";
    const status = isStatus(share);
    const link = status ? { url: pageFor(platform, share.kind).url, hasText: true } : whatsapp ? whatsappLink(platform.url, fullText(share), share.phone) : { url: pageLink(platform, share.kind, fullText(share)), hasText: false };
    try {
      const paths = files.map((f) => f.path);
      const buttons = status ? pageFor(platform, share.kind).buttons : undefined;
      const byName = !status && share.person && !share.phone && searchNames(share.person).length ? share.person : null;
      if (whatsapp && attacher && (byName ? files.length > 0 || fullText(share) : files.length > 0 && (buttons || (!status && fullText(share) && link.hasText)))) {
        await attacher.start({ shareId: id, url: link.url, files: paths, text: fullText(share), hasPhone: Boolean(share.phone), person: byName, status: buttons });
      } else await opener(status ? { url: link.url, text: pathsForDialog(paths) } : { url: link.url, files: whatsapp ? paths : [] });
    } catch (error) {
      // The command line of the error is noise; the link may hold a phone number.
      // The first opening failed, so nothing was published. Later ones say nothing about the first.
      if (reserved !== null && share.opened_at === null) settle(deps.db, reserved, "abandoned");
      log("error", "share.open_failed", { platform: share.platform, code: (error as { code?: unknown }).code });
      throw new UserError(`${platform.label} açılamadı.${whatsapp ? " WhatsApp'ın bu bilgisayarda kurulu olduğundan emin olun." : ""}`);
    }
    markShareOpened(deps.db, id);
    addEvent(deps.db, sessionId, "share.opened", { platform: platform.label });
    return { ...state(sessionId), hasText: link.hasText };
  }

  function shareFile(id: number, index = 0): string {
    const file = storedShare(id).files[index];
    if (!file) throw new UserError("Bu paylaşımda dosya yok.");
    return file.path;
  }

  function shareCover(id: number): string {
    const cover = storedShare(id).share.cover_path;
    if (!cover || !existsSync(cover)) throw new UserError("Bu paylaşımda kapak yok.");
    return cover;
  }

  let fileWork = false;
  /** The approval button or "Geri al" on an answer's list. Each item stands alone; failed ones can be tried again. */
  async function runMoves(messageId: number, action: "apply" | "undo"): Promise<ChatState & { moveErrors: string[] }> {
    if (fileWork) throw new UserError("Önceki dosya işlemi sürüyor. Birkaç saniye sonra yeniden deneyin.");
    fileWork = true;
    try {
      return await doMoves(messageId, action);
    } finally {
      fileWork = false;
    }
  }

  async function doMoves(messageId: number, action: "apply" | "undo"): Promise<ChatState & { moveErrors: string[] }> {
    const { db, office } = deps;
    // An AI may be reading these files right now.
    if (running) throw new UserError(BUSY_TEXT);
    const sessionId = messageSession(db, messageId);
    if (sessionId === undefined || !office || !officeExists(office)) throw new UserError("Dosya listesi ya da ofis klasörü bulunamadı.");
    const all = messageMoves(db, messageId);
    // Undo runs backwards, so items moved into a folder that itself moved find their way.
    const items = action === "apply" ? all.filter((m) => m.status !== "done") : all.filter((m) => m.status === "done").reverse();
    const moved: string[] = [];
    const moveErrors: string[] = [];
    const recycled: string[] = [];
    const changed: string[] = [];
    const duplicated: string[] = [];
    for (const item of items) {
      if (item.operation !== "move") {
        try {
          if (item.operation === "change") {
            const [now_, next] = action === "apply" ? [item.before_text, item.after_text] : [item.after_text, item.before_text];
            writeChange(office, item.from_path, now_ ?? "", next ?? "");
          } else if (item.operation === "copy") {
            // Undoing a copy puts the copy into the Recycle Bin; the original was never touched.
            if (action === "apply") await copyOne(office, { from: item.from_path, to: item.to_path ?? "" });
            else await (deps.recycle ?? recycleInWindows)(copiedItem(office, item.to_path ?? ""));
          } else if (action === "apply") await (deps.recycle ?? recycleInWindows)(deletable(office, item.from_path));
          else if (!(deps.restore ?? restoreFromBin)(restorePlace(office, item.from_path))) {
            moveErrors.push(`${folderLabel(item.from_path)}: Geri Dönüşüm Kutusu'nda bulunamadı`);
            continue;
          }
        } catch (error) {
          moveErrors.push(`${folderLabel(item.from_path)}: ${reason(error)}`);
          if (action === "apply") setMoveStatus(db, item.id, "failed");
          continue;
        }
        setMoveStatus(db, item.id, action === "apply" ? "done" : "undone");
        if (item.operation !== "copy") (item.operation === "change" ? changed : recycled).push(item.from_path);
        else if (action === "apply") duplicated.push(`${item.from_path} -> ${item.to_path}`);
        continue;
      }
      if (item.to_path === null) continue;
      const pair = action === "apply" ? { from: item.from_path, to: item.to_path } : { from: item.to_path, to: item.from_path };
      try {
        moveOne(office, pair, action === "undo");
      } catch (error) {
        moveErrors.push(`${folderLabel(pair.from)}: ${reason(error)}`);
        if (action === "apply") setMoveStatus(db, item.id, "failed");
        continue;
      }
      setMoveStatus(db, item.id, action === "apply" ? "done" : "undone");
      moved.push(`${pair.from} -> ${pair.to}`);
      const [from, to] = [fromCustomers(office, pair.from), fromCustomers(office, pair.to)];
      followCustomer(db, from, to);
      const names = listingNames();
      if (names[from]) {
        const { [from]: name, ...others } = names;
        setSetting(db, NAMES_KEY, { ...others, [to]: name });
      }
    }
    if (moved.length || duplicated.length) syncStatus(db, listActiveListings(office));
    if (moved.length) addEvent(db, sessionId, action === "apply" ? "files.moved" : "files.move_undone", { moves: moved });
    if (duplicated.length) addEvent(db, sessionId, "files.duplicated", { paths: duplicated });
    if (recycled.length) addEvent(db, sessionId, action === "apply" ? "files.recycled" : "files.restored", { paths: recycled });
    if (changed.length) addEvent(db, sessionId, action === "apply" ? "files.changed" : "files.change_undone", { paths: changed });
    if (moveErrors.length) log("warn", "files.move_failed", { action, count: moveErrors.length });
    return { ...state(sessionId), moveErrors };
  }

  function saveFiles(session: Session, text: string): { content: string; files: WrittenFile[] } {
    const { files, rest } = parseFileBlocks(text);
    if (files.length === 0 || !deps.office || !officeExists(deps.office)) return { content: text, files: [] };
    try {
      // A listing that was sold or moved is no longer active: save to the general folder instead.
      const target = session.customer && customerDir(deps.office, session.customer) ? session.customer : null;
      const written = writeOutputs(deps.office, target, files);
      addEvent(deps.db, session.id, "files.written", { paths: written.map((f) => f.path) });
      return { content: rest || FILES_SAVED_TEXT, files: written };
    } catch (error) {
      log("error", "files.write_failed", { error: String(error), customer: session.customer });
      return { content: `${text}\n\n${FILE_SAVE_FAILED_TEXT}`, files: [] };
    }
  }

  /** Takes the hidden state out of the answer; saves it only if valid, else keeps the last valid one. */
  function keepState(session: Session, text: string, provider: string): string {
    const { rest, state: next, invalid } = extractState(text, config.history.stateMaxChars);
    if (next) setSessionState(deps.db, session.id, next);
    else if (invalid) {
      addEvent(deps.db, session.id, "state.invalid", { provider });
      log("warn", "state.invalid", { provider, session: session.id });
    }
    return rest;
  }

  /** When the used-up AI comes back: from its error text, or by asking the CLI. */
  async function resetTime(providerId: string, errorText_: string): Promise<string | null> {
    const parsed = parseResetTime(errorText_, now());
    if (parsed) return parsed;
    try {
      return (await deps.quotaResetAt?.(providerId)) ?? null;
    } catch {
      return null;
    }
  }

  async function ask(session: Session, text: string, history: Message[], attachments: Attachment[], addUser: boolean): Promise<void> {
    const controller = new AbortController();
    const current = { controller, sessionId: session.id, activity: null as string | null };
    running = current;
    const { db } = deps;
    try {
      if (addUser) {
        addMessage(db, session.id, {
          role: "user", content: text, status: "done",
          attachments_json: attachments.length ? JSON.stringify(attachments.map(({ id, name, size }) => ({ id, name, size }))) : null,
        });
      }
      const sharing = config.routing.sharing && isSharing(text, history) ? config.routing.sharing : undefined;
      const tier = sharing ? "share" : tierFor(text, config.routing, { attachments: attachments.length, customer: session.customer });
      const statuses = getProviderStatuses(db);
      const { candidates, exhausted } = planCandidates(
        config, selection(), tier, statuses, (id) => deps.providerFor(id).isAvailable(), now(),
      );
      const limits = sharing ?? config.routing.handover;
      const full = (id: string) => (busyUntil.get(id) ?? 0) > now().getTime();
      if (limits && selection().mode === "auto") {
        // One that cannot see the files is asked last, unless it is sharing work.
        const rank = ({ provider: id }: { provider: string }) => (!sharing && config.providers[id]?.uploadsOnly ? 2 : Number(full(id)));
        candidates.sort((a, b) => rank(a) - rank(b)); // stable: the config order stays otherwise
      }
      if (candidates.length === 0) {
        if (exhausted.length > 0) queue(session, statuses);
        else addMessage(db, session.id, { role: "assistant", content: errorText("not_installed", "Yapay zeka"), status: "failed" });
        return;
      }

      const office = deps.office;
      const context: RunContext | undefined = office && officeExists(office)
        ? { cwd: office.root, readable: [uploadsDir(session.id)], denyRead: office.denyRead }
        : undefined;
      const recent = history.slice(-4).map((m) => m.content);
      const wantsAreas = aboutAreas(text, ...recent);
      const role = deps.role.replaceAll("{officeRoot}", office?.root ?? "emlak-ofisim");
      const lastAnswer = history.findLast((m) => m.role === "assistant" && m.status === "done");
      let switched = false;
      // Counted here, shown under the answer by the app; the AI only writes the words around it.
      const range = attachments.length ? null : reportRequest(text, localDay(now()));
      const report = range && reportMarkdown(buildReport(db, listingOf(session.id) ?? null, range, (p) => platforms[p]?.label ?? p));

      for (const [index, candidate] of candidates.entries()) {
        const provider = deps.providerFor(candidate.provider);
        const { choice } = candidate;
        const model = provider.modelId(choice);
        const answer = addMessage(db, session.id, {
          role: "assistant", content: "", status: "running", provider: provider.id, model, effort: choice.effort,
        });
        addEvent(db, session.id, "chat.requested", { provider: provider.id, model, effort: choice.effort, tier, retry: !addUser });

        const dir = office && session.customer ? customerDir(office, session.customer) : null;
        const rules = config.providers[provider.id];
        const areas = (office?.areas ?? []).filter((a) => !rules?.areas || rules.areas.includes(a.id));
        const hidden = (office?.areas ?? []).filter((a) => !areas.includes(a)).map((a) => a.root);
        const named = wantsAreas && !provider.readsFiles && office ? namedFiles(areas, [text, ...recent].join("\n"), office.inlineTextMaxChars) : null;
        const images = provider.readsFiles && !rules?.images ? [] : [...picturesFor(rules?.images, text, attachments, dir), ...(named?.pictures ?? [])].slice(0, rules?.images?.max ?? 0);
        // Built again for each AI: the event summary may have grown, and not all of them see the same files.
        const handover = switched || Boolean(lastAnswer?.provider && lastAnswer.provider !== provider.id);
        const memory = [
          stateForPrompt(getSessionState<ConversationState>(db, session.id)),
          eventSummary(sessionEvents(db, session.id, SUMMARY_EVENTS, config.history.eventSummaryMax), labelOf, office?.root),
          handover ? HANDOVER : "",
          sharing && agentPhone() ? `Danışmanın kendi telefonu: ${agentPhone()}. Sosyal medya ve ilan metinlerinin sonuna iletişim için bunu yaz (danışman istemediyse yazma).` : "",
          report ? `Uygulamanın kayıtlarından çıkan rapor:\n${report}\n\nUygulama bu raporu cevabının altına kendisi ekler. Sen en çok üç cümlelik sade bir özet yaz: tabloyu tekrarlama, rakam yazma, kayıtta olmayan bir şey ekleme. "Kayıt bulunamadı" yazıyorsa yalnızca bunu söyle. Dosya oluşturma.` : "",
        ].filter(Boolean).join("\n\n");
        const prompt = buildPrompt(role, history, text, config.history,
          officeContext({ office, customer: session.customer, attachments, readsFiles: provider.readsFiles, uploadsOnly: rules?.uploadsOnly, images, labelOf: listingText, inline: Boolean(sharing), details: session.customer ? getListing(db, session.customer) : undefined, areas: wantsAreas ? areas : [], areaTexts: named?.texts }), memory);
        const note = config.providers[provider.id]?.note;

        current.activity = progressText({ phase: "starting" }, provider.label);
        const backup = candidates[index + 1];
        // Sharing goes to anyone; other work only to an AI that can see the same files.
        const takesOver = backup && limits && (sharing || !config.providers[backup.provider]?.uploadsOnly);
        // No hurry when the only other one was full a moment ago.
        const quick = takesOver && (sharing || !full(backup.provider)) ? limits : undefined;
        const sees: RunContext | undefined = context && {
          ...context, ...(rules?.uploadsOnly ? { cwd: uploadsDir(session.id) } : {}),
          areas: areas.map(({ name, root }) => ({ name, root })),
          denyRead: [...context.denyRead, ...hidden, ...(rules?.uploadsOnly && office ? [office.root] : [])], images, quick,
        };
        const result = await provider.run(note ? `${prompt}\n\n(${note})` : prompt, choice, controller.signal, sees, (p) => {
          current.activity = progressText(p, provider.label);
        });
        const reply = provider.parseOutput(result);
        let kind = provider.classifyError(result, reply);
        if ((kind === "unknown" || kind === "no_answer") && !(await isOnline())) kind = "network";
        const details = { durationMs: result.ms, usage: reply.usage };

        if (kind === null) {
          const visible = plainFileLinks(keepState(session, reply.text, provider.id));
          const saved = saveFiles(session, proposeShares(session, answer.id, proposeFileWork(session, answer.id, provider.id, makeFolders(session, manageListings(session, answer.id, provider.id, makeVideo(session, visible))))));
          finishMessage(db, answer.id, "done", [saved.content || FILES_SAVED_TEXT, report].filter(Boolean).join("\n\n"), { ...details, files: saved.files });
          setProviderStatus(db, provider.id, "ready");
          addEvent(db, session.id, "chat.answered", { provider: provider.id, ms: result.ms, usage: reply.usage, files: saved.files.length });
          return;
        }

        log(kind === "cancelled" ? "info" : "error", "provider.failed", {
          provider: provider.id, model, kind, exitCode: result.exitCode, ms: result.ms,
          spawnError: result.spawnError, error: reply.errorMessage, denied: reply.deniedActions,
          stderr: result.stderr.slice(-4000), // What was in the files it read (codex prints it) stays out of the log and the support file.
          stdoutTail: result.stdout.replace(/"result":\{"content":.*/g, '"result":"…"').slice(-2000),
        });

        if (kind === "quota") {
          // Only a quota error marks an AI as used up (PROMPT.md 4.2). A chat answer has no side
          // effects until it succeeds (files are written only then), so the next AI can safely take
          // the same question; the event summary tells it what earlier answers already saved.
          const resetsAt = await resetTime(provider.id, `${reply.errorMessage ?? ""}\n${result.stderr}\n${result.stdout.slice(-2000)}`);
          setProviderStatus(db, provider.id, "quota_exhausted", resetsAt, reply.errorMessage ?? result.stderr.slice(-500));
          const next = controller.signal.aborted ? undefined : candidates[index + 1];
          updateMessage(db, answer.id, {
            role: "notice", status: "done", error_kind: "quota",
            content: quotaNotice(provider.label, resetsAt, next ? labelOf(next.provider) : null, now()),
          });
          addEvent(db, session.id, "provider.switched", { from: provider.id, to: next?.provider ?? null, resetsAt });
          if (next) {
            switched = true;
            continue;
          }
          if (!controller.signal.aborted) queue(session, getProviderStatuses(db));
          return;
        }

        // Its servers stayed full through every try: the next AI takes this one message. The AI is
        // not marked as used up, so the next message starts with it again.
        if (limits && result.overloaded) busyUntil.set(provider.id, now().getTime() + limits.busyMinutes * 60_000);
        if (result.overloaded && kind === "rate_limit" && backup) {
          updateMessage(db, answer.id, {
            role: "notice", status: "done", error_kind: "rate_limit", content: (result.slow ? slowSwitchText : busySwitchText)(provider.label, labelOf(backup.provider)),
          });
          addEvent(db, session.id, "provider.switched", { from: provider.id, to: backup.provider, reason: "busy" });
          switched = true;
          continue;
        }

        // The work goes on with whoever can do it, whatever stopped this one.
        if (takesOver && !["cancelled", "network"].includes(kind) && !controller.signal.aborted) {
          if (kind === "login_required") setProviderStatus(db, provider.id, "login_required", null, reply.errorMessage ?? null);
          updateMessage(db, answer.id, { role: "notice", status: "done", error_kind: kind, content: (kind === "login_required" ? loginSwitchText : failedSwitchText)(provider.label, labelOf(backup.provider)) });
          addEvent(db, session.id, "provider.switched", { from: provider.id, to: backup.provider, reason: "busy" });
          switched = true;
          continue;
        }

        // Login, network, rate limit, timeout...: the AI is not used up; say so plainly and stop.
        if (kind === "login_required") setProviderStatus(db, provider.id, "login_required", null, reply.errorMessage ?? null);
        finishMessage(db, answer.id, kind === "cancelled" ? "cancelled" : "failed",
          errorText(kind, provider.label), { ...details, errorKind: kind });
        addEvent(db, session.id, `chat.${kind === "cancelled" ? "cancelled" : "failed"}`, { provider: provider.id, kind });
        return;
      }
    } finally {
      running = null;
    }
  }

  /** Every AI is used up: the question is kept as a waiting request (PROMPT.md 4.2). */
  function queue(session: Session, statuses: ReturnType<typeof getProviderStatuses>): void {
    const reset = earliestReset(statuses.filter((s) => isExhausted(s, now(), config.switching.unknownResetRetryMinutes)));
    addMessage(deps.db, session.id, { role: "assistant", content: allExhaustedText(reset ? readableTime(reset, now()) : null), status: "queued" });
    addEvent(deps.db, session.id, "chat.queued", { resetsAt: reset });
    log("warn", "chat.queued", { session: session.id, resetsAt: reset });
  }

  function writableChat(sessionId?: number): Session {
    if (running) throw new UserError(BUSY_TEXT);
    return open(sessionId);
  }

  function resolveAttachments(sessionId: number, ids: unknown): Attachment[] {
    if (!Array.isArray(ids) || ids.length === 0) return [];
    if (ids.length > MAX_ATTACHMENTS) throw new UserError(UNKNOWN_UPLOAD_TEXT);
    return ids.map((id) => {
      const found = typeof id === "string" ? findUpload(sessionId, id) : null;
      if (!found) throw new UserError(UNKNOWN_UPLOAD_TEXT);
      return found;
    });
  }

  async function send(rawText: string, sessionId?: number, attachmentIds: unknown = []): Promise<ChatState> {
    const text = rawText.trim();
    if (!text) throw new UserError(EMPTY_TEXT);
    if (text.length > MAX_MESSAGE_CHARS) throw new UserError(TOO_LONG_TEXT);
    const session = writableChat(sessionId);
    const attachments = resolveAttachments(session.id, attachmentIds);
    await ask(session, text, sessionMessages(deps.db, session.id), attachments, true);
    // Only after `running` is cleared, so the answer does not report itself as still busy.
    return state(session.id);
  }

  /** Asks the last question again. The earlier answer stays; a waiting request becomes a plain note. */
  async function retry(sessionId?: number): Promise<ChatState> {
    const session = writableChat(sessionId);
    const messages = sessionMessages(deps.db, session.id);
    const lastUser = messages.findLastIndex((m) => m.role === "user");
    if (lastUser < 0) throw new UserError(NOTHING_TO_RETRY_TEXT);
    for (const m of messages.slice(lastUser + 1).filter((m) => m.status === "queued")) {
      updateMessage(deps.db, m.id, { role: "notice", status: "done" });
    }
    const ids = (JSON.parse(messages[lastUser].attachments_json ?? "[]") as { id: string }[]).map((a) => a.id);
    const attachments = ids.flatMap((id) => findUpload(session.id, id) ?? []);
    await ask(session, messages[lastUser].content, messages.slice(0, lastUser), attachments, false);
    return state(session.id);
  }

  /** Polled every second while an answer is prepared, so it stays much smaller than state(). */
  function activity(): { busy: boolean; activity: string | null } {
    return { busy: running !== null, activity: running?.activity ?? null };
  }

  /** Something would be lost if the app stopped now; an update waits for it (scripts/launch.mjs). */
  const isBusy = () => running !== null || publishStatus()?.state === "running" || publisher.isOpen() || videoMaker.status()?.state === "running";

  function stop(): boolean {
    if (!running) return false;
    running.controller.abort();
    return true;
  }

  return { state, newChat, chooseCustomer, officeInfo, nameListing, setAgentPhone, keepUploads, send, retry, runMoves, startShare, openShare, settleShare, shareVideos, changeShareVideo, shareFile, shareCover, publishStatus, dailyChrome, setDailyChrome, chromeGuide, offerChrome, needShareWindowClosed, videoInfo, startVideo, cancelVideo, stop, activity, isBusy, selection, setSelection };
}

export type ChatService = ReturnType<typeof createChatService>;

// One service per server process, kept across Next's hot reloads.
const holder = globalThis as unknown as { emlakChat?: ChatService };

export function getChat(): ChatService {
  if (!holder.emlakChat) {
    const config = loadConfig();
    const db = getDb();
    const stale = failStaleRunning(db);
    if (stale > 0) log("warn", "chat.stale_running_failed", { count: stale });
    holder.emlakChat = createChatService({
      db,
      role: loadRole(),
      config,
      providerFor: (id) => providerFor(config, id),
      loadCatalog: () => catalog(config),
      office: loadOffice(),
      quotaResetAt: (id) => (id === "agy" ? agyResetTime() : Promise.resolve(null)),
    });
  }
  return holder.emlakChat;
}
