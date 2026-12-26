import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { loadConfig, type AccountConfig } from "./config";
import { log } from "./log";
import { projectRoot } from "./paths";
import { findCommand, runProcess } from "./providers/process";

// Settings screen: which AI is signed in with which account. Reads only what the CLIs already
// show or keep locally; tokens never leave this file.

export interface AccountStatus {
  id: string;
  label: string;
  cli: string;
  installed: boolean;
  version?: string;
  signedIn: boolean | null; // null = could not tell
  account?: string;
  method?: string;
  plan?: string;
  quota?: { remaining: number; resetsAt?: string };
  inUse: boolean;
  model?: string;
  detail?: string;
}

const QUICK = { cwd: tmpdir(), input: "", timeoutMs: 20_000 };

function readJson(relative: string): unknown {
  try {
    return JSON.parse(readFileSync(path.join(homedir(), relative), "utf8"));
  } catch {
    return null;
  }
}

function jwtClaims(token: string): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

async function readAgy(file: string, config: AccountConfig, status: AccountStatus): Promise<void> {
  const result = await runProcess(file, config.status ?? [], QUICK);
  const text = result.stdout + result.stderr;
  const match = /Signed in as (.+?) \((.+?)\)/.exec(text);
  status.signedIn = result.exitCode === 0;
  status.account = match?.[1];
  status.method = match?.[2];
  if (!status.signedIn) status.detail = text.trim().split(/\r?\n/)[0];
  if (status.signedIn && config.usage) {
    const usage = await runProcess(file, config.usage, QUICK);
    try {
      const bucket = JSON.parse(usage.stdout).command.data.groups[0].buckets[0];
      status.quota = { remaining: bucket.remaining_fraction, resetsAt: bucket.reset_time };
    } catch {
      // Quota is a bonus; the status above is what matters.
    }
  }
}

async function readCodex(file: string, config: AccountConfig, status: AccountStatus): Promise<void> {
  const result = await runProcess(file, config.status ?? [], QUICK);
  const text = (result.stdout + result.stderr).trim();
  status.signedIn = result.exitCode === 0 && /logged in/i.test(text);
  status.method = /chatgpt/i.test(text) ? "ChatGPT hesabı" : /api key/i.test(text) ? "API anahtarı" : undefined;
  if (!status.signedIn) status.detail = text.split(/\r?\n/)[0];
  const auth = readJson(config.authFile ?? "") as { tokens?: { id_token?: string } } | null;
  if (status.signedIn && auth?.tokens?.id_token) {
    const claims = jwtClaims(auth.tokens.id_token);
    const openai = (claims["https://api.openai.com/auth"] ?? {}) as Record<string, unknown>;
    status.account = typeof claims.email === "string" ? claims.email : undefined;
    status.plan = typeof openai.chatgpt_plan_type === "string" ? openai.chatgpt_plan_type : undefined;
  }
}

function readGrok(config: AccountConfig, status: AccountStatus): void {
  // grok has no status command; its own credentials file says who is signed in.
  const auth = readJson(config.authFile ?? "") as Record<string, Record<string, unknown>> | null;
  const entry = auth && Object.values(auth).find((e) => e && typeof e === "object" && e.key);
  status.signedIn = Boolean(entry);
  if (entry) {
    status.account = typeof entry.email === "string" ? entry.email : undefined;
    status.method = entry.auth_mode === "oidc" ? "xAI hesabı (tarayıcı)" : String(entry.auth_mode ?? "");
  }
}

async function readOne(id: string, config: AccountConfig, selected: { provider: string; model: string }) {
  const status: AccountStatus = {
    id, label: config.label, cli: config.cli, installed: false, signedIn: null,
    inUse: selected.provider === id, model: selected.provider === id ? selected.model : undefined,
  };
  const file = findCommand(config.command);
  if (!file) return status;
  status.installed = true;
  try {
    const version = await runProcess(file, ["--version"], QUICK);
    status.version = (version.stdout || version.stderr).trim().split(/\r?\n/)[0];
    if (id === "agy") await readAgy(file, config, status);
    else if (id === "codex") await readCodex(file, config, status);
    else if (id === "grok") readGrok(config, status);
  } catch (error) {
    log("warn", "accounts.read_failed", { id, error: String(error) });
  }
  return status;
}

/** agy's own reset time after a quota error (`agy usage --json`); null if it cannot tell. */
export async function agyResetTime(): Promise<string | null> {
  const config = loadConfig().accounts.agy;
  const file = config && findCommand(config.command);
  if (!file || !config.usage) return null;
  try {
    const usage = await runProcess(file, config.usage, QUICK);
    const bucket = JSON.parse(usage.stdout).command.data.groups[0].buckets[0];
    return typeof bucket.reset_time === "string" && !Number.isNaN(Date.parse(bucket.reset_time))
      ? new Date(bucket.reset_time).toISOString() : null;
  } catch {
    return null;
  }
}

/** `selected` is the model the chat uses now: its account is marked as in use. */
export async function accountStatuses(selected: { provider: string; model: string }): Promise<AccountStatus[]> {
  const config = loadConfig();
  return Promise.all(Object.entries(config.accounts).map(([id, account]) => readOne(id, account, selected)));
}

function accountConfig(id: string): { config: AccountConfig; file: string } {
  const config = loadConfig().accounts[id];
  if (!config) throw new Error(`unknown account ${id}`);
  const file = findCommand(config.command);
  if (!file) throw new Error(`${config.command} is not installed`);
  return { config, file };
}

/**
 * Opens a visible console window running the CLI's own sign-in, which opens the browser.
 * The app does not wait for it and never sees the password; the settings screen re-checks status.
 */
export function openLoginWindow(id: string): void {
  const { config, file } = accountConfig(id);
  const title = `Emlak Asistani - ${config.label} girisi`;
  const line = `/d /c start "${title}" cmd.exe /k ""${file}" ${config.login.join(" ")}"`;
  const child = spawn("cmd.exe", [line], {
    detached: true, stdio: "ignore", windowsVerbatimArguments: true, cwd: tmpdir(),
  });
  child.unref();
  log("info", "accounts.login_window_opened", { id });
}

const INSTALLABLE = ["agy", "codex", "grok", "chrome"];

/** Opens a visible window that installs one missing program (scripts/tools.ps1). */
export function openInstallWindow(id: string): void {
  if (!INSTALLABLE.includes(id)) throw new Error(`cannot install ${id}`);
  const script = path.join(projectRoot, "scripts", "tools.ps1");
  const line = `/d /c start "Emlak Asistani - kurulum" cmd.exe /k "chcp 65001 >nul & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${script}" -Only ${id} & echo. & echo Bu pencereyi kapatabilirsiniz."`;
  spawn("cmd.exe", [line], { detached: true, stdio: "ignore", windowsVerbatimArguments: true, cwd: tmpdir() }).unref();
  log("info", "accounts.install_window_opened", { id });
}

export async function logout(id: string): Promise<boolean> {
  const { config, file } = accountConfig(id);
  const result = await runProcess(file, config.logout, QUICK);
  log("info", "accounts.logout", { id, exitCode: result.exitCode, output: (result.stdout + result.stderr).slice(-500) });
  return result.exitCode === 0;
}
