import { accountStatuses, logout, openLoginWindow } from "../../../lib/accounts";
import { getChat } from "../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { providerFor } from "../../../lib/providers";
import { loadConfig } from "../../../lib/config";
import { log } from "../../../lib/log";
import { dataRoot } from "../../../lib/paths";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  const config = loadConfig();
  const selection = getChat().selection();
  const model = providerFor(config, selection.provider).modelId(selection);
  return Response.json({
    accounts: await accountStatuses({ provider: selection.provider, model: `${model} · ${selection.effort}` }),
    app: { dataDir: dataRoot(), order: config.order, version: process.env.npm_package_version ?? "" },
  });
}

export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  try {
    const { id, action } = (await request.json()) as { id?: string; action?: string };
    if (typeof id !== "string") throw new Error("missing id");
    if (action === "login") {
      openLoginWindow(id);
      return Response.json({ ok: true });
    }
    if (action === "logout") return Response.json({ ok: await logout(id) });
    throw new Error(`unknown action ${action}`);
  } catch (error) {
    log("error", "api.accounts.failed", { error: String(error) });
    return Response.json({ error: "İşlem yapılamadı. Ayrıntı log dosyasında." }, { status: 400 });
  }
}
