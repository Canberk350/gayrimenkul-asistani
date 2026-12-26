import { respond } from "../../../lib/api";
import { UserError } from "../../../lib/chat";
import { getDb } from "../../../lib/db";
import { localDay } from "../../../lib/db/queries";
import { allListings } from "../../../lib/listing-details";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { htmlToPdf } from "../../../lib/pdf";
import { buildReport, reportHtml, validRange } from "../../../lib/reports";
import { loadPlatforms } from "../../../lib/shares";

export const dynamic = "force-dynamic";

/** ?listing=<id, empty for all>&from=&to= ; format=pdf downloads the same report. */
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  const query = new URL(request.url).searchParams;
  let pdf: { body: Uint8Array<ArrayBuffer>; name: string } | null = null;
  const answer = await respond("api.report_failed", async () => {
    const db = getDb();
    const listings = allListings(db);
    const today = localDay();
    const range = { from: query.get("from") || `${today.slice(0, 7)}-01`, to: query.get("to") || today };
    if (!validRange(range)) throw new UserError("Tarihleri kontrol edin: başlangıç, bitişten sonra olamaz.");
    const id = query.get("listing");
    const listing = id ? listings.find((l) => l.id === Number(id)) : null;
    if (listing === undefined) throw new UserError("Bu ilan bulunamadı.");
    const platforms = loadPlatforms();
    const report = buildReport(db, listing, range, (p) => platforms[p]?.label ?? p);
    if (query.get("format") === "pdf") {
      const made = new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "long", timeStyle: "short" });
      const name = `Rapor ${report.title} ${range.from} ${range.to}.pdf`.replace(/[\\/:*?"<>|]+/g, " ");
      pdf = { body: await htmlToPdf(reportHtml(report, made)), name };
    }
    return { report, range, today, listings: listings.map((l) => ({ id: l.id, title: l.title, active: l.status === "active" })) };
  });
  const file = pdf as { body: Uint8Array<ArrayBuffer>; name: string } | null;
  if (!file) return answer;
  return new Response(file.body, {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="rapor.pdf"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()]/g, escape)}` },
  });
}
