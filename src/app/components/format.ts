// Turkish date and number formatting for the screens.

/** "2026-12-25" as a local date (date-only strings would otherwise parse as UTC). */
function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function dayLabel(day: string): string {
  const date = parseDay(day);
  const today = parseDay(todayKey());
  const diff = Math.round((today.getTime() - date.getTime()) / 86_400_000);
  if (diff === 0) return "Bugün";
  if (diff === 1) return "Dün";
  return date.toLocaleDateString("tr-TR", { day: "numeric", month: "long", ...(diff > 300 ? { year: "numeric" } : {}) });
}

/** How far back a day lies, for the list of chats. The first two stand open. */
const SPANS: [name: string, days: number][] = [["Bugün", 0], ["Dün", 1], ["Önceki gün", 2], ["Son 1 hafta", 7], ["Son 1 ay", 30], ["Geçmiş işler", Infinity]];
export const OPEN_SPANS = ["Bugün", "Dün"];

/** Chats under "Bugün", "Dün", … "Geçmiş işler", each in the order they came; empty ones are left out. */
export function bySpan<T extends { day: string }>(items: T[], today = todayKey()): [span: string, items: T[]][] {
  const groups = SPANS.map(([name]): [string, T[]] => [name, []]);
  for (const item of items) {
    const ago = Math.round((parseDay(today).getTime() - parseDay(item.day).getTime()) / 86_400_000);
    groups[SPANS.findIndex(([, days]) => ago <= days)][1].push(item);
  }
  return groups.filter(([, list]) => list.length > 0);
}

export function clock(iso: string | null): string {
  return iso ? new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" }) : "";
}

export function seconds(ms: number | null): string {
  if (ms === null) return "";
  return ms < 10_000 ? `${(ms / 1000).toFixed(1).replace(".", ",")} sn` : `${Math.round(ms / 1000)} sn`;
}

export function count(n: number | undefined): string {
  return n === undefined ? "–" : n.toLocaleString("tr-TR");
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

/** A long title cut at a word, for the top bar. The full text is in the tooltip. */
export function shorten(text: string, max = 28): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}
