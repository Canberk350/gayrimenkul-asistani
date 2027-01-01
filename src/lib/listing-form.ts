import { area, money, parseTurkishNumber, type ListingDetails } from "./listing-details";

// The single values of a listing site's form, as the AI wrote them into the share block. The card
// shows them before anything opens; the user approves them there and checks them again on the site.

/** key as in the block -> what the card calls it. In the order of the form. */
export const FORM_LABELS = {
  kategori: "Kategori", fiyat: "Fiyat", metrekare: "Metrekare", imar: "İmar durumu", ada: "Ada", parsel: "Parsel", pafta: "Pafta", kaks: "Kaks (emsal)", gabari: "Gabari",
  kredi: "Krediye uygunluk", tapu: "Tapu durumu", taşınmaz: "Taşınmaz numarası", takas: "Takas", il: "İl", ilçe: "İlçe", mahalle: "Mahalle", özellik: "Özellikler",
} as const;
export type FormKey = keyof typeof FORM_LABELS;
export type FormValues = Partial<Record<FormKey, string>>;

const ALIASES: Record<string, FormKey> = { ilce: "ilçe", m2: "metrekare", "m²": "metrekare", tasinmaz: "taşınmaz", özellikler: "özellik", ozellik: "özellik", emsal: "kaks" };

/** The form key a line of the block starts with, or null. */
export function formKey(word: string): FormKey | null {
  const key = word.trim().toLocaleLowerCase("tr-TR");
  return Object.hasOwn(FORM_LABELS, key) ? (key as FormKey) : Object.hasOwn(ALIASES, key) ? ALIASES[key] : null;
}

/** "Emlak > Arsa > Satılık" in parts; "Emlak" may be left out. */
export function categoryPath(value: string | undefined): string[] {
  const parts = (value ?? "").split(/[>/]/).map((p) => p.trim()).filter(Boolean);
  return parts.length && parts[0].toLocaleLowerCase("tr-TR") !== "emlak" ? ["Emlak", ...parts] : parts;
}

/** What was said in the chat first, then what the user typed into İlan bilgileri. */
export function withListing(form: FormValues, listing?: ListingDetails): FormValues {
  return {
    ...(listing?.price ? { fiyat: money(listing.price) } : {}),
    ...(listing?.gross_m2 ? { metrekare: area(listing.gross_m2) } : {}),
    ...form,
  };
}

/** Set when the block's price is not the one in İlan bilgileri: the user has to know which one is used. */
export function priceConflict(form: FormValues, listing?: ListingDetails): string | null {
  if (!form.fiyat || !listing?.price || parseTurkishNumber(form.fiyat) === listing.price) return null;
  return `karttaki fiyat (${form.fiyat}) ile **İlan bilgileri**'ndeki fiyat (${money(listing.price)}) farklı. Forma karttaki yazılır`;
}
