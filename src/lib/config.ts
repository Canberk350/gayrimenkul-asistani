import { readFileSync } from "node:fs";
import path from "node:path";
import { projectRoot } from "./paths";

// Order, model names and CLI parameters live in config/, not in code (PROMPT.md 4.1).

export interface ProviderConfig {
  label: string;
  command: string;
  /** Models used in automatic mode: light for short messages, strong for files and long work. */
  tiers: Record<Tier, { model: string; effort: string }>;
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

export type Tier = "light" | "strong";

export interface RoutingConfig {
  strongMinChars: number;
  strongWithAttachments: boolean;
  strongWithCustomer: boolean;
  strongKeywords: string[];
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
