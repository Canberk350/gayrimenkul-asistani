import type { Db } from "./db";
import { localDay } from "./db/queries";
import { detailLines, type ListingRow } from "./listing-details";

// Fixed reports: every number is counted by SQL here. An AI may describe a report but never supplies
// a number, and there is no way to run a query of its own.

export interface ReportSection {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface Report {
  title: string;
  period: string;
  details: [label: string, value: string][];
  sections: ReportSection[];
}

export interface ReportRange {
  /** Local days, both included. */
  from: string;
  to: string;
}

export const NOTHING_FOUND = "Kayıt bulunamadı.";

const isDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);
export const validRange = ({ from, to }: ReportRange) => isDay(from) && isDay(to) && from <= to;

const shift = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("tr-TR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const baseName = (path: unknown) => String(path).split(/[\\/]/).at(-1)!;

const STATUS: Record<string, string> = { published: "Paylaşıldı", awaiting_user: "Cevap bekliyor", unknown: "Emin değil", abandoned: "Paylaşılmadı" };

/** One event as the user reads it. */
export function eventText(type: string, detailJson: string): string {
  const d = JSON.parse(detailJson) as { paths?: unknown[]; path?: unknown; moves?: unknown[]; platform?: unknown };
  const names = (d.paths ?? []).map(baseName).join(", ");
  switch (type) {
    case "files.written": return `Hazırlanan dosya: ${names}`;
    case "files.copied": return `İlana eklenen dosya: ${names}`;
    case "video.created": return `Hazırlanan video: ${baseName(d.path)}`;
    case "folders.created": return `Açılan klasör: ${names}`;
    case "files.moved": return `Taşınan: ${(d.moves ?? []).join("; ")}`;
    case "share.published": return `${String(d.platform)} paylaşımı yapıldı`;
    default: return type;
  }
}

/** listing null = every listing together. */
export function buildReport(db: Db, listing: ListingRow | null, range: ReportRange, labelOf: (platform: string) => string): Report {
  const at = {
    listing: listing?.id ?? null, folder: listing?.folder_path ?? null, from: range.from, to: range.to,
    // Istanbul has no summer time: the day starts at 21:00 UTC.
    start: new Date(`${range.from}T00:00:00+03:00`).toISOString(), end: new Date(`${shift(range.to, 1)}T00:00:00+03:00`).toISOString(),
  };
  const all = <T>(sql: string) => db.prepare(sql).all(at) as T[];
  const sections: ReportSection[] = [];
  const add = (title: string, columns: string[], rows: (string | number)[][]) => {
    if (rows.length) sections.push({ title, columns, rows: rows.map((r) => r.map(String)) });
  };
  const which = listing ? [] : ["İlan"];
  const name = (title: string | null) => (listing ? [] : [title ?? "İlan seçilmemiş"]);

  if (!listing) {
    add("İlanlara göre", ["İlan", "Paylaşım", "Hazırlanan dosya", "Video"], all<{ title: string; shared: number; files: number; videos: number }>(
      `SELECT * FROM (SELECT l.title,
         (SELECT COUNT(*) FROM publications p WHERE p.listing_id = l.id AND p.status = 'published' AND p.day BETWEEN @from AND @to) AS shared,
         (SELECT COALESCE(SUM(json_array_length(e.detail_json, '$.paths')), 0) FROM events e WHERE e.listing_id = l.id AND e.type = 'files.written' AND e.created_at >= @start AND e.created_at < @end) AS files,
         (SELECT COUNT(*) FROM events e WHERE e.listing_id = l.id AND e.type = 'video.created' AND e.created_at >= @start AND e.created_at < @end) AS videos
       FROM listings l) WHERE shared + files + videos > 0 ORDER BY shared DESC, title`,
    ).map((r) => [r.title, r.shared, r.files, r.videos]));
  }

  add("Platformlara göre paylaşımlar", ["Platform", "Paylaşıldı", "Belli değil", "Paylaşılmadı"], all<{ platform: string; done: number; open: number; no: number }>(
    `SELECT platform, SUM(status = 'published') AS done, SUM(status IN ('awaiting_user', 'unknown')) AS open, SUM(status = 'abandoned') AS no
     FROM publications WHERE day BETWEEN @from AND @to AND (@listing IS NULL OR listing_id = @listing) GROUP BY platform ORDER BY done DESC, platform`,
  ).map((r) => [labelOf(r.platform), r.done, r.open, r.no]));

  add("Paylaşım listesi", ["Tarih", ...which, "Platform", "Tür", "İçerik", "Sonuç"], all<{ day: string; listing: string | null; platform: string; kind: string; title: string; text: string; status: string }>(
    `SELECT p.day, l.title AS listing, p.platform, p.content_type AS kind, s.title, s.text, p.status
     FROM publications p JOIN shares s ON s.id = p.share_id LEFT JOIN listings l ON l.id = p.listing_id
     WHERE p.day BETWEEN @from AND @to AND (@listing IS NULL OR p.listing_id = @listing) ORDER BY p.day, p.id`,
  ).map((r) => [longDay(r.day), ...name(r.listing), labelOf(r.platform), r.kind, (r.title || r.text).replace(/\s+/g, " ").slice(0, 60) || "Yalnızca dosya", STATUS[r.status]]));

  // Names and numbers of customers stay out: the report may be shown to a listing's owner.
  add("WhatsApp'ta açılan kişi mesajları (gönderildiği bilinmez)", ["Tarih", ...which, "Mesaj"], all<{ at: string; listing: string | null; n: number }>(
    `SELECT MIN(s.opened_at) AS at, l.title AS listing, COUNT(*) AS n
     FROM shares s JOIN messages m ON m.id = s.message_id JOIN sessions c ON c.id = m.session_id LEFT JOIN listings l ON l.folder_path = c.customer
     WHERE s.platform = 'whatsapp' AND s.kind IS NOT 'durum' AND s.opened_at >= @start AND s.opened_at < @end AND (@folder IS NULL OR c.customer = @folder)
     GROUP BY date(s.opened_at, '+3 hours'), l.id ORDER BY 1`,
  ).map((r) => [longDay(localDay(new Date(r.at))), ...name(r.listing), r.n]));

  add("Dosyalar ve videolar", ["Tarih", ...which, "Yapılan"], all<{ created_at: string; listing: string | null; type: string; detail_json: string }>(
    `SELECT e.created_at, l.title AS listing, e.type, e.detail_json FROM events e LEFT JOIN listings l ON l.id = e.listing_id
     WHERE e.type IN ('files.written', 'files.copied', 'video.created') AND e.created_at >= @start AND e.created_at < @end
       AND (@listing IS NULL OR e.listing_id = @listing) ORDER BY e.id`,
  ).map((r) => [longDay(localDay(new Date(r.created_at))), ...name(r.listing), eventText(r.type, r.detail_json)]));

  return {
    title: listing?.title ?? "Bütün ilanlar",
    period: range.from === range.to ? longDay(range.from) : `${longDay(range.from)} – ${longDay(range.to)}`,
    details: listing ? detailLines(listing) : [], sections,
  };
}

/** Whether a message asks for this app's report, and for which days. A report lying in a file is something else. */
export function reportRequest(text: string, today: string): ReportRange | null {
  const t = text.toLocaleLowerCase("tr-TR");
  if (!/(^|[^\p{L}])rapor/u.test(t) || /ekspertiz|değerleme|bilirkişi|pdf|belge|dosya|sağlık/.test(t)) return null;
  if (!/ilan|paylaşım|hafta|bu ay|geçen ay|aylık|günlük|bugün|çalışma/.test(t)) return null;
  const month = today.slice(0, 7);
  if (/bugün|günlük/.test(t)) return { from: today, to: today };
  if (/geçen ay/.test(t)) {
    const last = shift(`${month}-01`, -1);
    return { from: `${last.slice(0, 7)}-01`, to: last };
  }
  if (/hafta/.test(t)) return { from: shift(today, -6), to: today };
  if (/bu ay/.test(t)) return { from: `${month}-01`, to: today };
  return { from: shift(today, -29), to: today };
}

const cell = (text: string) => text.replace(/[|\r\n*_`]+/g, " ").trim();

/** The same report under an answer in a chat. */
export function reportMarkdown(report: Report): string {
  const lines = [`**Rapor: ${cell(report.title)}** (${report.period})`];
  if (report.sections.length === 0) lines.push(NOTHING_FOUND);
  for (const s of report.sections) {
    lines.push(`**${s.title}**`, [s.columns, s.columns.map(() => "---"), ...s.rows.map((r) => r.map(cell))].map((r) => `| ${r.join(" | ")} |`).join("\n"));
  }
  return lines.join("\n\n");
}

const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function reportHtml(report: Report, made: string): string {
  const table = (s: ReportSection) => `<h2>${esc(s.title)}</h2><table><thead><tr>${s.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${
    s.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  return `<!doctype html><html lang="tr"><meta charset="utf-8"><title>${esc(report.title)}</title><style>
body{font:12pt "Segoe UI",Arial,sans-serif;color:#17212b;margin:0}h1{font-size:20pt;margin:0}h2{font-size:13pt;margin:18pt 0 6pt;break-after:avoid}
p{margin:4pt 0;color:#556}table{width:100%;border-collapse:collapse;font-size:10.5pt}thead{display:table-header-group}tr{break-inside:avoid}
th,td{text-align:left;vertical-align:top;border-bottom:1px solid #ccd5dd;padding:5pt 6pt;overflow-wrap:anywhere}th{background:#eef3f6}
</style><h1>${esc(report.title)}</h1><p>${esc(report.period)}</p>${
    report.details.length ? table({ title: "İlan bilgileri", columns: ["Bilgi", "Değer"], rows: report.details }) : ""}${
    report.sections.map(table).join("") || `<h2>${NOTHING_FOUND}</h2>`}<p>Hazırlanma: ${esc(made)}</p></html>`;
}
