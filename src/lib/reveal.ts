import { spawn } from "node:child_process";
import path from "node:path";

/**
 * Explorer needs the quotes around the path only. Left to Node, the whole argument is quoted when
 * the path has a space, and Explorer then opens Documents instead.
 */
export const revealArgument = (file: string) => `/select,"${path.win32.normalize(file)}"`;

/** Opens Explorer with the file selected. */
export function revealInExplorer(file: string): void {
  spawn("explorer.exe", [revealArgument(file)], { detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true }).unref();
}
