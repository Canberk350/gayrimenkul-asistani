import { execFile } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, renameSync, unlinkSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

// Deleting is putting into the Windows Recycle Bin (PROMPT.md part 8, rule 7), and only after approval.
// There is no other delete in the app.

// FO_DELETE with ALLOWUNDO | NOCONFIRMATION | SILENT | NOERRORUI | WANTNUKEWARNING: something that does
// not fit into the bin is never destroyed quietly, Windows asks the user first.
const SCRIPT = `
$ErrorActionPreference = "Stop"
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Bin {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Op { public IntPtr hwnd; public uint func; public string from; public string to; public ushort flags; public int aborted; public IntPtr map; public string title; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHFileOperationW(ref Op op);
  public static int Put(string path) {
    var op = new Op { func = 3, from = path + "\\0\\0", flags = 0x40 | 0x10 | 0x4 | 0x400 | 0x4000 };
    int code = SHFileOperationW(ref op);
    return code != 0 ? code : op.aborted != 0 ? 1223 : 0;
  }
}
'@
exit [Bin]::Put($env:EMLAK_PATH)`;

export type Recycle = (file: string) => Promise<void>;

/** Puts one file or folder into the Recycle Bin; throws if it is still there afterwards. */
export const recycle: Recycle = async (file) => {
  await promisify(execFile)(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")],
    { windowsHide: true, timeout: 120_000, env: { ...process.env, EMLAK_PATH: path.win32.normalize(file) } },
  );
  if (existsSync(file)) throw new Error("still there");
};

/** Where the thing came from, from its $I file: version, size, time, then the path in UTF-16. */
export function originalPath(info: Buffer): { file: string; deletedAt: bigint } | null {
  if (info.length < 28) return null;
  const version = info.readBigInt64LE(0);
  const start = version === 2n ? 28 : version === 1n ? 24 : null;
  if (start === null) return null;
  return { file: info.subarray(start).toString("utf16le").split("\0")[0], deletedAt: info.readBigInt64LE(16) };
}

/** Takes the newest thing deleted from this path out of the bin again. False: not in the bin any more. */
export function restore(file: string): boolean {
  const wanted = path.win32.normalize(file).toLowerCase();
  const bin = path.join(path.parse(wanted).root, "$Recycle.Bin");
  let best: { info: string; content: string; deletedAt: bigint } | null = null;
  for (const user of names(bin)) {
    for (const name of names(path.join(bin, user))) {
      if (!name.startsWith("$I")) continue;
      const info = path.join(bin, user, name);
      const content = path.join(bin, user, `$R${name.slice(2)}`);
      try {
        const found = originalPath(readFileSync(info));
        if (found?.file.toLowerCase() === wanted && existsSync(content) && (!best || found.deletedAt > best.deletedAt)) best = { info, content, deletedAt: found.deletedAt };
      } catch {
        // Another user's, or just emptied.
      }
    }
  }
  if (!best) return false;
  renameSync(best.content, file);
  unlinkSync(best.info); // Only the bin's note about it; the thing itself is back.
  return true;
}

function names(dir: string): string[] {
  try {
    return lstatSync(dir).isDirectory() ? readdirSync(dir) : [];
  } catch {
    return [];
  }
}
