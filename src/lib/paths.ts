import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

// User data lives outside the project folder so updates never touch it (docs/research.md, part 6).
// EMLAK_DATA_DIR overrides the location, for tests and development.
export function dataRoot(): string {
  if (process.env.EMLAK_DATA_DIR) return process.env.EMLAK_DATA_DIR;
  const base = process.env.LOCALAPPDATA ?? path.join(homedir(), ".local", "share");
  return path.join(base, "EmlakAsistani");
}

export function dataDir(name: "data" | "backups" | "logs" | "cli-workspace" | "uploads"): string {
  const dir = path.join(dataRoot(), name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export const projectRoot = process.cwd();
