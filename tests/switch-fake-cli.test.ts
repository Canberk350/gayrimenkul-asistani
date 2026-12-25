import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createChatService } from "../src/lib/chat";
import { loadConfig } from "../src/lib/config";
import { openDb, type Db } from "../src/lib/db";
import { getProviderStatuses } from "../src/lib/db/queries";
import { providerFor } from "../src/lib/providers";
import type { Provider } from "../src/lib/providers/types";

// ROADMAP Phase 2: the switch, tested with a fake CLI (tests/fake-cli.mjs quota) run as a real
// process through the real agy adapter, the same way EMLAK_FAKE_QUOTA=agy does it by hand.
let dir: string;
let db: Db;
const saved = { data: process.env.EMLAK_DATA_DIR, fake: process.env.EMLAK_FAKE_QUOTA };

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak switch "));
  process.env.EMLAK_DATA_DIR = dir; // the CLI's settings folder goes here, not into the real app data
  db = openDb(path.join(dir, "test.db"));
});

afterAll(() => {
  db.close();
  process.env.EMLAK_DATA_DIR = saved.data;
  if (saved.fake === undefined) delete process.env.EMLAK_FAKE_QUOTA;
  else process.env.EMLAK_FAKE_QUOTA = saved.fake;
  if (saved.data === undefined) delete process.env.EMLAK_DATA_DIR;
  rmSync(dir, { recursive: true, force: true });
});

describe("quota switch with the fake CLI", () => {
  it("Gemini's fake CLI runs out, ChatGPT takes over with the conversation", async () => {
    process.env.EMLAK_FAKE_QUOTA = "agy";
    const config = loadConfig();
    delete process.env.EMLAK_FAKE_QUOTA;
    expect(config.providers.agy.args.at(-1)).toBe("quota");
    expect(loadConfig().providers.agy.command).toBe("agy"); // without the variable nothing changes

    const agy = providerFor(config, "agy");
    const prompts: string[] = [];
    const codex: Provider = {
      ...providerFor(config, "codex"),
      isAvailable: () => true,
      run: async (prompt) => {
        prompts.push(prompt);
        return { exitCode: 0, stdout: "Kadıköy'deki daire için devam ediyorum.", stderr: "", ms: 1, timedOut: false, cancelled: false };
      },
      parseOutput: (r) => ({ text: r.stdout, deniedActions: [] }),
    };
    const chat = createChatService({
      db, role: "ROL", config: { ...config, order: ["agy", "codex"] },
      providerFor: (id) => (id === "agy" ? agy : codex),
      loadCatalog: async () => [],
      isOnline: async () => true,
      now: () => new Date("2026-12-26T09:00:00Z"),
    });

    const state = await chat.send("Kadıköy'deki 3+1 daire için kısa bir mesaj yaz.");
    expect(state.messages.map((m) => m.role)).toEqual(["user", "notice", "assistant"]);
    expect(state.messages[1].content).toBe("Gemini'nin hakkı 1 Ocak'a kadar doldu, ChatGPT ile devam ediyoruz.");
    expect(state.messages[2]).toMatchObject({ status: "done", provider: "codex" });
    expect(prompts[0]).toContain("Kadıköy'deki 3+1 daire");
    expect(getProviderStatuses(db)[0]).toMatchObject({ provider: "agy", status: "quota_exhausted", resets_at: "2027-01-01T10:00:00.000Z" });
  }, 30_000);
});
