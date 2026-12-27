import { readFileSync } from "node:fs";
import path from "node:path";
import type { ProcessResult } from "../src/lib/providers/types";

// Real outputs recorded on Windows in Phase 0.
export function sample(name: string): ProcessResult {
  const text = readFileSync(path.join(import.meta.dirname, "..", "docs", "cli-samples", name), "utf8").replaceAll("\r\n", "\n");
  const exit = Number(/^exit: (\S+)/m.exec(text)?.[1]);
  const [, rest] = text.split("----- stdout\n");
  const [stdout, stderr] = rest.split("----- stderr\n");
  return { exitCode: exit, stdout, stderr: stderr ?? "", ms: 0, timedOut: false, cancelled: false };
}

export function sampleText(name: string): string {
  return readFileSync(path.join(import.meta.dirname, "..", "docs", "cli-samples", name), "utf8");
}
