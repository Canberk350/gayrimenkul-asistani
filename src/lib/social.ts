import Database from "better-sqlite3";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { log } from "./log";
import { dataRoot, projectRoot } from "./paths";

// The user's social media accounts, in a Chrome profile of the app's own (the one forms are filled in
// with). Signing in happens by hand in an ordinary Chrome window that the app cannot see into; the app
// only looks at which cookies exist afterwards. Passwords and cookie values are never read.

interface SocialSite {
  label: string;
  url: string;
  domain: string;
  cookies: string[];
  use: string;
}

export interface SocialAccount {
  id: string;
  label: string;
  use: string;
  /** null = cannot be told from here. */
  signedIn: boolean | null;
}

export const chromeProfile = () => path.join(dataRoot(), "paylasim-chrome");

export function loadSocial(): Record<string, SocialSite> {
  const { _comment, ...sites } = JSON.parse(readFileSync(path.join(projectRoot, "config", "social.json"), "utf8"));
  return sites;
}

/** Chrome counts microseconds from 1601. */
const chromeTime = (ms: number) => (ms + 11_644_473_600_000) * 1000;

/** Which cookies the profile holds, by name; null while a window has the file locked. */
function cookieNames(profile: string, now: number): { host: string; name: string }[] | null {
  const file = path.join(profile, "Default", "Network", "Cookies");
  if (!existsSync(file)) return [];
  let db: Database.Database | undefined;
  try {
    db = new Database(file, { readonly: true, fileMustExist: true });
    return db.prepare("SELECT host_key AS host, name FROM cookies WHERE expires_utc > ?").all(chromeTime(now)) as { host: string; name: string }[];
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/** open = the profile's window is on screen; what is known then is from before it opened. */
export function socialAccounts(profile = chromeProfile(), sites = loadSocial(), now = Date.now()): { accounts: SocialAccount[]; open: boolean; chrome: boolean } {
  const cookies = cookieNames(profile, now);
  const accounts = Object.entries(sites).map(([id, s]) => ({
    id, label: s.label, use: s.use,
    signedIn: cookies === null || s.cookies.length === 0 ? null
      : s.cookies.some((name) => cookies.some((c) => c.name === name && (c.host === s.domain || c.host.endsWith(`.${s.domain}`)))),
  }));
  return { accounts, open: cookies === null, chrome: chromePath() !== null };
}

export function chromePath(): string | null {
  const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter((r): r is string => Boolean(r));
  return roots.map((r) => path.join(r, "Google", "Chrome", "Application", "chrome.exe")).find(existsSync) ?? null;
}

/** In everyday Chrome the app cannot tell, and need not: the user sees it there. */
export function dailyAccounts(sites = loadSocial()): { accounts: SocialAccount[]; open: boolean; chrome: boolean } {
  return { accounts: Object.entries(sites).map(([id, s]) => ({ id, label: s.label, use: s.use, signedIn: null })), open: false, chrome: chromePath() !== null };
}

export const socialUrl = (id: string): string | null => {
  const sites = loadSocial();
  return Object.hasOwn(sites, id) ? sites[id].url : null;
};

/** Opens the site in an ordinary window of the profile. False if there is no such site or no Chrome. */
export function openSocial(id: string): boolean {
  const sites = loadSocial();
  const chrome = chromePath();
  if (!Object.hasOwn(sites, id) || !chrome) return false;
  const profile = chromeProfile();
  mkdirSync(profile, { recursive: true });
  const child = spawn(chrome, [`--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", sites[id].url], { detached: true, stdio: "ignore" });
  child.on("error", (error) => log("error", "social.open_failed", { error: String(error) }));
  child.unref();
  return true;
}
