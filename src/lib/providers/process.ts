import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ProcessResult } from "./types";

const IS_WINDOWS = process.platform === "win32";

/** PATH, and where the installers put the CLIs: a program installed while the app runs is not on its PATH yet. */
function searchPath(): string {
  const { PATH = "", APPDATA, LOCALAPPDATA } = process.env;
  if (!IS_WINDOWS || !APPDATA || !LOCALAPPDATA) return PATH;
  return [PATH, path.join(APPDATA, "npm"), path.join(LOCALAPPDATA, "agy", "bin"), path.join(LOCALAPPDATA, "Microsoft", "WinGet", "Links")].join(path.delimiter);
}

/** Full path of a command on PATH. On Windows a real .exe is preferred over a .cmd shim. */
export function findCommand(name: string): string | null {
  const found = spawnSync(IS_WINDOWS ? "where.exe" : "which", [name], {
    encoding: "utf8",
    env: { ...process.env, PATH: searchPath() },
    windowsHide: true,
  });
  const list = (found.stdout ?? "").split(/\r?\n/).filter(Boolean);
  if (!IS_WINDOWS) return list[0] ?? null;
  return list.find((c) => /\.exe$/i.test(c)) ?? list.find((c) => /\.cmd$/i.test(c)) ?? null;
}

function quoteForCmd(arg: string): string {
  if (/^[\w\-.:/\\=]+$/.test(arg)) return arg;
  return `"${arg.replaceAll('"', '""')}"`;
}

/**
 * An npm .cmd shim only runs `node <package script> %*`. Starting node on that script directly
 * keeps cmd.exe out of the way, so paths with Turkish letters and spaces arrive unchanged.
 */
export function npmShimScript(cmdFile: string): string | null {
  try {
    const text = readFileSync(cmdFile, "utf8");
    const match = /"%dp0%\\(node_modules\\[^"]+)"\s+%\*/.exec(text);
    if (!match) return null;
    const script = path.join(path.dirname(cmdFile), match[1]);
    return existsSync(script) ? script : null;
  } catch {
    return null;
  }
}

function start(file: string, args: string[], cwd: string): ChildProcess {
  const options = { cwd, windowsHide: true, detached: !IS_WINDOWS };
  if (!/\.cmd$/i.test(file)) return spawn(file, args, options);
  const script = npmShimScript(file);
  if (script) {
    const bundled = path.join(path.dirname(file), "node.exe");
    return spawn(existsSync(bundled) ? bundled : findCommand("node") ?? "node", [script, ...args], options);
  }
  // Node will not start a .cmd directly; go through cmd.exe. The prompt never goes in args,
  // only through stdin, so no user text is ever parsed by cmd.exe.
  const line = `""${file}" ${args.map(quoteForCmd).join(" ")}"`;
  return spawn("cmd.exe", ["/d", "/s", "/c", line], { ...options, windowsVerbatimArguments: true });
}

/** Kills the process and everything it started. */
export function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (IS_WINDOWS) {
    spawnSync("taskkill.exe", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
  } else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
}

export interface RunOptions {
  cwd: string;
  input: string;
  timeoutMs: number;
  signal?: AbortSignal;
  /** Called with each complete line as it arrives. */
  onLine?: (line: string) => void;
}

export function runProcess(file: string, args: string[], options: RunOptions): Promise<ProcessResult> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let stdout = "";
    let stderr = "";
    let partial = "";
    let timedOut = false;
    let cancelled = false;
    let spawnError: string | undefined;

    if (options.signal?.aborted) {
      resolve({ exitCode: null, stdout, stderr, ms: 0, timedOut, cancelled: true });
      return;
    }

    const child = start(file, args, options.cwd);
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, options.timeoutMs);
    const onAbort = () => {
      cancelled = true;
      killTree(child);
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      if (!options.onLine) return;
      const lines = (partial + chunk).split(/\r?\n/);
      partial = lines.pop() ?? "";
      for (const line of lines) options.onLine(line);
    });
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", (error: NodeJS.ErrnoException) => {
      spawnError = error.code ?? String(error);
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      resolve({ exitCode, stdout, stderr, ms: Date.now() - startedAt, timedOut, cancelled, spawnError });
    });
    child.stdin?.on("error", () => {}); // The CLI may exit before reading all input.
    child.stdin?.end(options.input, "utf8");
  });
}
