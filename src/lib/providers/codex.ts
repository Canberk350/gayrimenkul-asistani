import type { ProviderConfig } from "../config";
import { createCliProvider, jsonLines } from "./cli-provider";
import type { ProcessResult, Provider, ProviderReply } from "./types";

interface CodexEvent {
  type?: string;
  message?: string;
  item?: { type?: string; text?: string };
  usage?: Record<string, number>;
  error?: { message?: string };
}

// Codex CLI, `codex exec --json`. Output measured on Windows: docs/cli-samples/codex-turkish.txt.
export function parseCodexOutput(result: ProcessResult): ProviderReply {
  const events = jsonLines(result.stdout) as CodexEvent[];
  const answer = events.findLast((e) => e.item?.type === "agent_message")?.item?.text ?? "";
  const done = events.findLast((e) => e.type === "turn.completed");
  const failed = events.findLast((e) => e.type === "turn.failed" || e.type === "error");
  return {
    text: answer.trim(),
    deniedActions: [],
    usage: done?.usage,
    errorMessage: failed?.error?.message ?? failed?.message,
  };
}

export function createCodex(config: ProviderConfig): Provider {
  return createCliProvider({ id: "codex", stdin: (p) => p, parse: parseCodexOutput }, config);
}
