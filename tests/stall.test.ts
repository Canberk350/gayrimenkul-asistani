import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agyProgress, createAgy } from "../src/lib/providers/agy";
import type { Progress } from "../src/lib/providers/types";
import { sample } from "./samples";

let dir: string;
const saved = process.env.EMLAK_DATA_DIR;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak stall "));
  process.env.EMLAK_DATA_DIR = dir;
});
afterAll(() => {
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

const agy = (counter: string, okAfter: number, maxRestarts: number, workAt = 0, workedWaitingMs?: number) => createAgy({
  label: "Gemini", command: "node", readsFiles: true, timeoutMs: 30_000,
  args: [path.join(import.meta.dirname, "fake-cli.mjs"), "busy", counter, String(okAfter), String(workAt)],
  tiers: { light: { model: "m", effort: "low" }, strong: { model: "m", effort: "high" } },
  stall: { waitingMs: 300, silentMs: 20_000, maxRestarts, workedWaitingMs },
});
const choice = { model: "m", effort: "low" };

describe("sharing work", () => {
  // Far apart, so that a busy computer cannot make the short wait look like the long one.
  const quick = { waitMs: 400, silentMs: 15_000, totalMs: 20_000 };
  const run = async (counter: string, okAfter: number) => {
    const provider = agy(path.join(dir, counter), okAfter, 9);
    const at = Date.now();
    const result = await provider.run("soru", choice, new AbortController().signal, { cwd: dir, readable: [], denyRead: [], quick });
    return { kind: provider.classifyError(result, provider.parseOutput(result)), overloaded: result.overloaded, ms: Date.now() - at };
  };
  it("gives up after the short wait, without starting again", async () => {
    const busy = await run("q1", 9);
    expect(busy).toMatchObject({ kind: "rate_limit", overloaded: true });
    expect(busy.ms).toBeLessThan(12_000);
    expect(readFileSync(path.join(dir, "q1"), "utf8")).toBe("x");
    expect((await run("q2", 1)).kind).toBeNull();
  }, 30_000);
});

describe("a stuck Gemini", () => {
  it("is stopped and asked again until it answers", async () => {
    const counter = path.join(dir, "a");
    const provider = agy(counter, 3, 5);
    const seen: Progress[] = [];
    const result = await provider.run("soru", choice, new AbortController().signal, undefined, (p) => seen.push(p));
    const reply = provider.parseOutput(result);
    expect(reply.text).toBe("Tamam.");
    expect(provider.classifyError(result, reply)).toBeNull();
    expect(readFileSync(counter, "utf8")).toBe("xxx");
    expect(seen.map((p) => p.phase)).toEqual(["thinking", "waiting", "restarting", "thinking", "waiting", "restarting", "thinking"]);
  }, 30_000);

  it("is reported as busy, not as stopped by the user, when every try fails", async () => {
    const provider = agy(path.join(dir, "b"), 99, 1);
    const result = await provider.run("soru", choice, new AbortController().signal);
    expect(provider.classifyError(result, provider.parseOutput(result))).toBe("rate_limit");
  }, 30_000);

  it("counts tries in a row: work done in between starts the count again", async () => {
    const run = async (name: string, workAt: number) => {
      const provider = agy(path.join(dir, name), 4, 2, workAt);
      const result = await provider.run("soru", choice, new AbortController().signal);
      return provider.classifyError(result, provider.parseOutput(result));
    };
    expect(await run("d", 0)).toBe("rate_limit");
    expect(await run("e", 2)).toBeNull();
  }, 30_000);

  it("waits longer before starting again once it has read files", async () => {
    const provider = agy(path.join(dir, "w"), 2, 5, 1, 4000);
    const at = Date.now();
    const result = await provider.run("soru", choice, new AbortController().signal);
    expect(provider.classifyError(result, provider.parseOutput(result))).toBeNull();
    expect(Date.now() - at).toBeGreaterThanOrEqual(4000);
  }, 30_000);

  it("is not asked again after the user presses stop", async () => {
    const counter = path.join(dir, "c");
    const provider = agy(counter, 99, 5);
    const controller = new AbortController();
    const result = await provider.run("soru", choice, controller.signal, undefined, (p) => {
      if (p.phase === "waiting") controller.abort();
    });
    expect(provider.classifyError(result, provider.parseOutput(result))).toBe("cancelled");
    expect(readFileSync(counter, "utf8")).toBe("x");
  }, 30_000);

  it("reads real agy events as progress", () => {
    const phases = sample("agy-office-read.txt").stdout.split("\n").filter((l) => l.startsWith("{"))
      .flatMap((l) => agyProgress(JSON.parse(l)) ?? []);
    expect(phases).toContainEqual({ phase: "reading", file: "bilgi.txt" });
    expect(phases.map((p) => p.phase)).toEqual(expect.arrayContaining(["working", "waiting", "thinking", "writing"]));
  });
});
