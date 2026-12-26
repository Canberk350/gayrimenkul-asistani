import type { Db } from "./db";

// What a listing is worth and how big it is, as the user typed it. The numbers in videos, forms and
// reports come from here, never from an AI. Rows are found by the folder as chats store it, and
// follow the folder when it moves (followCustomer). Nothing here can delete a listing.

export interface ListingDetails {
  location: string | null;
  price: number | null;
  gross_m2: number | null;
  net_m2: number | null;
  rooms: string | null;
  deal_type: "sale" | "rent" | null;
  /** The listing's verified page, e.g. on sahibinden.com; put into posts. */
  url: string | null;
}

export interface ListingRow extends ListingDetails {
  id: number;
  title: string;
  status: "active" | "closed" | "archived";
  folder_path: string;
}

export const NO_DETAILS: ListingDetails = { location: null, price: null, gross_m2: null, net_m2: null, rooms: null, deal_type: null, url: null };

/** An error whose text the user sees next to the form. */
export class DetailError extends Error {}

/** "5.250.000 TL", "2.460,45 m²", "120": Turkish spelling, dots between thousands and a decimal comma. */
export function parseTurkishNumber(raw: unknown): number | null {
  const text = String(raw ?? "").replace(/\s|TL|₺|m²|m2/gi, "");
  if (!text) return null;
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(text)) return NaN;
  return Number(text.replaceAll(".", "").replace(",", "."));
}

export function readDetails(input: Record<string, unknown>): ListingDetails {
  const text = (key: string, max: number) => String(input[key] ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
  const number = (key: string, label: string, max: number, whole = false) => {
    const n = parseTurkishNumber(input[key]);
    if (n === null) return null;
    if (!Number.isFinite(n) || n <= 0 || n > max || (whole && !Number.isInteger(n))) {
      throw new DetailError(`${label} anlaşılamadı. Örnek: ${whole ? "5.250.000" : "2.460,45"}`);
    }
    return n;
  };
  const url = text("url", 500);
  if (url && !/^https:\/\/[^\s"<>]+\.[^\s"<>]+$/.test(url)) throw new DetailError("İlan bağlantısı https:// ile başlamalı. Tarayıcının adres çubuğundan kopyalayın.");
  return {
    url, location: text("location", 80), rooms: text("rooms", 20),
    price: number("price", "Fiyat", 1e12, true), gross_m2: number("gross_m2", "Brüt metrekare", 1e8), net_m2: number("net_m2", "Net metrekare", 1e8),
    deal_type: input.deal_type === "sale" || input.deal_type === "rent" ? input.deal_type : null,
  };
}

const COLUMNS = "id, title, location, price, gross_m2, net_m2, rooms, deal_type, url, status, folder_path";

export function getListing(db: Db, folder: string): ListingRow | undefined {
  return db.prepare(`SELECT ${COLUMNS} FROM listings WHERE folder_path = ?`).get(folder) as ListingRow | undefined;
}

export function allListings(db: Db): ListingRow[] {
  return db.prepare(`SELECT ${COLUMNS} FROM listings WHERE folder_path IS NOT NULL ORDER BY id`).all() as ListingRow[];
}

/** The listing's row, made the first time it is needed; its title follows the name shown on screen. */
export function ensureListing(db: Db, folder: string, title: string): ListingRow {
  const at = new Date().toISOString();
  db.prepare(
    `INSERT INTO listings (title, folder_path, created_at, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(folder_path) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at WHERE title <> excluded.title`,
  ).run(title, folder, at, at);
  return getListing(db, folder)!;
}

export function saveDetails(db: Db, id: number, d: ListingDetails): void {
  db.prepare(
    `UPDATE listings SET location = @location, price = @price, gross_m2 = @gross_m2, net_m2 = @net_m2, rooms = @rooms,
     deal_type = @deal_type, url = @url, updated_at = @at WHERE id = @id`,
  ).run({ ...d, id, at: new Date().toISOString() });
}

/** After folders moved: a listing outside AKTİF İLANLARIM is finished. */
export function syncStatus(db: Db, active: string[]): void {
  const set = db.prepare("UPDATE listings SET status = ?, updated_at = ? WHERE id = ?");
  for (const row of allListings(db)) {
    const status = active.includes(row.folder_path) ? "active" : "closed";
    if (row.status !== "archived" && row.status !== status) set.run(status, new Date().toISOString(), row.id);
  }
}

export const money = (n: number) => `${n.toLocaleString("tr-TR")} TL`;
export const area = (n: number) => `${n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} m²`;

/** The details in plain lines, for an AI's prompt or for copying into a form. */
export function detailLines(d: ListingDetails): [label: string, value: string][] {
  const rows: [string, string | null][] = [
    ["Durumu", d.deal_type && (d.deal_type === "sale" ? "Satılık" : "Kiralık")], ["Konum", d.location], ["Fiyat", d.price === null ? null : money(d.price)],
    ["Brüt metrekare", d.gross_m2 === null ? null : area(d.gross_m2)], ["Net metrekare", d.net_m2 === null ? null : area(d.net_m2)], ["Oda sayısı", d.rooms], ["İlan bağlantısı", d.url],
  ];
  return rows.filter((r): r is [string, string] => r[1] !== null);
}
