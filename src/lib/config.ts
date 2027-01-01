import { readFileSync } from "node:fs";
import path from "node:path";
import type { AreaId } from "./areas";
import { projectRoot } from "./paths";

// Order, model names and CLI parameters live in config/, not in code (PROMPT.md 4.1).

/**
 * When to stop a stuck run and send the same question again. Measured: agy answers a 503 "No
 * capacity available" by waiting silently, 4 to 60 seconds before each new try. Asking again at once
 * is faster (Canberk's choice: 5 s, 10 tries in a row, then the next AI takes this message).
 */
export interface StallConfig {
  /** Restart if nothing useful came this long after the CLI reported a server error. */
  waitingMs: number;
  /** The same once it has read files in this try: the CLI's own retry keeps that work, a restart does not. */
  workedWaitingMs?: number;
  /** Restart once if the CLI said nothing at all for this long. */
  silentMs: number;
  /** In a row: a run that got some work done before the error starts the count again. */
  maxRestarts: number;
}

export interface ProviderConfig {
  label: string;
  command: string;
  /** Models used in automatic mode: light for short messages, strong for files and long work, share for sharing. */
  tiers: Record<"light" | "strong", TierModel> & { share?: TierModel };
  /** Told to this AI only, e.g. that it can search the web. */
  note?: string;
  /** False: shares it prepared are not filled in by the app in Chrome; the user pastes them. */
  fillsForms?: boolean;
  /** Which of Desktop and Downloads this AI may see (src/lib/areas.ts); left out: both. */
  areas?: AreaId[];
  /** False: its lists for moving, deleting and changing files are thrown away, not shown. */
  proposesFileWork?: boolean;
  /** For one question, restarts included. */
  timeoutMs: number;
  /** Only for CLIs that report progress as they go. */
  stall?: StallConfig;
  /** {model}, {effort} and {dir} (the CLI's own working folder) are filled in. */
  args: string[];
  /** Files written next to the run (not into the office) before each run, e.g. agy's settings. */
  files?: Record<string, unknown>;
  /** Whether it can open files: by itself, or (codex) through scripts/file-reader.mjs. */
  readsFiles: boolean;
  /** It may open only what the user added to the chat, nothing in the office or on the desktop. */
  uploadsOnly?: boolean;
  /**
   * For a CLI that takes pictures with the message (codex --image), which saves it a step: uploads
   * always go, the chosen folder's photos only when the message has one of these words.
   */
  images?: { max: number; folderWords: string[] };
}

export interface AccountConfig {
  label: string;
  cli: string;
  command: string;
  status?: string[];
  usage?: string[];
  authFile?: string;
  login: string[];
  logout: string[];
}

export type Tier = "light" | "strong" | "share";
export interface TierModel {
  model: string;
  effort: string;
}

export interface RoutingConfig {
  strongMinChars: number;
  strongWithAttachments: boolean;
  strongWithCustomer: boolean;
  strongKeywords: string[];
  sharing?: SharingConfig;
  /** Other work: when to stop waiting for an AI if another one that sees the files can take over. */
  handover?: BusyConfig;
}

/** Sharing work never waits in an AI's queue: the next AI takes the message instead. */
export interface SharingConfig extends BusyConfig {
  keywords: string[];
}

export interface BusyConfig extends QuickConfig {
  /** An AI that was full or too slow is not tried first again for this long. */
  busyMinutes: number;
}

export interface QuickConfig {
  /** Waiting for the AI's servers, added up over the whole question. */
  waitMs: number;
  /** No sign of life at all for this long. */
  silentMs: number;
  /** For the whole question. */
  totalMs: number;
}

export interface AppConfig {
  order: string[];
  routing: RoutingConfig;
  switching: { unknownResetRetryMinutes: number };
  accounts: Record<string, AccountConfig>;
  history: { maxMessages: number; maxChars: number; eventSummaryMax: number; stateMaxChars: number };
  providers: Record<string, ProviderConfig>;
}

export function loadConfig(): AppConfig {
  const file = path.join(projectRoot, "config", "providers.json");
  const config = JSON.parse(readFileSync(file, "utf8")) as AppConfig;
  // For trying the switch by hand (PROGRESS.md): EMLAK_FAKE_QUOTA=agy (or agy,codex) replaces
  // those AIs with tests/fake-cli.mjs, which only ever reports a used-up allowance. It runs
  // nothing else and reads nothing; the real CLIs and accounts are not touched.
  for (const id of (process.env.EMLAK_FAKE_QUOTA ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const p = config.providers[id];
    if (p) config.providers[id] = { ...p, command: "node", args: [path.join(projectRoot, "tests", "fake-cli.mjs"), "quota"] };
  }
  return config;
}

export function loadRole(): string {
  return readFileSync(path.join(projectRoot, "config", "role.md"), "utf8").trim();
}
