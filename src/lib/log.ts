import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { dataDir } from "./paths";

// Technical details go to a log file, never to the screen (PROMPT.md part 9).
// Secrets, e-mail addresses and the user's home path are masked (rule 10).
export function redact(text: string): string {
  const home = homedir();
  return text
    .replaceAll(home, "<HOME>")
    .replaceAll(JSON.stringify(home).slice(1, -1), "<HOME>")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<EMAIL>")
    .replace(/\b(ya29\.|eyJ|AIza|xai-|sk-|ghp_|gho_|github_pat_)[\w.-]{8,}/g, "<SECRET>")
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, "$1 <SECRET>")
    .replace(/((?:access|refresh|id)_token|api[_-]?key|apikey|password|passwd|secret|client_secret|authorization|cookie)(\\?["']?\s*[:=]\s*\\?["']?)[^"'\s,}\\]+/gi, "$1$2<SECRET>");
}

export function log(level: "info" | "warn" | "error", event: string, detail: unknown = {}): void {
  const day = new Date().toISOString().slice(0, 10);
  const line = JSON.stringify({ at: new Date().toISOString(), level, event, detail });
  try {
    appendFileSync(path.join(dataDir("logs"), `app-${day}.log`), redact(line) + "\n", "utf8");
  } catch {
    // Logging must never break the app.
  }
}
