import { spawn } from "node:child_process";
import { readBody, respond } from "../../../../lib/api";
import { UserError } from "../../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";
import { isAppOutput, loadOffice } from "../../../../lib/office";

export const dynamic = "force-dynamic";

// "Klasörde göster": opens Explorer with the file selected. Only files the app wrote.
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.files.open_failed", () => {
    const target = typeof body.path === "string" ? body.path : "";
    if (!isAppOutput(loadOffice(), target)) throw new UserError("Bu dosya açılamıyor.");
    spawn("explorer.exe", [`/select,${target}`], { detached: true, stdio: "ignore", windowsHide: false }).unref();
    return { ok: true };
  });
}
