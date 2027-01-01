import type { QuickConfig } from "../config";

// Every CLI implements the same interface (PROMPT.md 4.1).

export type ErrorKind =
  | "quota" // the provider's allowance is used up: the only kind that marks it exhausted (Phase 2)
  | "rate_limit" // temporary, try again shortly
  | "login_required"
  | "network"
  | "timeout"
  | "cancelled"
  | "not_installed"
  | "no_answer" // finished but said nothing, e.g. a tool was refused
  | "unknown";

export interface ProcessResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  ms: number;
  timedOut: boolean;
  cancelled: boolean;
  spawnError?: string;
  /** The AI's servers stayed full even after the app sent the question again (see StallConfig). */
  overloaded?: boolean;
  /** With overloaded: it was working, not queueing, but took longer than the time it had. */
  slow?: boolean;
}

/** What the AI is doing right now, as far as its CLI tells; shown while the user waits. */
export interface Progress {
  phase: "starting" | "thinking" | "reading" | "looking" | "working" | "writing" | "waiting" | "restarting";
  /** The file being read, by name only. */
  file?: string;
  /** 2 = the question was sent a second time, and so on. */
  attempt?: number;
}

export interface ProviderReply {
  text: string;
  deniedActions: string[];
  usage?: Record<string, number>;
  errorMessage?: string;
}

/** What the user picked: a model id as the CLI takes it, and an effort level. */
export interface Choice {
  model: string;
  effort: string;
}

/** Where a run happens and what it may read. */
export interface RunContext {
  /** Working folder: the office folder (emlak-ofisim), or an empty folder if it is missing. */
  cwd: string;
  /** Extra folders it may read besides cwd (this chat's uploads). */
  readable: string[];
  /** Desktop and Downloads, as far as this AI may see them; reading only. */
  areas?: { name: string; root: string }[];
  /** Folders it must not read even though reading is otherwise open. */
  denyRead: string[];
  /** Pictures to send along with the message, for a CLI that cannot open files itself. */
  images?: string[];
  /** Give up early instead of waiting or starting again; another AI is ready to take over. */
  quick?: QuickConfig;
}

export interface Provider {
  id: string;
  label: string;
  /** False when the CLI cannot open files itself; the app then puts the text into the prompt. */
  readsFiles: boolean;
  isAvailable(): boolean;
  /** The model id actually passed to the CLI (agy folds the effort into it). */
  modelId(choice: Choice): string;
  run(prompt: string, choice: Choice, signal: AbortSignal, context?: RunContext, onProgress?: (p: Progress) => void): Promise<ProcessResult>;
  parseOutput(result: ProcessResult): ProviderReply;
  /** null means success. */
  classifyError(result: ProcessResult, reply: ProviderReply): ErrorKind | null;
}
