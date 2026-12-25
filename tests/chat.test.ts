import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserError, buildPrompt, createChatService } from "../src/lib/chat";
import { openDb, type Db } from "../src/lib/db";
import { createChat, currentChat, failStaleRunning, localDay, type Message } from "../src/lib/db/queries";
import type { ProviderCatalog } from "../src/lib/models";
import { classifyCommon } from "../src/lib/providers/classify";
import type { Choice, ProcessResult, Provider } from "../src/lib/providers/types";

const process_ = (over: Partial<ProcessResult> = {}): ProcessResult => ({
  exitCode: 0, stdout: "", stderr: "", ms: 5, timedOut: false, cancelled: false, ...over,
});

/** A provider whose next result the test decides. The answer is carried in stdout. */
function fakeProvider(next: (prompt: string, signal: AbortSignal) => Promise<ProcessResult>) {
  const prompts: string[] = [];
  const choices: Choice[] = [];
  const provider: Provider = {
    id: "fake",
    label: "Gemini",
    readsFiles: true,
    isAvailable: () => true,
    modelId: (c) => `${c.model}-${c.effort}`,
    run: (prompt, choice, signal) => {
      prompts.push(prompt);
      choices.push(choice);
      return next(prompt, signal);
    },
    parseOutput: (r) => ({ text: r.stdout, deniedActions: [] }),
    classifyError: (r, reply) => classifyCommon(r, reply),
  };
  return { provider, prompts, choices };
}

const fakeCatalog: ProviderCatalog[] = [
  { id: "fake", label: "Gemini", cli: "fake", installed: true, models: [
    { id: "test-model", label: "Test", efforts: ["low", "medium"], defaultEffort: "medium" },
    { id: "big-model", label: "Big", efforts: ["high"], defaultEffort: "high" },
  ] },
];

/** The service as the app builds it, with the fake provider in every slot. */
function service(provider: Provider, isOnline: () => Promise<boolean> = async () => true) {
  return createChatService({
    db, role: "ROL", history, isOnline,
    providerFor: () => provider,
    defaultSelection: { provider: "fake", model: "test-model", effort: "medium" },
    loadCatalog: async () => fakeCatalog,
  });
}

let dir: string;
let db: Db;
const history = { maxMessages: 12, maxChars: 12000 };

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak db "));
  db = openDb(path.join(dir, "test.db"));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("chats", () => {
  it("uses the Istanbul date, not UTC", () => {
    expect(localDay(new Date("2026-12-24T21:30:00Z"))).toBe("2026-12-25");
    expect(localDay(new Date("2026-12-24T20:59:00Z"))).toBe("2026-12-24");
  });

  it("continues today's latest chat and starts fresh the next day", () => {
    const a = currentChat(db, new Date("2026-12-25T06:00:00Z"));
    const b = currentChat(db, new Date("2026-12-25T18:00:00Z"));
    const second = createChat(db, new Date("2026-12-25T19:00:00Z"));
    const c = currentChat(db, new Date("2026-12-25T20:00:00Z"));
    const d = currentChat(db, new Date("2026-12-25T21:30:00Z"));
    expect(b.id).toBe(a.id);
    expect(second.day).toBe(a.day);
    expect(c.id).toBe(second.id);
    expect(d.day).toBe("2026-12-26");
  });

  it("refuses to delete events", () => {
    currentChat(db);
    expect(() => db.prepare("DELETE FROM events").run()).toThrow(/cannot be deleted/);
  });
});

