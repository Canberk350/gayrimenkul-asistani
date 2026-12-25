import type { ProviderConfig } from "../config";
import { createCliProvider, jsonLines, type Prepared } from "./cli-provider";
import type { ProcessResult, Provider, ProviderReply, RunContext } from "./types";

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

// Measured (docs/research.md 3.1.2): with the office as workspace agy reads it without asking;
// a specific read_file(<folder>) deny holds, while a read_file(*) deny would block every read.
export function prepareAgy(base: Prepared, ctx: RunContext): Prepared {
  const settings = structuredClone(base.files["agy-settings.json"] ?? {}) as {
    permissions?: { allow?: string[]; ask?: string[]; deny?: string[] };
  };
  const permissions = (settings.permissions ??= {});
  permissions.allow = [...(permissions.allow ?? []), ...[ctx.cwd, ...ctx.readable].map((p) => `read_file(${p})`)];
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
      // agy lists one id per family and level: gemini-helium + high -> gemini-helium-high
      modelId: (c) => `${c.model}-${c.effort}`,
      prepare: prepareAgy,
    },
    config,
  );
}
