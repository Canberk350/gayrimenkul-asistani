import path from "node:path";
import type { ProviderConfig } from "../config";
import { projectRoot } from "../paths";
import { createCliProvider, jsonLines, type Prepared } from "./cli-provider";
import type { ProcessResult, Progress, Provider, ProviderReply, RunContext } from "./types";

interface CodexEvent {
  type?: string;
  message?: string;
  item?: { type?: string; text?: string; tool?: string; arguments?: { yollar?: unknown } };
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
  const { item } = event as CodexEvent;
  if (item?.type === "mcp_tool_call") {
    if (event.type !== "item.started") return { phase: "thinking" };
    if (item.tool !== "dosya_oku") return { phase: "looking" };
    const files = Array.isArray(item.arguments?.yollar) ? item.arguments.yollar.map(String) : [];
    return { phase: "reading", file: files.length > 1 ? `${files.length} dosya` : files[0]?.split(/[\\/]/).at(-1) };
  }
  return item?.type === "agent_message" ? { phase: "writing" } : null;
}

const READER_SETTINGS = "dosya-okuyucu.json";

/**
 * codex's own file commands need an approval nobody can give, so it reads through the app's own
 * read-only tools (scripts/file-reader.mjs), which enforce the allowed and denied folders in code.
 * Pictures known to matter go in with the message (--image), which saves a step.
 */
export function prepareCodex(base: Prepared, ctx: RunContext, settingsDir: string): Prepared {
  const [exec, ...rest] = base.args;
  const reader = { office: ctx.cwd, extra: ctx.readable, areas: ctx.areas ?? [], deny: ctx.denyRead };
  const script = path.join(projectRoot, "scripts", "file-reader.mjs");
  const args = [script, path.join(settingsDir, READER_SETTINGS)];
  return {
    files: { ...base.files, [READER_SETTINGS]: reader },
    args: [
      exec, ...(ctx.images ?? []).map((p) => `--image=${p}`),
      "-c", `mcp_servers.dosyalar.command=${JSON.stringify(process.execPath)}`,
      "-c", `mcp_servers.dosyalar.args=${JSON.stringify(args)}`,
      ...rest,
    ],
  };
}

export function createCodex(config: ProviderConfig): Provider {
  return createCliProvider({ id: "codex", stdin: (p) => p, parse: parseCodexOutput, progress: codexProgress, prepare: prepareCodex }, config);
}
