import type { ProviderConfig } from "../config";
import { createCliProvider, jsonLines, type Prepared } from "./cli-provider";
import type { ProcessResult, Progress, Provider, ProviderReply, RunContext } from "./types";

interface AgyResult {
  response?: string;
  status?: string;
  error?: { message?: string } | string;
  usage?: Record<string, number>;
  denied_actions?: { action: string }[];
}

// Antigravity CLI. Output measured on Windows: docs/cli-samples/agy-turkish.txt.
export function parseAgyOutput(result: ProcessResult): ProviderReply {
  const events = jsonLines(result.stdout) as { event?: string; type?: string; result?: AgyResult }[];
  const last = events.findLast((e) => e.event === "result" || e.type === "result");
  const body: AgyResult | undefined = last?.result ?? (last as AgyResult | undefined);
  const error = typeof body?.error === "string" ? body.error : body?.error?.message;
  return {
    text: (body?.response ?? "").trim(),
    deniedActions: (body?.denied_actions ?? []).map((d) => d.action),
    usage: body?.usage,
    errorMessage: error ?? (body?.status && body.status !== "SUCCESS" ? body.status : undefined),
  };
}

const READ_TOOLS = new Set(["read_file", "view_file"]);
const LOOK_TOOLS = new Set(["list_dir", "find_by_name", "grep_search"]);

/** One stream-json event as progress. An "error_message" step is a server error agy is waiting out. */
export function agyProgress(event: Record<string, unknown>): Progress | null {
  if (event.event === "init") return { phase: "thinking" };
  if (event.event !== "step_update") return null;
  const step = (event.step_update ?? {}) as {
    step_type?: string; state?: string; tool_name?: string; text_delta?: string;
    tool_info?: { parameters?: Record<string, unknown> };
  };
  switch (step.step_type) {
    case "error_message":
      return { phase: "waiting" };
    case "agent_response":
      return { phase: step.text_delta && step.state === "ACTIVE" ? "writing" : "thinking" };
    case "tool": {
      if (step.state !== "ACTIVE") return { phase: "thinking" };
      const name = step.tool_name ?? "";
      if (READ_TOOLS.has(name)) {
        const file = Object.entries(step.tool_info?.parameters ?? {})
          .find(([key, value]) => /path|file/i.test(key) && typeof value === "string")?.[1] as string | undefined;
        return { phase: "reading", file: file?.split(/[\\/]/).at(-1) };
      }
      return { phase: LOOK_TOOLS.has(name) ? "looking" : "working" };
    }
    default:
      return null;
  }
}

// Measured (docs/research.md 3.1.2): with the office as workspace agy reads it without asking;
// a specific read_file(<folder>) deny holds, while a read_file(*) deny would block every read.
export function prepareAgy(base: Prepared, ctx: RunContext): Prepared {
  const settings = structuredClone(base.files["agy-settings.json"] ?? {}) as {
    permissions?: { allow?: string[]; ask?: string[]; deny?: string[] };
  };
  const permissions = (settings.permissions ??= {});
  permissions.allow = [...(permissions.allow ?? []), ...[ctx.cwd, ...ctx.readable, ...(ctx.areas ?? []).map((a) => a.root)].map((p) => `read_file(${p})`)];
  permissions.deny = [...(permissions.deny ?? []), ...ctx.denyRead.map((p) => `read_file(${p})`)];
  return {
    files: { ...base.files, "agy-settings.json": settings },
    args: [...base.args, ...ctx.readable.flatMap((p) => ["--add-dir", p])],
  };
}

export function createAgy(config: ProviderConfig): Provider {
  return createCliProvider(
    {
      id: "agy",
      stdin: (prompt) => JSON.stringify({ event: "user", message: { content: prompt } }) + "\n",
      parse: parseAgyOutput,
      progress: agyProgress,
      // agy lists one id per family and level: gemini-helium + high -> gemini-helium-high
      modelId: (c) => `${c.model}-${c.effort}`,
      prepare: prepareAgy,
    },
    config,
  );
}
