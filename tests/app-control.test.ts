import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs helper used by the desktop shortcut
import { health, stopServer, takeLock } from "../scripts/lib/app-control.mjs";

let server: Server | null = null;
let dir: string;
const saved = process.env.EMLAK_DATA_DIR;

function listen(handler: Parameters<typeof createServer>[1]): Promise<number> {
  return new Promise((resolve) => {
    server = createServer(handler).listen(0, "127.0.0.1", () => resolve((server!.address() as { port: number }).port));
  });
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak launch "));
  process.env.EMLAK_DATA_DIR = dir;
});

afterEach(async () => {
  await new Promise((r) => (server ? server.close(r) : r(null)));
  server = null;
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

describe("desktop shortcut helpers", () => {
  it("knows our server, a stranger on the port, and a free port apart", async () => {
    const ours = await listen((_req, res) => { res.setHeader("content-type", "application/json"); res.end('{"app":"emlak-asistani","pid":1}'); });
    expect(await health(ours)).toMatchObject({ app: "emlak-asistani" });
    await new Promise((r) => server!.close(r));
    server = null;
    const other = await listen((_req, res) => res.end("<html>başka program</html>"));
    expect(await health(other)).toBe("other");
    // Never stops a program that is not ours.
    expect(await stopServer(other)).toBe(false);
    await new Promise((r) => server!.close(r));
    server = null;
    expect(await health(other)).toBeNull();
  });

  it("lets only one double-click start the app at a time", () => {
    const release = takeLock("launch");
    expect(release).toBeTypeOf("function");
    expect(takeLock("launch")).toBeNull();
    release();
    const again = takeLock("launch");
    expect(again).toBeTypeOf("function");
    again();
  });
});
