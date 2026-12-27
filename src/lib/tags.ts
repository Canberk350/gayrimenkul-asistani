import { readFileSync } from "node:fs";
import path from "node:path";
import { projectRoot } from "./paths";

// Hashtags: small letters, no doubles, the office's own always in, no more than the site takes.

export interface TagConfig {
  /** On every post, before the AI's own tags. */
  always: string[];
  /** The office's account, e.g. "@ofis". Empty until somebody has checked the name. */
  mention: string;
}

export const loadTags = (): TagConfig => JSON.parse(readFileSync(path.join(projectRoot, "config", "tags.json"), "utf8"));

const TAG = /(?<![\p{L}\p{N}_/#&?=.])#[\p{L}\p{N}_]+/gu;

/** "#İzmirEmlak" -> "#izmiremlak", "#IsıtmaVar" -> "#ısıtmavar", but "#Instagram" -> "#instagram". */
export function lowerTag(tag: string): string {
  const turkish = /[çğışöüÇĞİŞÖÜ]/.test(tag) || tag === tag.toUpperCase();
  return tag.toLocaleLowerCase(turkish ? "tr-TR" : "en-US");
}

/** Hashtags inside a text in small letters; addresses with a # in them stay as they are. */
export const lowerTagsIn = (text: string) => text.replace(TAG, lowerTag);

/** The tag line of a card. */
export function tagLine(raw: string, config: TagConfig, limit = Infinity): string {
  // An AI may write "Bornova, Satılık Daire" without the signs.
  const own = raw.includes("#") ? raw.match(TAG) ?? [] : raw.split(/[,;\n]/).map((t) => t.replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean).map((t) => `#${t}`);
  const tags = [...new Set([...config.always, ...own].map(lowerTag))];
  // The office's tags lead when there is a limit, so they are never the ones left out; on the line they stand last.
  const kept = tags.slice(0, limit);
  const office = Math.min(config.always.length, kept.length);
  return [...kept.slice(office), ...kept.slice(0, office), config.mention].filter(Boolean).join(" ");
}
