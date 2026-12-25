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
  /** Folders it must not read even though reading is otherwise open. */
  denyRead: string[];
}

export interface Provider {
  id: string;
  label: string;
  /** False when the CLI cannot open files itself; the app then puts the text into the prompt. */
  readsFiles: boolean;
  isAvailable(): boolean;
  /** The model id actually passed to the CLI (agy folds the effort into it). */
  modelId(choice: Choice): string;
  run(prompt: string, choice: Choice, signal: AbortSignal, context?: RunContext): Promise<ProcessResult>;
  parseOutput(result: ProcessResult): ProviderReply;
  /** null means success. */
  classifyError(result: ProcessResult, reply: ProviderReply): ErrorKind | null;
}
