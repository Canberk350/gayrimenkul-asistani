import type { Db } from "./db";
import { eventText } from "./reports";

export interface SearchResults {
  listings: { id: number; title: string; status: string }[];
  messages: { sessionId: number; day: string; snippet: string }[];
  events: { sessionId: number; day: string; text: string }[];
}

const LIMIT = 8;
const SNIPPET = 90;

/** Words of the query, each matched from its start. Never raw FTS syntax: every word is quoted. */
export function ftsQuery(text: string): string | null {
  const words = text.normalize("NFC").replaceAll("ı", "i").match(/[\p{L}\p{N}]+/gu)?.slice(0, 8);
  return words?.length ? words.map((w) => `"${w}"*`).join(" ") : null;
}

/** One character in, one out, so a place in the folded text is the same place in the original. */
const fold = (text: string) => Array.from(text, (c) => {
  const plain = c.toLocaleLowerCase("tr-TR").normalize("NFD")[0].replace("ı", "i");
  return plain.padEnd(c.length);
}).join("");

function snippet(content: string, query: string): string {
  const text = content.normalize("NFC").replace(/[*#`|>]+/g, "").replace(/\s+/g, " ").trim();
  const folded = fold(text);
  const at = Math.max(0, Math.min(...ftsWords(query).map((w) => folded.indexOf(w)).filter((i) => i >= 0), text.length));
  const start = at >= text.length ? 0 : Math.max(0, at - 30);
  return `${start > 0 ? "…" : ""}${text.slice(start, start + SNIPPET)}${start + SNIPPET < text.length ? "…" : ""}`;
}
const ftsWords = (query: string) => fold(query.normalize("NFC")).match(/[\p{L}\p{N}]+/gu) ?? [];

export function search(db: Db, query: string): SearchResults {
  const match = ftsQuery(query.slice(0, 200));
  if (!match) return { listings: [], messages: [], events: [] };
  const run = (kind: number, sql: string) => db.prepare(sql.replace("$HITS", "(SELECT rowid / 3 AS id, rank FROM search WHERE search MATCH @match AND rowid % 3 = @kind)")).all({ match, kind, limit: LIMIT });
  const messages = run(0, `SELECT m.session_id, m.content, s.day FROM $HITS h JOIN messages m ON m.id = h.id JOIN sessions s ON s.id = m.session_id
    ORDER BY m.id DESC LIMIT @limit`) as { session_id: number; content: string; day: string }[];
  const events = run(2, `SELECT e.session_id, e.type, e.detail_json, s.day FROM $HITS h JOIN events e ON e.id = h.id JOIN sessions s ON s.id = e.session_id
    ORDER BY e.id DESC LIMIT @limit`) as { session_id: number; type: string; detail_json: string; day: string }[];
  return {
    listings: run(1, "SELECT l.id, l.title, l.status FROM $HITS h JOIN listings l ON l.id = h.id ORDER BY h.rank LIMIT @limit") as SearchResults["listings"],
    messages: messages.map((m) => ({ sessionId: m.session_id, day: m.day, snippet: snippet(m.content, query) })),
    events: events.map((e) => ({ sessionId: e.session_id, day: e.day, text: eventText(e.type, e.detail_json) })),
  };
}
