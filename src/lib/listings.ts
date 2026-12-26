import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import {
  activeDirs, badNamePart, folderLabel, foldersIn, fromCustomers, plain, type ListingLabel, type OfficeConfig,
} from "./office";

// A listing's life: the AI only says "new listing" or "this one is finished"; which folder that
// means is decided here, from what is really on disk. New ones are created at once (nothing can be
// lost); finished ones become a move the user approves with "Taşı".

export interface ListingRequest {
  action: "new" | "finished";
  title: string | null;
  owner: string | null;
}

const BLOCK = /^[ \t]*```[ \t]*ilan[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```[ \t]*$/gim;
const MAX_REQUESTS = 10;

/** "işlem: yeni|bitti", "ad:", "sahibi:" lines in ```ilan blocks. */
export function parseListingBlocks(text: string): { requests: ListingRequest[]; rest: string } {
  const requests: ListingRequest[] = [];
  const rest = text.replace(BLOCK, (_, body: string) => {
    const value = (key: string) => {
      for (const line of body.split(/\r?\n/)) {
        const at = line.indexOf(":");
        if (at > 0 && plain(line.slice(0, at)) === key) return line.slice(at + 1).replace(/\s+/g, " ").trim() || null;
      }
      return null;
    };
    const action = plain(value("ISLEM") ?? "");
    if ((action === "YENI" || action === "BITTI") && requests.length < MAX_REQUESTS) {
      requests.push({ action: action === "YENI" ? "new" : "finished", title: value("AD"), owner: value("SAHIBI") });
    }
    return "";
  });
  return { requests, rest: rest.replace(/\n{3,}/g, "\n\n").trim() };
}

/** A listing title as a folder name Windows accepts; null if nothing usable is left. */
export function listingFolder(title: string): string | null {
  const name = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).replace(/^[ .]+|[ .]+$/g, "");
  return badNamePart(name) ? null : name;
}

export type Labelled = [listing: string, label: ListingLabel];

/** The one listing meant by a name: its title, folder or owner; else the only one containing it. */
export function matchListing(listings: Labelled[], wanted: string): string | null {
  const q = plain(wanted);
  if (!q) return null;
  const names = ([listing, label]: Labelled) => [label.title, folderLabel(listing), label.owner].flatMap((n) => (n ? [plain(n)] : []));
  const exact = listings.filter((l) => names(l).includes(q));
  if (exact.length) return exact.length === 1 ? exact[0][0] : null;
  const near = q.length < 4 ? [] : listings.filter((l) => names(l).some((n) => n.includes(q) || (n.length > 3 && q.includes(n))));
  return near.length === 1 ? near[0][0] : null;
}

/** The active listings folder in use: the one with the most listings, then the one nearest the top. */
function home(office: OfficeConfig): string[] | null {
  const size = (parts: string[]) => foldersIn(office, parts).names.length;
  return activeDirs(office).sort((a, b) => size(b) - size(a) || a.length - b.length)[0] ?? null;
}

/** Where finished listings go: the folder that holds the active one (İLANLARIM). */
const archiveOf = (office: OfficeConfig, active: string[]) => (active.length > 1 ? active.slice(0, -1) : [office.listingsDir]);

/** A finished listing's folder with this name, as a path from the office folder. */
export function findFinished(office: OfficeConfig, folder: string): string | null {
  const active = home(office);
  if (!active) return null;
  const archive = archiveOf(office, active);
  const match = foldersIn(office, archive).names.find((n) => plain(n) === plain(folder) && n !== active.at(-1));
  return match ? [...archive, match].join("/") : null;
}

/** Makes the folder of a new listing; returns its path as chats store it. Nothing is overwritten. */
export function createListing(office: OfficeConfig, folder: string): string {
  const parts = [...(home(office) ?? [office.listingsDir, office.activeListingsDir]), folder];
  const dir = path.join(office.root, ...parts);
  mkdirSync(path.dirname(dir), { recursive: true });
  mkdirSync(dir);
  for (const name of office.newListingFolders ?? []) mkdirSync(path.join(dir, name));
  return fromCustomers(office, parts.join("/"));
}

/** The move that puts a finished listing beside the active folder, under a name that is free. */
export function finishMove(office: OfficeConfig, listing: string, day: string): { from: string; to: string } {
  const from = path.posix.join(office.customersDir, listing);
  const parts = from.split("/");
  const active = activeDirs(office).find((d) => from.startsWith(`${d.join("/")}/`))!;
  const to = [...archiveOf(office, active), ...parts.slice(active.length)].join("/");
  return { from, to: existsSync(path.join(office.root, to)) ? `${to} (${day})` : to };
}

/** The move that makes a finished listing active again. */
export const reopenMove = (office: OfficeConfig, finished: string) =>
  ({ from: finished, to: [...home(office)!, folderLabel(finished)].join("/") });
