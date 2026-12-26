import type { ProviderConfig } from "../config";
import { createCliProvider, jsonLines, type Prepared } from "./cli-provider";
import type { ProcessResult, Progress, Provider, ProviderReply, RunContext } from "./types";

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

export function codexProgress(event: Record<string, unknown>): Progress | null {
  if (event.type === "turn.started") return { phase: "thinking" };
  return (event as CodexEvent).item?.type === "agent_message" ? { phase: "writing" } : null;
}

/** Pictures go in as --image: reading a file by itself would need an approval nobody can give. */
export function prepareCodex(base: Prepared, ctx: RunContext): Prepared {
  const [exec, ...rest] = base.args;
  return { files: base.files, args: [exec, ...(ctx.images ?? []).map((p) => `--image=${p}`), ...rest] };
}

export function createCodex(config: ProviderConfig): Provider {
  return createCliProvider({ id: "codex", stdin: (p) => p, parse: parseCodexOutput, progress: codexProgress, prepare: prepareCodex }, config);
}
