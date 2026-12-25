import { describe, expect, it } from "vitest";
import {
  isExhausted, normalizeSelection, parseResetTime, planCandidates, quotaNotice, readableTime, tierFor,
  type ProviderStatusRow,
} from "../src/lib/routing";

const NOW = new Date("2026-12-26T09:00:00Z"); // 12:00 in Istanbul

const routing = { strongMinChars: 400, strongWithAttachments: true, strongWithCustomer: false, strongKeywords: ["ilan", "Sosyal Medya"] };
const tiers = (model: string) => ({ light: { model: `${model}-l`, effort: "low" }, strong: { model: `${model}-s`, effort: "high" } });
const config = {
  order: ["agy", "codex", "grok"],
  switching: { unknownResetRetryMinutes: 180 },
  providers: {
    agy: { label: "Gemini", command: "agy", timeoutMs: 1, args: [], readsFiles: true, tiers: tiers("g") },
    codex: { label: "ChatGPT", command: "codex", timeoutMs: 1, args: [], readsFiles: false, tiers: tiers("c") },
    grok: { label: "Grok", command: "grok", timeoutMs: 1, args: [], readsFiles: true, tiers: tiers("q") },
  },
};
const used = (provider: string, resets_at: string | null, updated_at = NOW.toISOString()): ProviderStatusRow =>
  ({ provider, status: "quota_exhausted", resets_at, last_error: null, updated_at });

describe("light and strong models", () => {
  it("picks strong for long text, attachments and keywords, light otherwise", () => {
    const plain = { attachments: 0, customer: null };
    expect(tierFor("Merhaba, nasılsın?", routing, plain)).toBe("light");
    expect(tierFor("x".repeat(400), routing, plain)).toBe("strong");
    expect(tierFor("şuna bak", routing, { attachments: 1, customer: null })).toBe("strong");
    expect(tierFor("İLAN metni lazım", routing, plain)).toBe("strong");
    expect(tierFor("sosyal medya için", routing, plain)).toBe("strong");
    expect(tierFor("selam", routing, { attachments: 0, customer: "SELİN AKTAŞ" })).toBe("light");
  });
});

describe("which AI answers", () => {
  const all = () => true;

  it("follows the config order with the tier's model", () => {
    const { candidates } = planCandidates(config, { mode: "auto" }, "strong", [], all, NOW);
    expect(candidates.map((c) => [c.provider, c.choice.model, c.choice.effort])).toEqual([
      ["agy", "g-s", "high"], ["codex", "c-s", "high"], ["grok", "q-s", "high"],
    ]);
  });

  it("puts a manual pick first and skips used-up and missing AIs", () => {
    const manual = { mode: "manual" as const, provider: "grok", model: "grok-4.7", effort: "xhigh" };
    const { candidates, exhausted } = planCandidates(config, manual, "light", [used("agy", "2027-01-01T10:00:00Z")], all, NOW);
    expect(candidates.map((c) => c.provider)).toEqual(["grok", "codex"]);
    expect(candidates[0].choice).toEqual({ model: "grok-4.7", effort: "xhigh" });
    expect(exhausted).toEqual(["agy"]);
    expect(planCandidates(config, { mode: "auto" }, "light", [], (id) => id !== "codex", NOW).candidates.map((c) => c.provider))
      .toEqual(["agy", "grok"]);
  });

  it("an AI is used up until its reset, or for a while when the reset is unknown", () => {
    expect(isExhausted(used("agy", "2026-12-26T10:00:00Z"), NOW, 180)).toBe(true);
    expect(isExhausted(used("agy", "2026-12-26T08:59:00Z"), NOW, 180)).toBe(false);
    expect(isExhausted(used("agy", null, "2026-12-26T07:00:00Z"), NOW, 180)).toBe(true);
    expect(isExhausted(used("agy", null, "2026-12-26T05:00:00Z"), NOW, 180)).toBe(false);
    expect(isExhausted({ ...used("agy", null), status: "login_required" }, NOW, 180)).toBe(false);
    expect(isExhausted(undefined, NOW, 180)).toBe(false);
  });

  it("reads old saved selections as manual picks", () => {
    expect(normalizeSelection({ provider: "agy", model: "gemini-helium", effort: "low" }))
      .toEqual({ mode: "manual", provider: "agy", model: "gemini-helium", effort: "low" });
    expect(normalizeSelection({ mode: "auto", provider: "agy", model: "m", effort: "low" })).toEqual({ mode: "auto" });
    expect(normalizeSelection(undefined)).toEqual({ mode: "auto" });
    expect(normalizeSelection({ provider: 3 })).toEqual({ mode: "auto" });
  });
});

describe("reset times in error messages", () => {
  it("reads ISO times, durations and dates", () => {
    expect(parseResetTime("Resets at 2027-01-01T10:00:00Z", NOW)).toBe("2027-01-01T10:00:00.000Z");
    expect(parseResetTime("Please try again in 3 days 4 hours.", NOW)).toBe("2026-12-29T13:00:00.000Z");
    expect(parseResetTime("limit resets in 45 minutes", NOW)).toBe("2026-12-26T09:45:00.000Z");
    expect(parseResetTime("available again on Jan 3", NOW)).toMatch(/^2027-01-0[23]T/);
    expect(parseResetTime("quota exceeded", NOW)).toBeNull();
    expect(parseResetTime("happened at 2020-01-01T00:00:00Z", NOW)).toBeNull(); // a past time is not a reset
  });
});

describe("the notice the user reads", () => {
  it("is plain Turkish with the right suffixes", () => {
    expect(quotaNotice("Gemini", "2027-01-01T10:00:00Z", "ChatGPT", NOW)).toBe("Gemini'nin hakkı 1 Ocak'a kadar doldu, ChatGPT ile devam ediyoruz.");
    expect(quotaNotice("ChatGPT", "2026-12-26T15:00:00Z", "Grok", NOW)).toBe("ChatGPT'nin bugünlük hakkı doldu, Grok ile devam ediyoruz.");
    expect(quotaNotice("Grok", null, null, NOW)).toBe("Grok'un hakkı şimdilik doldu.");
    expect(quotaNotice("Gemini", "2027-09-03T10:00:00Z", null, NOW)).toBe("Gemini'nin hakkı 3 Eylül'e kadar doldu.");
    expect(quotaNotice("Gemini", "2027-10-03T10:00:00Z", null, NOW)).toBe("Gemini'nin hakkı 3 Ekim'e kadar doldu.");
  });

  it("writes times in Istanbul time", () => {
    expect(readableTime("2026-12-26T11:00:00Z", NOW)).toBe("bugün 14:00");
    expect(readableTime("2026-12-27T06:30:00Z", NOW)).toBe("yarın 09:30");
    expect(readableTime("2027-01-01T10:00:00Z", NOW)).toBe("1 Ocak 13:00");
  });
});
