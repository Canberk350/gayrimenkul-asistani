import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runProcess } from "../src/lib/providers/process";

const FAKE = path.join(import.meta.dirname, "fake-cli.mjs");
// Spaces and Turkish letters in the working folder are part of the test.
const cwd = mkdtempSync(path.join(tmpdir(), "emlak test ğüş "));

afterAll(() => rmSync(cwd, { recursive: true, force: true }));

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitFor(check: () => boolean, ms = 5000): Promise<void> {
  const until = Date.now() + ms;
  while (!check()) {
    if (Date.now() > until) throw new Error("timed out waiting");
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe("runProcess", () => {
  it("passes long Turkish text through stdin unchanged", async () => {
    const text = "Şişli'de ışıklı, \"geniş\" bir daire: ğüşıöç ĞÜŞİÖÇ & | < > % ^ ".repeat(300);
    const input = JSON.stringify({ event: "user", message: { content: text } }) + "\n";
    const result = await runProcess(process.execPath, [FAKE, "echo"], { cwd, input, timeoutMs: 10_000 });
    expect(result.exitCode).toBe(0);
    const last = JSON.parse(result.stdout.trim().split("\n").at(-1)!);
    expect(last.result.response).toBe(text);
  });

  it("kills the whole process tree on cancel", async () => {
    const pidFile = path.join(cwd, "cancel.pid");
    const controller = new AbortController();
    const running = runProcess(process.execPath, [FAKE, "hang", pidFile], {
      cwd, input: "", timeoutMs: 60_000, signal: controller.signal,
    });
    await waitFor(() => existsSync(pidFile) && readFileSync(pidFile, "utf8") !== "");
    const grandchild = Number(readFileSync(pidFile, "utf8"));
    expect(isAlive(grandchild)).toBe(true);

    controller.abort();
    const result = await running;
    expect(result.cancelled).toBe(true);
    await waitFor(() => !isAlive(grandchild));
  });

  it("stops at the timeout", async () => {
    const pidFile = path.join(cwd, "timeout.pid");
    const result = await runProcess(process.execPath, [FAKE, "hang", pidFile], {
      cwd, input: "", timeoutMs: 1500,
    });
    expect(result.timedOut).toBe(true);
    expect(result.ms).toBeLessThan(8000);
    await waitFor(() => !isAlive(Number(readFileSync(pidFile, "utf8"))));
  });

  it("reports a missing program", async () => {
    const result = await runProcess(path.join(cwd, "yok.exe"), [], { cwd, input: "", timeoutMs: 5000 });
    expect(result.spawnError).toBe("ENOENT");
  });
});