describe("chat service", () => {
  it("saves the question and the answer and survives a reload", async () => {
    const { provider } = fakeProvider(async () => process_({ stdout: "Merhaba, buyurun." }));
    const chat = service(provider);
    const returned = await chat.send("  Selam  ");
    expect(returned.busy).toBe(false);

    // A new service on the same database is what a page refresh or server restart sees.
    const again = service(provider);
    const messages = again.state().messages;
    expect(messages.map((m) => [m.role, m.status, m.content])).toEqual([
      ["user", "done", "Selam"],
      ["assistant", "done", "Merhaba, buyurun."],
    ]);
    expect(messages[1].provider).toBe("fake");
    expect(messages[1].model).toBe("test-model-medium");
    expect(messages[1].effort).toBe("medium");
    expect(again.state().title).toBe("Selam");
  });

  it("sends the role and earlier messages with the new one", async () => {
    const { provider, prompts } = fakeProvider(async () => process_({ stdout: "Tamam." }));
    const chat = service(provider);
    await chat.send("Kadıköy'de 3+1 daire var.");
    await chat.send("Fiyatı 5 milyon.");
    expect(prompts[1]).toMatch(/^ROL/);
    expect(prompts[1]).toContain("Danışman: Kadıköy'de 3+1 daire var.");
    expect(prompts[1]).toContain("Asistan: Tamam.");
    expect(prompts[1]).toMatch(/Danışmanın yeni mesajı:\nFiyatı 5 milyon\.$/);
  });

  it("shows a Turkish message and logs no technical text when the internet is down", async () => {
    const { provider } = fakeProvider(async () => process_({ exitCode: 1, stderr: "panic: something odd" }));
    const chat = service(provider, async () => false);
    const state = await chat.send("Selam");
    const answer = state.messages.at(-1)!;
    expect(answer.status).toBe("failed");
    expect(answer.content).toMatch(/İnternet bağlantısı yok/);
    expect(answer.content).not.toMatch(/panic/);
  });

  it("does not blame the internet when it is up", async () => {
    const { provider } = fakeProvider(async () => process_({ exitCode: 1, stderr: "panic" }));
    const chat = service(provider);
    const answer = (await chat.send("Selam")).messages.at(-1)!;
    expect(answer.content).toMatch(/Bir sorun oldu/);
  });

  it("stop cancels the running answer", async () => {
    const { provider } = fakeProvider(
      (_p, signal) =>
        new Promise((resolve) =>
          signal.addEventListener("abort", () => resolve(process_({ exitCode: null, cancelled: true }))),
        ),
    );
    const chat = service(provider);
    const sending = chat.send("Uzun bir rehber yaz");
    expect(chat.state().busy).toBe(true);
    await expect(chat.send("ikinci")).rejects.toBeInstanceOf(UserError);
    expect(chat.stop()).toBe(true);
    const returned = await sending;
    expect(returned.messages.at(-1)!.status).toBe("cancelled");
    expect(returned.busy).toBe(false);
  });

  it("keeps duration, tokens and error kind for the details card", async () => {
    let call = 0;
    const { provider } = fakeProvider(async () =>
      ++call === 1 ? process_({ stdout: "Tamam.", ms: 8200 }) : process_({ exitCode: 1, stderr: "429 Too Many Requests", ms: 900 }),
    );
    provider.parseOutput = (r) => ({ text: r.stdout, deniedActions: [], usage: { input_tokens: 11978, output_tokens: 74 } });
    const chat = service(provider);
    await chat.send("bir");
    const [, ok, , failed] = (await chat.send("iki")).messages;
    expect(ok.duration_ms).toBe(8200);
    expect(JSON.parse(ok.usage_json!)).toEqual({ input_tokens: 11978, output_tokens: 74 });
    expect(ok.finished_at).not.toBeNull();
    expect(failed.error_kind).toBe("rate_limit");
  });

  it("lists chats newest first and opens a past day's read-only", async () => {
    const yesterday = createChat(db, new Date(Date.now() - 86_400_000));
    db.prepare("INSERT INTO messages (session_id, role, content, status, created_at) VALUES (?, 'user', 'Dünkü soru', 'done', ?)")
      .run(yesterday.id, new Date(Date.now() - 86_400_000).toISOString());
    db.prepare("UPDATE sessions SET title = 'Dünkü soru' WHERE id = ?").run(yesterday.id);
    const { provider } = fakeProvider(async () => process_({ stdout: "x" }));
    const chat = service(provider);
    const today = chat.state();
    expect(today.writable).toBe(true);
    expect(today.sessions.map((s) => s.id)).toEqual([today.sessionId, yesterday.id]);
    expect(today.sessions[1].title).toBe("Dünkü soru");
    const past = chat.state(yesterday.id);
    expect(past.writable).toBe(false);
    expect(past.messages[0].content).toBe("Dünkü soru");
    await expect(chat.send("devam", yesterday.id)).rejects.toThrow(/yeni bir sohbet/);
  });

  it("opens a new chat, reusing an empty one, and keeps chats apart", async () => {
    const { provider, prompts } = fakeProvider(async () => process_({ stdout: "Tamam." }));
    const chat = service(provider);
    const first = chat.state().sessionId;
    expect(chat.newChat().sessionId).toBe(first); // still empty: no pile of blank chats
    await chat.send("Birinci sohbet", first);
    const second = chat.newChat().sessionId;
    expect(second).not.toBe(first);
    await chat.send("İkinci sohbet", second);
    expect(prompts[1]).not.toContain("Birinci sohbet");
    expect(chat.state(first).messages).toHaveLength(2);
    expect(chat.state().sessionId).toBe(second);
  });

  it("uses the selected model and effort, and refuses ones the catalog does not offer", async () => {
    const { provider, choices } = fakeProvider(async () => process_({ stdout: "Tamam." }));
    const chat = service(provider);
    await chat.setSelection({ provider: "fake", model: "big-model", effort: "high" });
    const answer = (await chat.send("Selam")).messages.at(-1)!;
    expect(choices[0]).toEqual({ provider: "fake", model: "big-model", effort: "high" });
    expect(answer.model).toBe("big-model-high");
    await expect(chat.setSelection({ provider: "fake", model: "big-model", effort: "low" })).rejects.toBeInstanceOf(UserError);
    expect(service(provider).selection().model).toBe("big-model");
  });

  it("retry asks the last question again and keeps the earlier answer", async () => {
    let call = 0;
    const { provider, prompts } = fakeProvider(async () =>
      ++call === 1 ? process_({ exitCode: 1, stderr: "429 Too Many Requests" }) : process_({ stdout: "Şimdi oldu." }));
    const chat = service(provider);
    await chat.send("Kadıköy 3+1");
    const after = await chat.retry();
    expect(after.messages.map((m) => [m.role, m.status])).toEqual([
      ["user", "done"], ["assistant", "failed"], ["assistant", "done"],
    ]);
    expect(prompts[1]).toMatch(/Danışmanın yeni mesajı:\nKadıköy 3\+1$/);
    expect(prompts[1]).not.toContain("Bu sohbetin son kısmı");
  });

  it("rejects empty and over-long messages", async () => {
    const { provider } = fakeProvider(async () => process_({ stdout: "x" }));
    const chat = service(provider);
    await expect(chat.send("   ")).rejects.toBeInstanceOf(UserError);
    await expect(chat.send("a".repeat(20_001))).rejects.toBeInstanceOf(UserError);
  });

  it("marks answers left running by a crash as failed", async () => {
    const session = currentChat(db);
    db.prepare("INSERT INTO messages (session_id, role, content, status, created_at) VALUES (?, 'assistant', '', 'running', ?)")
      .run(session.id, new Date().toISOString());
    expect(failStaleRunning(db)).toBe(1);
  });
});

describe("buildPrompt", () => {
  const msg = (role: Message["role"], content: string, status: Message["status"] = "done") =>
    ({ role, content, status }) as Message;

  it("keeps the newest messages within the character limit and skips failed ones", () => {
    const old = msg("user", "eski ".repeat(100));
    const failed = msg("assistant", "hata", "failed");
    const recent = msg("user", "yeni");
    const prompt = buildPrompt("ROL", [old, failed, recent], "soru", { maxMessages: 12, maxChars: 50 });
    expect(prompt).toContain("Danışman: yeni");
    expect(prompt).not.toContain("eski");
    expect(prompt).not.toContain("hata");
  });
});
