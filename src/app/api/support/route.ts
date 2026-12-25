import { spawn } from "node:child_process";
import path from "node:path";
import { readBody, respond } from "../../../lib/api";
import { loadAppSettings } from "../../../lib/app-config";
import { UserError } from "../../../lib/chat";
import { getDb } from "../../../lib/db";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { dataDir } from "../../../lib/paths";
import { SUPPORT_NAME, createSupportFile, supportDir } from "../../../lib/support";
import { appVersion } from "../../../lib/version";

export const dynamic = "force-dynamic";

// "Canberk'e gönder": creates the support file (create), or shows it in Explorer (show).
// It never sends anything itself.
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.support.failed", () => {
    const outDir = supportDir(dataDir("logs"));
    if (body.action === "show") {
      const name = typeof body.name === "string" ? body.name : "";
      if (!SUPPORT_NAME.test(name) || path.basename(name) !== name) throw new UserError("Bu dosya açılamıyor.");
      spawn("explorer.exe", [`/select,${path.join(outDir, name)}`], { detached: true, stdio: "ignore" }).unref();
      return { ok: true };
    }
    const settings = loadAppSettings().support;
    const file = createSupportFile({
      db: getDb(), logsDir: dataDir("logs"), backupsDir: dataDir("backups"), outDir,
      version: appVersion(), logDays: settings.logDays, maxLogChars: settings.maxLogChars,
    });
    return { name: path.basename(file), folder: outDir };
  });
}
