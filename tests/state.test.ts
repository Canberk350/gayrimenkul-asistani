import { describe, expect, it } from "vitest";
import { extractState, stateForPrompt, validateState } from "../src/lib/state";

describe("hidden state", () => {
  it("takes the state block out of the answer and keeps only known keys", () => {
    const text = 'İlan hazır.\n\n```durum\n{"konu": "Bornova 3+1", "ilan": {"oda": "3+1", "brut_m2": 140, "x": {"a": 1}}, "sifre": "1234", "dosyalar": ["a.md", 5]}\n```\n';
    const { rest, state, invalid } = extractState(text, 3000);
    expect(rest).toBe("İlan hazır.");
    expect(invalid).toBe(false);
    expect(state).toEqual({ konu: "Bornova 3+1", ilan: { oda: "3+1", brut_m2: 140 }, dosyalar: ["a.md"] });
  });

  it("removes broken blocks too, and reports them", () => {
    const { rest, state, invalid } = extractState('Tamam.\n```durum\n{"konu": \n```', 3000);
    expect(rest).toBe("Tamam.");
    expect(state).toBeNull();
    expect(invalid).toBe(true);
  });

  it("accepts the json-tagged and <durum> forms and uses the last valid block", () => {
    expect(extractState('a\n```json durum\n{"konu": "bir"}\n```', 3000).state).toEqual({ konu: "bir" });
    const two = extractState('a <durum>{"konu": "eski"}</durum>\n```durum\n{"konu": "yeni"}\n```', 3000);
    expect(two.state).toEqual({ konu: "yeni" });
    expect(two.rest).toBe("a");
  });

  it("hides a state whose mark an AI garbled or left out", () => {
    // Seen from ChatGPT on 26 December 2026.
    const seen = 'Hangisini göndereyim?\n\n- `a.mp4`\n\n dur\u06C7m\n{"konu":"Video gönderme","dosyalar":[]}\n```';
    expect(extractState(seen, 3000)).toEqual({ rest: "Hangisini göndereyim?\n\n- `a.mp4`", state: { konu: "Video gönderme" }, invalid: false });
    expect(extractState('Tamam.\n{"konu": "x"}', 3000).rest).toBe("Tamam.");
    expect(extractState('Örnek:\n{"ad": "x"}', 3000).rest).toBe('Örnek:\n{"ad": "x"}');
  });

  it("an answer without a block leaves the state alone", () => {
    expect(extractState("Merhaba.", 3000)).toEqual({ rest: "Merhaba.", state: null, invalid: false });
  });

  it("rejects states that are too big, empty or not objects", () => {
    expect(validateState({ notlar: ["x".repeat(300), "y".repeat(300)] }, 100)).toBeNull();
    expect(validateState({}, 3000)).toBeNull();
    expect(validateState([1, 2], 3000)).toBeNull();
    expect(validateState("konu", 3000)).toBeNull();
    expect(validateState({ yarim_is: null }, 3000)).toEqual({ yarim_is: null });
  });

  it("is given to the next AI as plain JSON", () => {
    expect(stateForPrompt(null)).toBe("");
    expect(stateForPrompt({ konu: "x" })).toContain('"konu": "x"');
  });
});
