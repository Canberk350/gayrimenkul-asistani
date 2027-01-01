import type { ProviderConfig } from "../config";
import { createCliProvider, type Prepared } from "./cli-provider";
import type { ProcessResult, Provider, ProviderReply, RunContext } from "./types";

interface GrokResult {
  type?: string;
  result?: string;
  text?: string;
  message?: string;
  is_error?: boolean;
  stopReason?: string;
  usage?: Record<string, number>;
}

// Grok Build, `grok -p --output-format json`. Output measured: docs/cli-samples/grok-turkish.txt.
export function parseGrokOutput(result: ProcessResult): ProviderReply {
  let body: GrokResult = {};
  try {
    body = JSON.parse(result.stdout.trim());
  } catch {
    // Errors may come as plain text on stderr.
  }
  const usage = body.usage
    ? {
        input_tokens: body.usage.input_tokens,
        cache_read_tokens: body.usage.cache_read_input_tokens,
        output_tokens: body.usage.output_tokens,
        thinking_tokens: body.usage.reasoning_tokens,
      }
    : undefined;
  // Only "end_turn" is a finished answer; "max_turn_requests" means it was stopped mid-way.
  const failed = body.type === "error" || body.is_error === true || (body.stopReason ?? "end_turn") !== "end_turn";
  return {
    // A run stopped by the turn limit is not an answer, even if it said something first.
    text: failed ? "" : (body.result ?? body.text ?? "").trim(),
    deniedActions: [],
    usage,
    errorMessage: failed ? body.message ?? body.stopReason ?? "error" : undefined,
  };
}

// grok refuses --add-dir but reads by path anyway (measured), so uploads need no rule. A specific
// Read(<folder>/**) deny holds; a Read(**) deny would block everything, the office included.
export function prepareGrok(base: Prepared, ctx: RunContext): Prepared {
  const slash = (p: string) => p.replaceAll("\\", "/");
  return {
    files: base.files,
    args: [
      ...base.args,
      ...[ctx.cwd, ...(ctx.areas ?? []).map((a) => a.root)].flatMap((p) => ["--allow", `Read(${slash(p)}/**)`]),
      ...ctx.denyRead.flatMap((p) => ["--deny", `Read(${slash(p)}/**)`]),
    ],
  };
}

export function createGrok(config: ProviderConfig): Provider {
  return createCliProvider(
    {
      id: "grok",
      stdin: (p) => p,
      parse: parseGrokOutput,
      prepare: prepareGrok,
    },
    config,
  );
}
