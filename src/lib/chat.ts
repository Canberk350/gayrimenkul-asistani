import { lookup } from "node:dns/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config";
import { loadConfig, loadRole } from "./config";
import { getDb, type Db } from "./db";
import {
  addEvent, addMessage, createChat, currentChat, failStaleRunning, finishMessage, getSession, getSetting,
  isWritable, listSessions, localDay, sessionMessages, setCustomer, setSetting,
  type Message, type Session, type SessionSummary,
} from "./db/queries";
import { log } from "./log";
import {
  BUSY_TEXT, EMPTY_TEXT, FILES_SAVED_TEXT, FILE_SAVE_FAILED_TEXT, NOTHING_TO_RETRY_TEXT, READ_ONLY_TEXT,
  TOO_LONG_TEXT, UNKNOWN_CUSTOMER_TEXT, UNKNOWN_UPLOAD_TEXT, UNKNOWN_MODEL_TEXT, errorText,
} from "./messages-tr";
import { catalog, defaultSelection, validSelection, type ProviderCatalog, type Selection } from "./models";
import {
  customerDir, folderTree, listCustomers, loadOffice, officeExists, parseFileBlocks, readTextFiles, writeOutputs,
  type OfficeConfig, type WrittenFile,
} from "./office";
import { providerFor } from "./providers";
import type { Provider, RunContext } from "./providers/types";
import { findUpload, uploadsDir, type Attachment } from "./uploads";

export const MAX_MESSAGE_CHARS = 20_000;
export const MAX_ATTACHMENTS = 20;

/** An error whose message is safe to show the user as it is. */
export class UserError extends Error {}

export interface ChatState {
  sessionId: number;
  day: string;
  /** Chats from days before this are read-only. */
  today: string;
  title: string | null;
  customer: string | null;
  writable: boolean;
  selection: Selection;
  busy: boolean;
  runningSessionId: number | null;
  messages: Message[];
  sessions: SessionSummary[];
}

export interface ChatDeps {
  db: Db;
  role: string;
  history: AppConfig["history"];
  providerFor: (id: string) => Provider;
  defaultSelection: Selection;
  loadCatalog: () => Promise<ProviderCatalog[]>;
  /** The office folder; without it the AIs work without files (tests, or the folder is missing). */
  office?: OfficeConfig;
  isOnline?: () => Promise<boolean>;
}

const SELECTION_KEY = "selection";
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

/** Role + office context + recent conversation + the new message. CLI intermediate output is never sent back. */
export function buildPrompt(
  role: string, history: Message[], text: string, limits: AppConfig["history"], context = "",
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
  if (lines.length > 0) parts.push(`Bu sohbetin son kısmı:\n${lines.join("\n\n")}`);
  parts.push(`Danışmanın yeni mesajı:\n${text}`);
  return parts.join("\n\n---\n\n");
}

interface ContextInput {
  office?: OfficeConfig;
  customer: string | null;
  attachments: Attachment[];
  readsFiles: boolean;
}

