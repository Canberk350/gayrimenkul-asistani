// The hidden state the AI adds to the end of every answer (PROMPT.md 4.3). It is what the next AI
// needs if this one runs out: which house, which customer, which files, what is half done.
// The code takes it out of the answer, checks it and saves it. The user never sees it.
// A broken or missing state keeps the last valid one.

export interface ConversationState {
  /** What is being worked on, e.g. "Bornova Kazımdirik 3+1 satılık daire için ilan". */
  konu?: string;
  /** Known facts about the listing: konum, oda, fiyat, brüt_m2... */
  ilan?: Record<string, string | number>;
  /** Files made or used in this chat. */
  dosyalar?: string[];
  /** A job left half done, so the next AI does not start over or repeat it. */
  yarim_is?: string | null;
  /** Anything else worth carrying over: the user's wishes, decisions. */
  notlar?: string[];
}

// ```durum  { ... }  ```   (also accepts ```json durum and a trailing <durum>...</durum>)
const BLOCK = /```[ \t]*(?:json[ \t]+)?durum[ \t]*\r?\n([\s\S]*?)\r?\n?[ \t]*```/gi;
// An AI may garble the word or forget the marks; the object itself, at the very end, is still ours.
const LOOSE = /(?:^|\r?\n)(?:[ \t]*`{0,3}[ \t]*(?:json)?[ \t]*(?:d\S{2,6})?[ \t]*\r?\n)?[ \t]*(\{\s*"(?:konu|ilan|dosyalar|yarim_is|notlar)"[\s\S]*\})\s*`{0,3}\s*$/i;
const TAG = /<durum>([\s\S]*?)<\/durum>/gi;

const str = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;

/** A clean copy with only known keys and bounded sizes; null if nothing usable is left. */
export function validateState(raw: unknown, maxChars: number): ConversationState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: ConversationState = {};
  const konu = str(r.konu, 300);
  if (konu) out.konu = konu;
  if (r.ilan && typeof r.ilan === "object" && !Array.isArray(r.ilan)) {
    const ilan: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(r.ilan as Record<string, unknown>).slice(0, 25)) {
      const key = k.trim().slice(0, 40);
      if (!key) continue;
      if (typeof v === "number" && Number.isFinite(v)) ilan[key] = v;
      else if (typeof v === "string" && v.trim()) ilan[key] = v.trim().slice(0, 200);
    }
    if (Object.keys(ilan).length > 0) out.ilan = ilan;
  }
  if (Array.isArray(r.dosyalar)) {
    const files = r.dosyalar.flatMap((f) => str(f, 300) ?? []).slice(0, 30);
    if (files.length > 0) out.dosyalar = files;
  }
  if (r.yarim_is === null) out.yarim_is = null;
  else {
    const half = str(r.yarim_is, 500);
    if (half) out.yarim_is = half;
  }
  if (Array.isArray(r.notlar)) {
    const notes = r.notlar.flatMap((n) => str(n, 300) ?? []).slice(0, 10);
    if (notes.length > 0) out.notlar = notes;
  }
  if (Object.keys(out).length === 0) return null;
  return JSON.stringify(out).length <= maxChars ? out : null;
}

export interface Extracted {
  /** The answer without any state block: what the user sees. */
  rest: string;
  /** The last valid state in the answer, or null. */
  state: ConversationState | null;
  /** A state block was there but could not be used. */
  invalid: boolean;
}

/** Takes every state block out of the answer, valid or not, so none is ever shown. */
export function extractState(text: string, maxChars: number): Extracted {
  const found = [...text.matchAll(BLOCK), ...text.matchAll(TAG)].sort((a, b) => a.index - b.index);
  const bodies = found.map((m) => m[1]);
  let left = text.replace(BLOCK, "").replace(TAG, "");
  const loose = LOOSE.exec(left);
  if (loose) {
    bodies.push(loose[1]);
    left = left.slice(0, loose.index);
  }
  const rest = left.replace(/\n{3,}/g, "\n\n").trim();
  if (bodies.length === 0) return { rest, state: null, invalid: false };
  for (const body of bodies.toReversed()) {
    try {
      const state = validateState(JSON.parse(body.trim()), maxChars);
      if (state) return { rest, state, invalid: false };
    } catch {
      // Try an earlier block.
    }
  }
  return { rest, state: null, invalid: true };
}

/** The state as the next AI reads it. */
export function stateForPrompt(state: ConversationState | null): string {
  if (!state) return "";
  return `Bu sohbetin şu ana kadarki durumu (önceki cevaplardan, doğrulanmış):\n${JSON.stringify(state, null, 2)}`;
}
