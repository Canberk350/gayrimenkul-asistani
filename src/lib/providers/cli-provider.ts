import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ProviderConfig, QuickConfig } from "../config";
import { log } from "../log";
import { dataDir } from "../paths";
import { classifyCommon } from "./classify";
import { findCommand, runProcess } from "./process";
import type { Choice, ProcessResult, Progress, Provider, ProviderReply, RunContext } from "./types";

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
  /** Reads one output event as it arrives; null if it says nothing about progress. */
  progress?: (event: Record<string, unknown>) => Progress | null;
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

    async run(prompt, choice, signal, context, onProgress) {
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
      const attempt = (timeoutMs: number, abort: AbortSignal, onLine?: (line: string) => void) =>
        runProcess(file, prepared.args, { cwd: ctx.cwd, input: spec.stdin(prompt), timeoutMs, signal: abort, onLine });
      return context?.quick
        ? runQuick(spec, config.stall ? context.quick : { ...context.quick, silentMs: context.quick.totalMs }, attempt, signal, onProgress)
        : runWatched(spec, config, attempt, signal, onProgress);
    },

    parseOutput: spec.parse,
    classifyError: (result, reply) => classifyCommon(result, reply),
  };
}

type Attempt = (timeoutMs: number, signal: AbortSignal, onLine?: (line: string) => void) => Promise<ProcessResult>;

/**
 * Runs the CLI, reports what it is doing, and does what a person at the terminal would do when it
 * hangs: stop it and send the same question again. Safe because a run only reads; the app writes
 * files after a finished answer. The user's own stop always wins.
 */
async function runWatched(
  spec: CliSpec, config: ProviderConfig, attempt: Attempt, signal: AbortSignal, onProgress?: (p: Progress) => void,
): Promise<ProcessResult> {
  const { progress } = spec;
  if (!progress) return attempt(config.timeoutMs, signal);
  const { stall } = config;
  const startedAt = Date.now();
  let restarts = 0; // in a row, without any work done in between
  let silentRestarted = false;

  for (;;) {
    const watchdog = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let waiting = false;
    let worked = false; // files read in this try: starting again would throw them away
    let stalled: "waiting" | "silent" | null = null;
    const arm = (reason: "waiting" | "silent", ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        stalled = reason;
        watchdog.abort();
      }, ms);
    };
    const armSilent = () => {
      clearTimeout(timer);
      // A long think can look like silence, so this is tried only once per question.
      if (stall && !silentRestarted) arm("silent", stall.silentMs);
    };
    armSilent();

    const left = Math.max(1, config.timeoutMs - (Date.now() - startedAt));
    const result = await attempt(left, AbortSignal.any([signal, watchdog.signal]), (line) => {
      const event = jsonLines(line)[0];
      const p = event && progress(event);
      if (!p) return;
      // "thinking" is also what a fresh start reports, so it does not count as work done.
      if (p.phase !== "thinking" && p.phase !== "waiting") {
        restarts = 0;
        worked = true;
      }
      onProgress?.({ ...p, attempt: restarts + 1 });
      if (p.phase === "waiting") {
        // The clock runs from the first error, not from each of the CLI's own retries.
        if (stall && !waiting) arm("waiting", worked ? stall.workedWaitingMs ?? stall.waitingMs : stall.waitingMs);
        waiting = true;
      } else {
        waiting = false;
        armSilent();
      }
    });
    clearTimeout(timer);
    const total = { ...result, ms: Date.now() - startedAt };

    if (signal.aborted) return total;
    if (result.timedOut) return { ...total, overloaded: waiting || restarts > 0 };
    if (!stalled || !result.cancelled) return total;
    if (stalled === "silent") silentRestarted = true;
    else if (!stall || restarts >= stall.maxRestarts) return { ...total, cancelled: false, overloaded: true };
    else restarts++;
    log("warn", "provider.restarted", { provider: spec.id, reason: stalled, restart: restarts, ms: result.ms });
    onProgress?.({ phase: "restarting", attempt: restarts + 1 });
  }
}

/**
 * One try only. An answer takes several server calls (look, read, think, write) and each can end up
 * in the queue, so the waits are added up: past the limit the run stops and the next AI is asked.
 * Silence only counts for a CLI that reports its steps (the ones with "stall"); codex thinks silently.
 */
async function runQuick(
  spec: CliSpec, quick: QuickConfig, attempt: Attempt, signal: AbortSignal, onProgress?: (p: Progress) => void,
): Promise<ProcessResult> {
  const { progress } = spec;
  const watchdog = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitedMs = 0;
  let waitingSince: number | null = null;
  const arm = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => watchdog.abort(), Math.max(0, ms));
  };
  if (progress) arm(quick.silentMs);
  const result = await attempt(quick.totalMs, AbortSignal.any([signal, watchdog.signal]), progress && ((line) => {
    const event = jsonLines(line)[0];
    if (!event) return;
    const p = progress(event);
    if (p?.phase === "waiting") {
      if (waitingSince === null) {
        waitingSince = Date.now();
        arm(quick.waitMs - waitedMs);
      }
    } else if (p || waitingSince === null) {
      if (waitingSince !== null) waitedMs += Date.now() - waitingSince;
      waitingSince = null;
      arm(quick.silentMs);
    }
    if (p) onProgress?.(p);
  }));
  clearTimeout(timer);
  if (signal.aborted || !(watchdog.signal.aborted || result.timedOut)) return result;
  // It may have finished in the same moment it was stopped.
  if (!result.cancelled && !result.timedOut) return result;
  log("warn", "provider.gave_up", { provider: spec.id, ms: result.ms, waitedMs, waiting: waitingSince !== null });
  const slow = waitingSince === null && result.timedOut;
  return { ...result, cancelled: false, timedOut: false, overloaded: true, slow };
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
