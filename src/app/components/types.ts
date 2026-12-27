// What the API returns, as the screens use it.

export interface Message {
  id: number;
  role: "user" | "assistant" | "notice";
  content: string;
  status: "queued" | "running" | "done" | "cancelled" | "failed";
  provider: string | null;
  model: string | null;
  effort: string | null;
  created_at: string;
  duration_ms: number | null;
  usage_json: string | null;
  error_kind: string | null;
  finished_at: string | null;
  attachments_json: string | null;
  files_json: string | null;
}

export interface AttachmentInfo {
  id: string;
  name: string;
  size: number;
}

export interface WrittenFile {
  name: string;
  path: string;
  bytes: number;
}

/** One line of a file list under an answer; paths start at the office folder, "Masaüstü" or "İndirilenler". */
export interface FileMove {
  operation: "move" | "copy" | "recycle" | "change";
  note: string | null;
  before_text: string | null;
  after_text: string | null;
  id: number;
  message_id: number;
  from_path: string;
  to_path: string | null;
  status: "proposed" | "done" | "undone" | "failed";
}

/** A prepared share; opening it never sends anything. */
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
  /** The app fills the form in Chrome itself; otherwise it opens the page and the user pastes. */
  fills: boolean;
  approved_at: string | null;
  opened_at: string | null;
  /** An AI can prepare it in the browser. */
  ai: boolean;
  /** What became of it; null for messages to a person and before it was opened. */
  publication: { status: "awaiting_user" | "published" | "unknown" | "abandoned"; day: string } | null;
  /** A post about a listing without its verified page in the text. */
  needs_link: boolean;
  /** Single values to copy into the page, when the app does not fill it in. */
  fields: [label: string, value: string][];
}

/** The form being filled in Chrome or the WhatsApp message being prepared, or the last one. */
export interface PublishStatus {
  shareId: number;
  state: "running" | "ready" | "stopped";
  text: string;
  steps: string[];
}

/** The video being made, or the last one. */
export interface VideoStatus {
  id: number;
  state: "running" | "done" | "failed" | "cancelled";
  percent: number;
  text: string;
}

export const fullText = (s: { title: string; text: string; tags: string }) =>
  [s.title, s.text, s.tags].map((p) => p.trim()).filter(Boolean).join("\n\n");

export function parseList<T>(json: string | null): T[] {
  try {
    return json ? (JSON.parse(json) as T[]) : [];
  } catch {
    return [];
  }
}

export interface ListingDetails {
  location: string | null;
  price: number | null;
  gross_m2: number | null;
  net_m2: number | null;
  rooms: string | null;
  deal_type: "sale" | "rent" | null;
  url: string | null;
}

export interface OfficeInfo {
  /** The adviser's own number for public texts; empty until given in Ayarlar. */
  phone: string;
  root: string;
  exists: boolean;
  customersDir: string;
  customers: string[];
  /** Active listings as paths from MÜŞTERİLER; "../" when their folder is beside it. */
  listings: string[];
  /** Per listing: its name and its owner, null where unknown. */
  labels: Record<string, { title: string | null; owner: string | null }>;
  /** Per listing: what the user filled in under "İlan bilgileri". */
  details: Record<string, ListingDetails>;
}

const TITLE_MAX = 32;
/** "REYHAN ÇELİK" as "Reyhan Çelik". */
const nameCase = (s: string) =>
  s.toLocaleLowerCase("tr-TR").replace(/(^|[\s-])(\p{L})/gu, (_, gap: string, c: string) => gap + c.toLocaleUpperCase("tr-TR"));

/** "Urla Taş Ev (Reyhan Çelik)"; a long listing name is cut, the owner never is. Customers as they are. */
export function folderName(path: string, office: OfficeInfo | null, max = TITLE_MAX): string {
  const last = path.split("/").at(-1) ?? path;
  const label = office?.labels[path];
  if (!label) return last;
  const owner = label.owner && nameCase(label.owner);
  if (!label.title) return `${owner ?? last} (ilan adı yok)`;
  const title = label.title.length > max ? `${label.title.slice(0, max - 1).trimEnd()}…` : label.title;
  return owner ? `${title} (${owner})` : title;
}

/** The path from the office folder itself: "MÜŞTERİLER/X", or "İLANLAR/..." for one beside it. */
export const officePath = (folder: string, office: OfficeInfo) =>
  folder.startsWith("../") ? folder.slice(3) : `${office.customersDir}/${folder}`;

export interface SessionSummary {
  id: number;
  day: string;
  /** The topic on the chat's first day, the date it was started after that. */
  title: string | null;
  topic: string | null;
  customer: string | null;
  updated_at: string;
  message_count: number;
}

/** "auto" follows the config order and light/strong rules; "manual" starts with the user's pick. */
export type Selection =
  | { mode: "auto" }
  | { mode: "manual"; provider: string; model: string; effort: string };

export interface ProviderInfo {
  id: string;
  label: string;
  exhausted: boolean;
  resetsAt: string | null;
  note: string | null;
}

export interface ChatState {
  sessionId: number;
  day: string;
  today: string;
  title: string | null;
  topic: string | null;
  customer: string | null;
  selection: Selection;
  providers: ProviderInfo[];
  busy: boolean;
  runningSessionId: number | null;
  activity: string | null;
  messages: Message[];
  moves: FileMove[];
  shares: ShareCard[];
  publish: PublishStatus | null;
  video: VideoStatus | null;
  sessions: SessionSummary[];
}

export interface ModelOption {
  id: string;
  label: string;
  description?: string;
  efforts: string[];
  defaultEffort: string;
}

export interface ProviderCatalog {
  id: string;
  label: string;
  cli: string;
  installed: boolean;
  models: ModelOption[];
}

export const EFFORT_LABEL: Record<string, string> = {
  minimal: "En az",
  low: "Düşük",
  medium: "Orta",
  high: "Yüksek",
  xhigh: "Çok yüksek",
  max: "En yüksek",
};

export const effortLabel = (e: string | null | undefined) => (e ? EFFORT_LABEL[e] ?? e : "–");

export const PROVIDER_LABEL: Record<string, string> = { agy: "Gemini", codex: "ChatGPT", grok: "Grok" };

/** One letter per AI for avatars. Grok is "Q" so it is not confused with Gemini's "G". */
export const PROVIDER_MARK: Record<string, string> = { agy: "G", codex: "C", grok: "Q" };
export const markFor = (id: string | null | undefined, label = "?") => (id && PROVIDER_MARK[id]) || label.slice(0, 1);

export const CLI_NAME: Record<string, string> = {
  agy: "Antigravity CLI (agy)",
  codex: "Codex CLI (codex)",
  grok: "Grok Build (grok)",
};

/** The AI that answers now: the running answer's, the manual pick, or the first with allowance left. */
export function activeProvider(state: ChatState | null): string | null {
  if (!state) return null;
  const running = state.messages.findLast((m) => m.role === "assistant" && m.status === "running");
  if (running?.provider) return running.provider;
  const sel = state.selection;
  if (sel.mode === "manual" && !state.providers.find((p) => p.id === sel.provider)?.exhausted) return sel.provider;
  return state.providers.find((p) => !p.exhausted)?.id ?? null;
}
