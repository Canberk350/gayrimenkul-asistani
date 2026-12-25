import { readFileSync } from "node:fs";
import path from "node:path";
import { projectRoot } from "./paths";

// Installation settings (Phase 3): port, how many backups to keep, what goes into a support file.
export interface AppSettings {
  port: number;
  backups: { keepDaily: number; keepUpdate: number };
  support: { logDays: number; maxLogChars: number };
}

export function loadAppSettings(): AppSettings {
  return JSON.parse(readFileSync(path.join(projectRoot, "config", "app.json"), "utf8")) as AppSettings;
}
