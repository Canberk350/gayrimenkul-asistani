import { readFileSync } from "node:fs";
import path from "node:path";
import { projectRoot } from "./paths";

// Order, model names and CLI parameters live in config/, not in code (PROMPT.md 4.1).

export interface ProviderConfig {
  label: string;
  command: string;
  /** Used until the user picks something else in the model menu. */
  defaultModel: string;
  defaultEffort: string;
  timeoutMs: number;
  /** {model}, {effort} and {dir} (the CLI's own working folder) are filled in. */
  args: string[];
  /** Files written next to the run (not into the office) before each run, e.g. agy's settings. */
  files?: Record<string, unknown>;
  /** Whether the CLI can open files itself in this setup (codex cannot: see docs/research.md). */
  readsFiles: boolean;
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

export interface AppConfig {
  order: string[];
  accounts: Record<string, AccountConfig>;
  history: { maxMessages: number; maxChars: number };
  providers: Record<string, ProviderConfig>;
}

export function loadConfig(): AppConfig {
  const file = path.join(projectRoot, "config", "providers.json");
  return JSON.parse(readFileSync(file, "utf8")) as AppConfig;
}

export function loadRole(): string {
  return readFileSync(path.join(projectRoot, "config", "role.md"), "utf8").trim();
}
