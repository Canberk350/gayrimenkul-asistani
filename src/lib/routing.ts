import type { AppConfig, RoutingConfig, Tier } from "./config";
import type { Choice } from "./providers/types";

// Which AI answers a message (PROMPT.md 4.2 and 4.4). Stay with one provider until its allowance
// runs out, then move to the next in config order. Only a quota error marks a provider as used up.

/** "auto" follows the config order and light/strong rules; "manual" starts with the user's pick. */
export type Selection =
  | { mode: "auto" }
  | { mode: "manual"; provider: string; model: string; effort: string };

export interface ProviderStatusRow {
  provider: string;
  status: "ready" | "quota_exhausted" | "login_required" | "unavailable";
  resets_at: string | null;
  last_error: string | null;
  updated_at: string;
}

export interface Candidate {
  provider: string;
  choice: Choice;
  tier: Tier;
}

/** Old saved selections had no mode: they were manual picks. */
export function normalizeSelection(raw: unknown): Selection {
  const s = raw as { mode?: unknown; provider?: unknown; model?: unknown; effort?: unknown } | undefined;
  if (s && typeof s.provider === "string" && typeof s.model === "string" && typeof s.effort === "string" && s.mode !== "auto") {
    return { mode: "manual", provider: s.provider, model: s.model, effort: s.effort };
  }
  return { mode: "auto" };
}

/** Light for short, plain messages; strong for files, attachments, long text or listed keywords. */
export function tierFor(text: string, routing: RoutingConfig, extra: { attachments: number; customer: string | null }): Tier {
  if (text.length >= routing.strongMinChars) return "strong";
  if (routing.strongWithAttachments && extra.attachments > 0) return "strong";
  if (routing.strongWithCustomer && extra.customer) return "strong";
  const lower = text.toLocaleLowerCase("tr-TR");
  if (routing.strongKeywords.some((k) => lower.includes(k.toLocaleLowerCase("tr-TR")))) return "strong";
  return "light";
}

/** Used up and not yet reset. Without a known reset time, it rests for a configured while. */
export function isExhausted(row: ProviderStatusRow | undefined, now: Date, retryMinutes: number): boolean {
  if (!row || row.status !== "quota_exhausted") return false;
  if (row.resets_at) return now.getTime() < Date.parse(row.resets_at);
  return now.getTime() - Date.parse(row.updated_at) < retryMinutes * 60_000;
}

/** The providers to try, in order, for this message. */
export function planCandidates(
  config: Pick<AppConfig, "order" | "switching" | "providers">,
  selection: Selection,
  tier: Tier,
  statuses: ProviderStatusRow[],
  installed: (id: string) => boolean,
  now: Date = new Date(),
): { candidates: Candidate[]; exhausted: string[] } {
  const byId = new Map(statuses.map((s) => [s.provider, s]));
  const usable = (id: string) => installed(id) && !isExhausted(byId.get(id), now, config.switching.unknownResetRetryMinutes);
  const exhausted = config.order.filter((id) => installed(id) && !usable(id));
  const candidates: Candidate[] = [];
  if (selection.mode === "manual" && config.providers[selection.provider] && usable(selection.provider)) {
    candidates.push({ provider: selection.provider, choice: { model: selection.model, effort: selection.effort }, tier });
  }
  for (const id of config.order) {
    if (candidates.some((c) => c.provider === id) || !usable(id)) continue;
    const t = config.providers[id]?.tiers;
    const model = t?.[tier] ?? t?.strong;
    if (model) candidates.push({ provider: id, choice: { model: model.model, effort: model.effort }, tier });
  }
  return { candidates, exhausted };
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/**
 * A reset time in an error message, as an ISO string. Real quota texts were not seen yet
 * (docs/research.md); these cover the usual shapes: an ISO time, "try again in 3 days 4 hours",
 * "resets in 45 minutes", "at 5:30 PM", "on Jan 3".
 */
export function parseResetTime(text: string, now: Date = new Date()): string | null {
  const iso = /\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)/.exec(text);
  if (iso) {
    const t = Date.parse(iso[1].replace(" ", "T"));
    if (!Number.isNaN(t) && t > now.getTime()) return new Date(t).toISOString();
  }
  const rel = /(?:try again|reset[s]?|available|again)\s+in\s+((?:\d+\s*(?:days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b[\s,and]*)+)/i.exec(text);
  if (rel) {
    let ms = 0;
    for (const [, n, unit] of rel[1].matchAll(/(\d+)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi)) {
      const u = unit.toLowerCase();
      const k = u.startsWith("d") ? 86_400_000 : u.startsWith("h") ? 3_600_000 : u.startsWith("m") ? 60_000 : 1000;
      ms += Number(n) * k;
    }
    if (ms > 0) return new Date(now.getTime() + ms).toISOString();
  }
  const on = /\b(?:on|until|after)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})/i.exec(text);
  if (on) {
    const d = new Date(now.getFullYear(), MONTHS[on[1].toLowerCase()], Number(on[2]));
    if (d.getTime() < now.getTime()) d.setFullYear(d.getFullYear() + 1);
    return d.toISOString();
  }
  return null;
}

const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d);

/** "1 Ocak'a", "3 Eylül'e": the dative suffix follows the month's last vowel. */
function untilDate(iso: string): string {
  const text = new Date(iso).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long" });
  return /(Eylül|Ekim)$/.test(text) ? `${text}'e` : `${text}'a`;
}

/** "Gemini'nin hakkı 1 Ocak'a kadar doldu, ChatGPT ile devam ediyoruz." (PROMPT.md part 9) */
export function quotaNotice(label: string, resetsAt: string | null, next: string | null, now: Date = new Date()): string {
  const owner = possessive(label);
  const head = !resetsAt
    ? `${owner} hakkı şimdilik doldu`
    : dayKey(new Date(resetsAt)) === dayKey(now)
      ? `${owner} bugünlük hakkı doldu`
      : `${owner} hakkı ${untilDate(resetsAt)} kadar doldu`;
  return next ? `${head}, ${next} ile devam ediyoruz.` : `${head}.`;
}

/** Turkish genitive for the three names in use: Gemini'nin, ChatGPT'nin, Grok'un. */
export function possessive(label: string): string {
  const known: Record<string, string> = { Gemini: "Gemini'nin", ChatGPT: "ChatGPT'nin", Grok: "Grok'un" };
  return known[label] ?? `${label}'in`;
}

/** The earliest time any used-up provider comes back, if known. */
export function earliestReset(statuses: ProviderStatusRow[]): string | null {
  const times = statuses.filter((s) => s.status === "quota_exhausted" && s.resets_at).map((s) => s.resets_at as string).sort();
  return times[0] ?? null;
}

/** "bugün 14:30", "yarın 09:00" or "1 Ocak 13:00", in Istanbul time. */
export function readableTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
  if (dayKey(d) === dayKey(now)) return `bugün ${time}`;
  if (dayKey(d) === dayKey(new Date(now.getTime() + 86_400_000))) return `yarın ${time}`;
  return `${d.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long" })} ${time}`;
}
