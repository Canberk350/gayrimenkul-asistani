import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// Chrome can hold several people ("profiles", the round picture at the top right). An extension is in one of
// them only, so the app has to open its pages in that one. Of Chrome's settings files only the entry of the
// app's own extension and the name of the profile used last are looked at.

/** Follows from "key" in chrome-eklentisi/manifest.json. */
export const EXTENSION_ID = "hbepagehkjpekecbclgccbobklmhgkff";

const userData = () => path.join(process.env.LOCALAPPDATA ?? "", "Google", "Chrome", "User Data");
const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));

export interface ExtensionPlace {
  /** unknown: Chrome's files could not be read; then it is simply tried. */
  state: "ready" | "disabled" | "missing" | "unknown";
  /** The profile's folder, for --profile-directory: where the extension is, otherwise the one used last. */
  profile: string | null;
}

export function findExtension(dir = userData()): ExtensionPlace {
  let last: string | null = null;
  try {
    const used = read(path.join(dir, "Local State")).profile?.last_used;
    if (typeof used === "string" && existsSync(path.join(dir, used))) last = used;
  } catch {
    // Chrome then chooses by itself.
  }
  let disabled: string | null = null;
  let known = false;
  try {
    const profiles = readdirSync(dir).filter((n) => n === "Default" || /^Profile \d+$/.test(n)).sort((a, b) => Number(b === last) - Number(a === last));
    for (const profile of profiles) {
      const file = path.join(dir, profile, "Secure Preferences");
      if (!existsSync(file)) continue;
      const entry = read(file).extensions?.settings?.[EXTENSION_ID];
      known = true;
      if (!entry?.path) continue;
      const reasons = entry.disable_reasons;
      if (!(Array.isArray(reasons) ? reasons.length : reasons)) return { state: "ready", profile };
      disabled ??= profile;
    }
  } catch {
    return { state: "unknown", profile: last };
  }
  if (disabled) return { state: "disabled", profile: disabled };
  return { state: known ? "missing" : "unknown", profile: last };
}

export const profileArgument = (profile: string | null) => (profile ? [`--profile-directory=${profile}`] : []);
