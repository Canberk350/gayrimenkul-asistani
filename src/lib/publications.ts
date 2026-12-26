import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import type { Db } from "./db";

// One row per listing, platform, kind and content. A second row is impossible (unique index), so the
// same thing cannot be handed over twice unless the user says it was not published the first time.

export type PublicationStatus = "awaiting_user" | "published" | "unknown" | "abandoned";

export interface Publication {
  id: number;
  status: PublicationStatus;
  day: string;
  share_id: number;
}

/** An error whose text the user sees. */
export class PublicationError extends Error {}

export async function contentHash(text: string, files: string[]): Promise<string> {
  const media: string[] = [];
  for (const file of files) {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
    media.push(hash.digest("hex"));
  }
  const words = text.normalize("NFC").toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
  return createHash("sha256").update(JSON.stringify([words, media.sort()])).digest("hex");
}

export const getPublication = (db: Db, id: number | null): Publication | undefined =>
  id === null ? undefined : (db.prepare("SELECT id, status, day, share_id FROM publications WHERE id = ?").get(id) as Publication | undefined);

export interface Claim {
  shareId: number;
  listingId: number | null;
  platform: string;
  label: string;
  kind: string;
  hash: string;
  day: string;
  limit: number;
}

const date = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("tr-TR", { timeZone: "UTC", day: "numeric", month: "long" });

/** Reserves a share before anything opens; throws when it may not be handed over. */
export function claim(db: Db, c: Claim): number {
  const at = new Date().toISOString();
  const link = (id: number) => db.prepare("UPDATE shares SET publication_id = ? WHERE id = ?").run(id, c.shareId);
  // Outside the transaction: a refused share is still tied to the earlier one, so its card can ask.
  const refuse = { text: "", id: 0 };
  const id = db.transaction(() => {
    const mine = db.prepare("SELECT p.id, p.status, p.day, p.content_hash FROM publications p JOIN shares s ON s.publication_id = p.id WHERE s.id = ?")
      .get(c.shareId) as (Publication & { content_hash: string }) | undefined;
    if (mine && mine.content_hash !== c.hash && (mine.status === "awaiting_user" || mine.status === "unknown")) {
      throw new PublicationError("Önce aşağıdan önceki hâlini paylaşıp paylaşmadığınızı seçin.");
    }
    const row = db.prepare(
      "SELECT id, status, day, share_id FROM publications WHERE COALESCE(listing_id, 0) = ? AND platform = ? AND content_type = ? AND content_hash = ?",
    ).get(c.listingId ?? 0, c.platform, c.kind, c.hash) as Publication | undefined;
    if (row?.status === "published") {
      Object.assign(refuse, { id: row.id, text: `Bu paylaşım ${date(row.day)} günü ${c.label} üzerinde yapıldı. Aynısı ikinci kez paylaşılamaz.` });
      return null;
    }
    // The card that opened it may open it again; any other way in needs the user's answer first.
    if (row && (row.status === "unknown" || (row.status === "awaiting_user" && row.share_id !== c.shareId))) {
      Object.assign(refuse, { id: row.id, text: `Aynı paylaşım ${date(row.day)} günü ${c.label} için açılmıştı. Önce kartın altından paylaşıp paylaşmadığınızı seçin.` });
      return null;
    }
    if (row?.status !== "awaiting_user" || row.day !== c.day) {
      const { n } = db.prepare("SELECT COUNT(*) AS n FROM publications WHERE platform = ? AND day = ? AND status <> 'abandoned' AND id <> ?")
        .get(c.platform, c.day, row?.id ?? 0) as { n: number };
      if (n >= c.limit) throw new PublicationError(`${c.label} için bugünkü sınır doldu (${c.limit} paylaşım). Yarın devam edebilirsiniz.`);
    }
    if (row) {
      db.prepare("UPDATE publications SET status = 'awaiting_user', share_id = ?, day = ?, updated_at = ? WHERE id = ?").run(c.shareId, c.day, at, row.id);
      return row.id;
    }
    return Number(db.prepare(
      `INSERT INTO publications (listing_id, platform, content_type, content_hash, share_id, status, day, created_at, updated_at)
       VALUES (@listingId, @platform, @kind, @hash, @shareId, 'awaiting_user', @day, @at, @at)`,
    ).run({ listingId: c.listingId, platform: c.platform, kind: c.kind, hash: c.hash, shareId: c.shareId, day: c.day, at }).lastInsertRowid);
  }).immediate();
  if (id === null) {
    link(refuse.id);
    throw new PublicationError(refuse.text);
  }
  link(id);
  return id;
}

/** The user's own word on what happened. Something published stays published. */
export function settle(db: Db, id: number, status: "published" | "abandoned" | "unknown"): boolean {
  return db.prepare("UPDATE publications SET status = ?, updated_at = ? WHERE id = ? AND status <> 'published'").run(status, new Date().toISOString(), id).changes > 0;
}
