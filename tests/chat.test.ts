import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UserError, buildPrompt, createChatService, plainFileLinks } from "../src/lib/chat";
import { openDb, type Db } from "../src/lib/db";
import {
  createChat, currentChat, displayTitle, failStaleRunning, getProviderStatuses, getSessionState, localDay, type Message,
} from "../src/lib/db/queries";
import type { ProviderCatalog } from "../src/lib/models";
import { loadOffice } from "../src/lib/office";
import { classifyCommon } from "../src/lib/providers/classify";
import type { Choice, ProcessResult, Provider } from "../src/lib/providers/types";

const process_ = (over: Partial<ProcessResult> = {}): ProcessResult => ({
  exitCode: 0, stdout: "", stderr: "", ms: 5, timedOut: false, cancelled: false, ...over,
});

/** A provider whose next result the test decides. The answer is carried in stdout. */
function fakeProvider(next: (prompt: string, signal: AbortSignal) => Promise<ProcessResult>, id = "fake", label = "Gemini") {
  const prompts: string[] = [];
  const choices: Choice[] = [];
  const provider: Provider = {
    id,
    label,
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

const history = { maxMessages: 12, maxChars: 12000, eventSummaryMax: 15, stateMaxChars: 3000 };
const routing = { strongMinChars: 400, strongWithAttachments: true, strongWithCustomer: false, strongKeywords: ["ilan", "rapor"] };

/** The config the app reads, with the given providers in this order. */
function testConfig(providers: Provider[]) {
  return {
    order: providers.map((p) => p.id), routing, history, switching: { unknownResetRetryMinutes: 180 },
    providers: Object.fromEntries(providers.map((p) => [p.id, {
      label: p.label, command: p.id, timeoutMs: 1000, args: [], readsFiles: true,
      tiers: { light: { model: "test-model", effort: "medium" }, strong: { model: "big-model", effort: "high" } },
    }])),
  };
}

/** The service as the app builds it, with these providers in config order. */
function serviceWith(providers: Provider[], extra: Partial<Parameters<typeof createChatService>[0]> = {}) {
  return createChatService({
    db, role: "ROL", isOnline: async () => true,
    config: testConfig(providers),
    providerFor: (id) => providers.find((p) => p.id === id)!,
    loadCatalog: async () => fakeCatalog,
    ...extra,
  });
}

function service(provider: Provider, isOnline: () => Promise<boolean> = async () => true) {
  return serviceWith([provider], { isOnline });
}

let dir: string;
let db: Db;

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
  it("shows file names instead of local file links", () => {
    expect(plainFileLinks("[bilgi.txt](file:///C:/Users/X/%C4%B0LAN/bilgi.txt) ve [site](https://a.com)"))
      .toBe("bilgi.txt ve [site](https://a.com)");
  });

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

  it("titles a chat by topic on its day and by its start date after that, and lets old chats continue", async () => {
    const yesterday = createChat(db, new Date(Date.now() - 86_400_000));
    db.prepare("INSERT INTO messages (session_id, role, content, status, created_at) VALUES (?, 'user', 'Dünkü soru', 'done', ?)")
      .run(yesterday.id, new Date(Date.now() - 86_400_000).toISOString());
    db.prepare("UPDATE sessions SET title = 'Dünkü soru' WHERE id = ?").run(yesterday.id);
    const { provider } = fakeProvider(async () => process_({ stdout: "x" }));
    const chat = service(provider);
    await chat.send("Bugünkü konu");
    const today = chat.state();
    expect(today.title).toBe("Bugünkü konu");
    expect(today.sessions.map((s) => s.id)).toEqual([today.sessionId, yesterday.id]);
    const dateTitle = displayTitle(yesterday, localDay());
    expect(dateTitle).toMatch(/^\d{1,2} \S+ \d{4}$/);
    expect(today.sessions[1]).toMatchObject({ title: dateTitle, topic: "Dünkü soru" });

    // Yesterday's chat can be continued; it keeps its date title.
    const past = await chat.send("devam ediyorum", yesterday.id);
    expect(past.sessionId).toBe(yesterday.id);
    expect(past.title).toBe(dateTitle);
    expect(past.topic).toBe("Dünkü soru");
    expect(past.messages.map((m) => m.content)).toEqual(["Dünkü soru", "devam ediyorum", "x"]);
  });

  it("writes the date in Turkish, with the start time when a day has several chats", () => {
    const s = { day: "2026-12-25", title: "Kadıköy ilanı", created_at: "2026-12-25T11:30:00Z" };
    expect(displayTitle(s, "2026-12-25")).toBe("Kadıköy ilanı");
    expect(displayTitle(s, "2026-12-26")).toBe("25 Aralık 2026");
    expect(displayTitle(s, "2026-12-26", 2)).toBe("25 Aralık 2026 · 14:30");
    expect(displayTitle({ ...s, title: null }, "2026-12-25")).toBeNull();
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
    expect(choices[0]).toEqual({ model: "big-model", effort: "high" });
    expect(answer.model).toBe("big-model-high");
    await expect(chat.setSelection({ provider: "fake", model: "big-model", effort: "low" })).rejects.toBeInstanceOf(UserError);
    expect(service(provider).selection()).toEqual({ mode: "manual", provider: "fake", model: "big-model", effort: "high" });
    expect(await chat.setSelection({ mode: "auto" })).toEqual({ mode: "auto" });
    await chat.send("Selam");
    expect(choices[1]).toEqual({ model: "test-model", effort: "medium" });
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

// Phase 2: moving to the next AI when one runs out (PROMPT.md 4.2-4.4).
describe("switching between AIs", () => {
  const NOW = new Date("2026-12-26T09:00:00Z");
  const QUOTA = process_({ exitCode: 1, stderr: "Error: You have reached your weekly limit. Resets at 2027-01-01T10:00:00Z" });
  const STATE = '```durum\n{"konu": "Bornova 3+1 satılık daire", "ilan": {"konum": "İzmir Bornova", "oda": "3+1", "fiyat": "5.000.000 TL"}, "yarim_is": null}\n```';
  const answer = (text: string) => process_({ stdout: text });

  it("moves to the next AI on a quota error, says so plainly, and the new AI knows the house", async () => {
    let geminiCalls = 0;
    const gemini = fakeProvider(async () => (++geminiCalls === 1 ? answer(`Not aldım, Bornova'daki daire.\n\n${STATE}`) : QUOTA), "agy", "Gemini");
    const chatgpt = fakeProvider(async () => answer("Bornova'daki 3+1 için Instagram metni: ..."), "codex", "ChatGPT");
    const chat = serviceWith([gemini.provider, chatgpt.provider], { now: () => NOW });

    await chat.send("Bornova'da 3+1 satılık daire, fiyatı 5 milyon.");
    const state = await chat.send("Şimdi Instagram için kısa bir metin yaz.");

    expect(state.messages.map((m) => [m.role, m.status, m.provider])).toEqual([
      ["user", "done", null],
      ["assistant", "done", "agy"],
      ["user", "done", null],
      ["notice", "done", "agy"],
      ["assistant", "done", "codex"],
    ]);
    expect(state.messages[3].content).toBe("Gemini'nin hakkı 1 Ocak'a kadar doldu, ChatGPT ile devam ediyoruz.");
    // The hidden state never reaches the screen, and it is what the new AI is told.
    expect(state.messages[1].content).toBe("Not aldım, Bornova'daki daire.");
    expect(JSON.stringify(state)).not.toContain("```durum");
    const handed = chatgpt.prompts[0];
    expect(handed).toContain('"konum": "İzmir Bornova"');
    expect(handed).toContain("Danışman: Bornova'da 3+1 satılık daire, fiyatı 5 milyon.");
    expect(handed).toContain("Asistan: Not aldım, Bornova'daki daire.");
    expect(handed).toContain("sen devralıyorsun");
    expect(handed).toMatch(/Danışmanın yeni mesajı:\nŞimdi Instagram için kısa bir metin yaz\.$/);

    const [status] = getProviderStatuses(db);
    expect(status).toMatchObject({ provider: "agy", status: "quota_exhausted", resets_at: "2027-01-01T10:00:00.000Z" });
    expect(state.providers.find((p) => p.id === "agy")).toMatchObject({ exhausted: true });

    // Until the reset, Gemini is not even tried; the switch shows in the event summary.
    await chat.send("Teşekkürler.");
    expect(geminiCalls).toBe(2);
    expect(chatgpt.prompts[1]).toContain("Gemini'nin kullanım hakkı doldu, ChatGPT devraldı");
  });

  it("goes back to the first AI after its reset time", async () => {
    let now = NOW;
    let geminiCalls = 0;
    const gemini = fakeProvider(async () => (++geminiCalls === 1 ? QUOTA : answer("Gemini geri döndü.")), "agy", "Gemini");
    const chatgpt = fakeProvider(async () => answer("ChatGPT cevabı."), "codex", "ChatGPT");
    const chat = serviceWith([gemini.provider, chatgpt.provider], { now: () => now });
    await chat.send("bir");
    now = new Date("2027-01-01T10:01:00Z");
    const last = (await chat.send("iki")).messages.at(-1)!;
    expect(last.provider).toBe("agy");
    expect(getProviderStatuses(db)[0].status).toBe("ready");
  });

  it("a network error does not mark the AI as used up and does not switch", async () => {
    const gemini = fakeProvider(async () => process_({ exitCode: 1, stderr: "getaddrinfo ENOTFOUND api.example" }), "agy", "Gemini");
    const chatgpt = fakeProvider(async () => answer("x"), "codex", "ChatGPT");
    const chat = serviceWith([gemini.provider, chatgpt.provider], { now: () => NOW });
    const state = await chat.send("Selam");
    expect(state.messages.at(-1)).toMatchObject({ role: "assistant", status: "failed", error_kind: "network" });
    expect(chatgpt.prompts).toHaveLength(0);
    expect(getProviderStatuses(db)).toEqual([]);
    await chat.send("Tekrar selam");
    expect(gemini.prompts).toHaveLength(2);
  });

  it("hands one message to the next AI when the first stays busy, without marking it used up", async () => {
    let call = 0;
    const gemini = fakeProvider(async () => (++call === 1 ? process_({ exitCode: null, overloaded: true }) : answer("Döndüm.")), "agy", "Gemini");
    const chatgpt = fakeProvider(async () => answer("ChatGPT cevabı."), "codex", "ChatGPT");
    const chat = serviceWith([gemini.provider, chatgpt.provider], { now: () => NOW });
    const state = await chat.send("Selam");
    expect(state.messages.map((m) => m.content)).toEqual(["Selam", "Gemini şu an çok yoğun, bu mesajı ChatGPT cevaplıyor.", "ChatGPT cevabı."]);
    expect(state.providers.every((p) => !p.exhausted)).toBe(true);
    expect((await chat.send("bir daha")).messages.at(-1)!.provider).toBe("agy");
  });

  it("other work has a time limit only while an AI that sees the files can take over", async () => {
    const quicks: unknown[] = [];
    const watch = (p: Provider): Provider => ({ ...p, run: (prompt, choice, signal, context) => { quicks.push(context?.quick); return p.run(prompt, choice, signal, context); } });
    const gemini = fakeProvider(async () => process_({ exitCode: null, overloaded: true, slow: true }), "agy", "Gemini");
    const chatgpt = fakeProvider(async () => answer("Tamam."), "codex", "ChatGPT");
    const grok = fakeProvider(async () => answer("x"), "grok", "Grok");
    const all = [watch(gemini.provider), watch(chatgpt.provider), grok.provider];
    const config = testConfig(all);
    const handover = { waitMs: 1, silentMs: 1, totalMs: 1, busyMinutes: 15 };
    let at = NOW;
    const providers = { ...config.providers, grok: { ...config.providers.grok, uploadsOnly: true } };
    const office = { ...loadOffice(), root: dir, areas: [] };
    const chat = serviceWith(all, { now: () => at, office, config: { ...config, providers, routing: { ...routing, handover } } });
    const state = await chat.send("Selam");
    expect(quicks).toEqual([handover, undefined]);
    expect(state.messages.slice(1).map((m) => m.content)).toEqual(["Gemini cevabı zamanında yetiştiremedi, bu mesajı ChatGPT cevaplıyor.", "Tamam."]);
    // The next message does not wait for Gemini again, and ChatGPT is not hurried towards it.
    expect((await chat.send("bir daha")).messages.at(-1)!.provider).toBe("codex");
    expect(quicks).toEqual([handover, undefined, undefined]);
    expect([gemini.prompts.length, grok.prompts.length]).toEqual([1, 0]);
    at = new Date(NOW.getTime() + 16 * 60_000);
    await chat.send("sonra");
    expect(gemini.prompts).toHaveLength(2);
  });

  it("any other failure is handed over too, and a missing sign-in is named", async () => {
    const replies = [process_({ exitCode: null, timedOut: true }), process_({ exitCode: 1, stderr: "Error: not signed in" })];
    const gemini = fakeProvider(async () => replies.shift()!, "agy", "Gemini");
    const chatgpt = fakeProvider(async () => answer("Tamam."), "codex", "ChatGPT");
    const handover = { waitMs: 1, silentMs: 1, totalMs: 1, busyMinutes: 15 };
    const chat = serviceWith([gemini.provider, chatgpt.provider], { now: () => NOW, config: { ...testConfig([gemini.provider, chatgpt.provider]), routing: { ...routing, handover } } });
    expect((await chat.send("bir")).messages.slice(1).map((m) => m.content)).toEqual(["Gemini şu an cevap veremedi, bu mesajı ChatGPT cevaplıyor.", "Tamam."]);
    expect((await chat.send("iki")).messages.at(-2)!.content).toMatch(/^Gemini için Ayarlar'dan yeniden giriş/);
  });

  it("sharing work goes to the next AI whatever failed, and a full AI is not asked first again for a while", async () => {
    let at = NOW;
    const busy = fakeProvider(async () => process_({ exitCode: null, overloaded: true }), "agy", "Gemini");
    const signedOut = fakeProvider(async () => process_({ exitCode: 1, stderr: "Error: not signed in" }), "codex", "ChatGPT");
    const grok = fakeProvider(async () => answer("Hazır."), "grok", "Grok");
    const config = testConfig([busy.provider, signedOut.provider, grok.provider]);
    const sharing = { keywords: ["paylaş"], waitMs: 1, silentMs: 1, totalMs: 1, busyMinutes: 10 };
    const chat = serviceWith([busy.provider, signedOut.provider, grok.provider], { now: () => at, config: { ...config, routing: { ...routing, sharing } } });
    const state = await chat.send("Bu ilanı paylaş");
    expect(state.messages.slice(1).map((m) => m.content)).toEqual([
      "Gemini şu an çok yoğun, bu mesajı ChatGPT cevaplıyor.", "ChatGPT için Ayarlar'dan yeniden giriş yapmak gerekiyor, bu mesajı Grok cevaplıyor.", "Hazır.",
    ]);
    await chat.send("Bir daha paylaş");
    expect([busy, signedOut, grok].map((p) => p.prompts.length)).toEqual([1, 2, 2]);
    at = new Date(NOW.getTime() + 11 * 60_000);
    await chat.send("Şimdi paylaş");
    expect(busy.prompts).toHaveLength(2);
  });

  it("rate limits and sign-in problems do not switch either", async () => {
    let call = 0;
    const gemini = fakeProvider(async () =>
      ++call === 1 ? process_({ exitCode: 1, stderr: "429 Too Many Requests" }) : process_({ exitCode: 1, stderr: "Error: not signed in" }), "agy", "Gemini");
    const chatgpt = fakeProvider(async () => answer("x"), "codex", "ChatGPT");
    const chat = serviceWith([gemini.provider, chatgpt.provider], { now: () => NOW });
    expect((await chat.send("bir")).messages.at(-1)!.error_kind).toBe("rate_limit");
    expect((await chat.send("iki")).messages.at(-1)!.error_kind).toBe("login_required");
    expect(chatgpt.prompts).toHaveLength(0);
    expect((await chat.send("üç")).providers.every((p) => !p.exhausted)).toBe(true);
  });

  it("keeps the request when every AI is used up, then sends it again with Tekrar dene", async () => {
    let now = NOW;
    let geminiCalls = 0;
    const gemini = fakeProvider(async () => (++geminiCalls === 1 ? QUOTA : answer("Sonunda cevap.")), "agy", "Gemini");
    const chatgpt = fakeProvider(async () => process_({ exitCode: 1, stderr: "You exceeded your current usage limit, try again in 2 hours" }), "codex", "ChatGPT");
    const chat = serviceWith([gemini.provider, chatgpt.provider], { now: () => now });

    const state = await chat.send("İlan metni yaz.");
    expect(state.messages.map((m) => [m.role, m.status])).toEqual([
      ["user", "done"], ["notice", "done"], ["notice", "done"], ["assistant", "queued"],
    ]);
    expect(state.messages[2].content).toBe("ChatGPT'nin bugünlük hakkı doldu.");
    expect(state.messages[3].content).toMatch(/^Bütün yapay zekaların kullanım hakkı şimdilik doldu\. İsteğiniz kaydedildi\. İlk hak bugün 14:00 yenileniyor/);
    expect(getProviderStatuses(db).find((s) => s.provider === "codex")!.resets_at).toBe("2026-12-26T11:00:00.000Z");

    // While all are used up nothing is run; the new request is kept too.
    const waiting = await chat.send("Bir de rapor.");
    expect(waiting.messages.at(-1)!.status).toBe("queued");
    expect(geminiCalls).toBe(1);

    now = new Date("2027-01-02T00:00:00Z");
    const after = await chat.retry();
    expect(after.messages.at(-1)).toMatchObject({ role: "assistant", status: "done", content: "Sonunda cevap." });
    expect(after.messages.filter((m) => m.status === "queued")).toHaveLength(1); // the earlier one stays as it was
    expect(after.messages.at(-2)).toMatchObject({ role: "notice", status: "done" });
  });

  it("asks the CLI for the reset time when the error does not say", async () => {
    const gemini = fakeProvider(async () => process_({ exitCode: 1, stderr: "RESOURCE_EXHAUSTED" }), "agy", "Gemini");
    const chatgpt = fakeProvider(async () => answer("x"), "codex", "ChatGPT");
    const asked: string[] = [];
    const chat = serviceWith([gemini.provider, chatgpt.provider], {
      now: () => NOW, quotaResetAt: async (id) => { asked.push(id); return "2026-12-30T08:00:00.000Z"; },
    });
    const state = await chat.send("Selam");
    expect(asked).toEqual(["agy"]);
    expect(state.messages[1].content).toBe("Gemini'nin hakkı 30 Aralık'a kadar doldu, ChatGPT ile devam ediyoruz.");
  });

  it("keeps the last valid state when an answer's state is broken, and never shows it", async () => {
    let call = 0;
    const gemini = fakeProvider(async () =>
      ++call === 1 ? answer(`Tamam.\n\n${STATE}`) : answer('İkinci cevap.\n\n```durum\n{"konu": "eksik"\n```'), "agy", "Gemini");
    const chat = serviceWith([gemini.provider], { now: () => NOW });
    await chat.send("bir");
    const state = await chat.send("iki");
    expect(state.messages.at(-1)!.content).toBe("İkinci cevap.");
    expect(getSessionState<{ konu: string }>(db, state.sessionId)?.konu).toBe("Bornova 3+1 satılık daire");
    const invalid = db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'state.invalid'").get() as { n: number };
    expect(invalid.n).toBe(1);
  });

  it("uses the light model for short messages and the strong one for long work or files", async () => {
    const gemini = fakeProvider(async () => answer("x"), "agy", "Gemini");
    const chat = serviceWith([gemini.provider], { now: () => NOW });
    await chat.send("Merhaba");
    await chat.send("Bu daire için bir ilan metni hazırla");
    await chat.send("a".repeat(450));
    expect(gemini.choices.map((c) => c.model)).toEqual(["test-model", "big-model", "big-model"]);
  });
});
