import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ProviderConfig } from "../config";
import { dataDir } from "../paths";
import { classifyCommon } from "./classify";
import { findCommand, runProcess } from "./process";
import type { Choice, ProcessResult, Provider, ProviderReply, RunContext } from "./types";

// Model ids and effort levels reach the command line. They come from the CLIs' own model lists,
// and are checked here too so nothing else can slip in.
const SAFE_MODEL = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const SAFE_EFFORT = /^[a-z]{1,12}$/;

export interface Prepared {
  files: Record<string, unknown>;
  args: string[];
}

export interface CliSpec {
  id: string;
  /** How the prompt is written to stdin. */
  stdin: (prompt: string) => string;
  parse: (result: ProcessResult) => ProviderReply;
  /** agy has one id per model and effort ("gemini-helium-high"); the others take --effort. */
  modelId?: (choice: Choice) => string;
  /** Adds this run's read permissions to the configured files and args. */
  prepare?: (base: Prepared, context: RunContext, settingsDir: string) => Prepared;
}

export function createCliProvider(spec: CliSpec, config: ProviderConfig): Provider {
  let command: string | null | undefined;
  const resolve = () => (command === undefined ? (command = findCommand(config.command)) : command);
  const modelId = spec.modelId ?? ((c: Choice) => c.model);

  return {
    id: spec.id,
    label: config.label,
    readsFiles: config.readsFiles,
    isAvailable: () => resolve() !== null,
    modelId,

    async run(prompt, choice, signal, context) {
      const model = modelId(choice);
      if (!SAFE_MODEL.test(model) || !SAFE_EFFORT.test(choice.effort)) {
        throw new Error(`Refused model or effort: ${model} / ${choice.effort}`);
      }
      const file = resolve();
      if (!file) {
        return { exitCode: null, stdout: "", stderr: "", ms: 0, timedOut: false, cancelled: false, spawnError: "ENOENT" };
      }
      // Settings files live in the app's own folder, never in the office folder.
      const settingsDir = path.join(dataDir("cli-workspace"), spec.id);
      mkdirSync(settingsDir, { recursive: true });
      const ctx: RunContext = context ?? { cwd: settingsDir, readable: [], denyRead: [] };
      const fill = (a: string) =>
        a.replaceAll("{model}", model).replaceAll("{effort}", choice.effort).replaceAll("{dir}", settingsDir).replaceAll("{root}", ctx.cwd);
      const base: Prepared = { files: structuredClone(config.files ?? {}), args: config.args.map(fill) };
      const prepared = spec.prepare ? spec.prepare(base, ctx, settingsDir) : base;
      for (const [name, content] of Object.entries(prepared.files)) {
        writeFileSync(path.join(settingsDir, name), typeof content === "string" ? content : JSON.stringify(content), "utf8");
      }
      return runProcess(file, prepared.args, { cwd: ctx.cwd, input: spec.stdin(prompt), timeoutMs: config.timeoutMs, signal });
    },

    parseOutput: spec.parse,
    classifyError: (result, reply) => classifyCommon(result, reply),
  };
}

export function jsonLines(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith("{")) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // Not every line is an event.
    }
  }
  return out;
}