/** What the AI is told about the office folder, this chat's customer and the uploads. */
export function officeContext({ office, customer, attachments, readsFiles }: ContextInput): string {
  const parts: string[] = [];
  if (!office || !officeExists(office)) {
    parts.push(`Ofis klasörü bu bilgisayarda bulunamadı${office ? ` (${office.root})` : ""}. Dosyalara bakamazsın; yalnızca mesajlardaki bilgilerle çalış.`);
  } else {
    const dir = customer ? customerDir(office, customer) : null;
    if (dir) {
      parts.push(`Bu sohbet **${customer}** müşterisiyle ilgili. Müşterinin klasörü: ${dir}\nHazırladığın dosyalar bu müşterinin \`${office.outputDir}/<tarih saat>/\` klasörüne kaydedilir.`);
      parts.push(`Müşteri klasörünün içeriği:\n${folderTree(dir, office.treeMaxEntries)}`);
    } else {
      parts.push(`Bu sohbet belirli bir müşteriye bağlı değil. Hazırladığın dosyalar ofisin \`${office.outputDir}/<tarih saat>/\` klasörüne kaydedilir.\nMüşteriler: ${listCustomers(office).join(", ") || "(yok)"}`);
      parts.push(`Ofis klasörünün içeriği:\n${folderTree(office.root, office.treeMaxEntries)}`);
    }
    if (!readsFiles) {
      // codex cannot open files in this setup: give it the text files it would have read.
      const texts = dir ? readTextFiles(dir, office.inlineTextMaxChars) : [];
      if (texts.length > 0) {
        parts.push(`Bu yapay zeka dosya açamadığı için müşterinin metin dosyaları aşağıda (görsel ve PDF'ler yok):\n${texts
          .map((t) => `### ${path.relative(office.root, t.path)}\n${t.text}`).join("\n\n")}`);
      } else {
        parts.push("Bu yapay zeka dosya açamaz; yalnızca yukarıdaki dosya adlarını görebilir.");
      }
    }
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
  return parts.join("\n\n");
}

export function createChatService(deps: ChatDeps) {
  const isOnline = deps.isOnline ?? defaultIsOnline;
  let running: { controller: AbortController; sessionId: number } | null = null;

  function selection(): Selection {
    return getSetting<Selection>(deps.db, SELECTION_KEY) ?? deps.defaultSelection;
  }

  async function setSelection(next: Partial<Selection>): Promise<Selection> {
    const list = await deps.loadCatalog();
    if (!validSelection(list, next)) throw new UserError(UNKNOWN_MODEL_TEXT);
    const clean: Selection = { provider: next.provider, model: next.model, effort: next.effort };
    setSetting(deps.db, SELECTION_KEY, clean);
    addEvent(deps.db, null, "selection.changed", clean);
    return clean;
  }

  function open(sessionId?: number): Session {
    return (sessionId !== undefined && getSession(deps.db, sessionId)) || currentChat(deps.db);
  }

  /** The given chat (past days are read-only), or today's latest. */
  function state(sessionId?: number): ChatState {
    const session = open(sessionId);
    return {
      sessionId: session.id,
      day: session.day,
      today: localDay(),
      title: session.title,
      customer: session.customer,
      writable: isWritable(session),
      selection: selection(),
      busy: running !== null,
      runningSessionId: running?.sessionId ?? null,
      messages: sessionMessages(deps.db, session.id),
      sessions: listSessions(deps.db, session.id),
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

  /** Ties a chat to a customer folder (null = general). Only existing folders are accepted. */
  function chooseCustomer(sessionId: number, customer: string | null): ChatState {
    const session = getSession(deps.db, sessionId);
    if (!session || !isWritable(session)) throw new UserError(READ_ONLY_TEXT);
    if (customer !== null && !(deps.office && customerDir(deps.office, customer))) throw new UserError(UNKNOWN_CUSTOMER_TEXT);
    setCustomer(deps.db, sessionId, customer);
    addEvent(deps.db, sessionId, "chat.customer", { customer });
    return state(sessionId);
  }

  function saveFiles(session: Session, text: string): { content: string; files: WrittenFile[] } {
    const { files, rest } = parseFileBlocks(text);
    if (files.length === 0 || !deps.office || !officeExists(deps.office)) return { content: text, files: [] };
    try {
      const written = writeOutputs(deps.office, session.customer, files);
      addEvent(deps.db, session.id, "files.written", { paths: written.map((f) => f.path) });
      return { content: rest || FILES_SAVED_TEXT, files: written };
    } catch (error) {
      log("error", "files.write_failed", { error: String(error), customer: session.customer });
      return { content: `${text}\n\n${FILE_SAVE_FAILED_TEXT}`, files: [] };
    }
  }

  async function ask(session: Session, text: string, history: Message[], attachments: Attachment[], addUser: boolean): Promise<void> {
    const controller = new AbortController();
    running = { controller, sessionId: session.id };
    const { db } = deps;
    try {
      const choice = selection();
      const provider = deps.providerFor(choice.provider);
      const model = provider.modelId(choice);
      if (addUser) {
        addMessage(db, session.id, {
          role: "user", content: text, status: "done",
          attachments_json: attachments.length ? JSON.stringify(attachments.map(({ id, name, size }) => ({ id, name, size }))) : null,
        });
      }
      const answer = addMessage(db, session.id, {
        role: "assistant", content: "", status: "running", provider: provider.id, model, effort: choice.effort,
      });
      addEvent(db, session.id, "chat.requested", { provider: provider.id, model, effort: choice.effort, retry: !addUser });

      const office = deps.office;
      const context: RunContext | undefined = office && officeExists(office)
        ? { cwd: office.root, readable: [uploadsDir(session.id)], denyRead: office.denyRead }
        : undefined;
      const role = deps.role.replaceAll("{officeRoot}", office?.root ?? "emlak-ofisim");
      const prompt = buildPrompt(role, history, text, deps.history,
        officeContext({ office, customer: session.customer, attachments, readsFiles: provider.readsFiles }));
      const result = await provider.run(prompt, choice, controller.signal, context);
      const reply = provider.parseOutput(result);
      let kind = provider.classifyError(result, reply);
      if ((kind === "unknown" || kind === "no_answer") && !(await isOnline())) kind = "network";

      const details = { durationMs: result.ms, usage: reply.usage };
      if (kind === null) {
        const saved = saveFiles(session, reply.text);
        finishMessage(db, answer.id, "done", saved.content, { ...details, files: saved.files });
        addEvent(db, session.id, "chat.answered", { provider: provider.id, ms: result.ms, usage: reply.usage, files: saved.files.length });
      } else {
        finishMessage(db, answer.id, kind === "cancelled" ? "cancelled" : "failed",
          errorText(kind, provider.label), { ...details, errorKind: kind });
        addEvent(db, session.id, `chat.${kind === "cancelled" ? "cancelled" : "failed"}`, { provider: provider.id, kind });
        log(kind === "cancelled" ? "info" : "error", "provider.failed", {
          provider: provider.id, model, kind, exitCode: result.exitCode, ms: result.ms,
          spawnError: result.spawnError, error: reply.errorMessage, denied: reply.deniedActions,
          stderr: result.stderr.slice(-4000), stdoutTail: result.stdout.slice(-2000),
        });
      }
    } finally {
      running = null;
    }
  }

  function writableChat(sessionId?: number): Session {
    if (running) throw new UserError(BUSY_TEXT);
    const session = open(sessionId);
    if (!isWritable(session)) throw new UserError(READ_ONLY_TEXT);
    return session;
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

  /** Asks the last question again, with the model now selected. The earlier answer stays. */
  async function retry(sessionId?: number): Promise<ChatState> {
    const session = writableChat(sessionId);
    const messages = sessionMessages(deps.db, session.id);
    const lastUser = messages.findLastIndex((m) => m.role === "user");
    if (lastUser < 0) throw new UserError(NOTHING_TO_RETRY_TEXT);
    const ids = (JSON.parse(messages[lastUser].attachments_json ?? "[]") as { id: string }[]).map((a) => a.id);
    const attachments = ids.flatMap((id) => findUpload(session.id, id) ?? []);
    await ask(session, messages[lastUser].content, messages.slice(0, lastUser), attachments, false);
    return state(session.id);
  }

  function stop(): boolean {
    if (!running) return false;
    running.controller.abort();
    return true;
  }

  return { state, newChat, chooseCustomer, send, retry, stop, selection, setSelection };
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
      history: config.history,
      providerFor: (id) => providerFor(config, id),
      defaultSelection: defaultSelection(config),
      loadCatalog: () => catalog(config),
      office: loadOffice(),
    });
  }
  return holder.emlakChat;
}
