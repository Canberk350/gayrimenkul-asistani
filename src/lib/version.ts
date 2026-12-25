import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { projectRoot } from "./paths";

/** package.json version and the git commit the app runs from, for the settings and support file. */
export function appVersion(): { version: string; commit: string | null } {
  let version = "";
  try {
    version = (JSON.parse(readFileSync(path.join(projectRoot, "package.json"), "utf8")) as { version?: string }).version ?? "";
  } catch {
    // Shown as empty.
  }
  return { version, commit: gitCommit(projectRoot) };
}

/** Reads .git directly: git itself may not be on PATH where the app runs. */
export function gitCommit(root: string): string | null {
  try {
    const git = path.join(root, ".git");
    const head = readFileSync(path.join(git, "HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) return head.slice(0, 7);
    const ref = head.slice(5);
    const loose = path.join(git, ref);
    if (existsSync(loose)) return readFileSync(loose, "utf8").trim().slice(0, 7);
    const packed = readFileSync(path.join(git, "packed-refs"), "utf8");
    const line = packed.split(/\r?\n/).find((l) => l.endsWith(` ${ref}`));
    return line ? line.slice(0, 7) : null;
  } catch {
    return null;
  }
}
