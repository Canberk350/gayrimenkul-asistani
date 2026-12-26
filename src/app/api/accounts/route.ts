import { accountStatuses, logout, openInstallWindow, openLoginWindow } from "../../../lib/accounts";
import { getChat } from "../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { providerFor } from "../../../lib/providers";
import { loadConfig } from "../../../lib/config";
import { log } from "../../../lib/log";
import { dataRoot } from "../../../lib/paths";
import { appVersion } from "../../../lib/version";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  const config = loadConfig();
  // In automatic mode the first AI in the order that still has allowance is the one in use.
  const chat = getChat();
  const selection = chat.selection();
  const firstFree = chat.state().providers.find((p) => !p.exhausted)?.id ?? config.order[0];
  const inUse = selection.mode === "manual"
    ? { provider: selection.provider, model: `${providerFor(config, selection.provider).modelId(selection)} · ${selection.effort}` }
    : { provider: firstFree, model: "Otomatik" };
  return Response.json({
    accounts: await accountStatuses(inUse),
    app: { dataDir: dataRoot(), order: config.order, ...appVersion() },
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
    if (action === "install") {
      openInstallWindow(id);
      return Response.json({ ok: true });
    }
    if (action === "logout") return Response.json({ ok: await logout(id) });
    throw new Error(`unknown action ${action}`);
  } catch (error) {
    log("error", "api.accounts.failed", { error: String(error) });
    return Response.json({ error: "İşlem yapılamadı. Ayrıntı log dosyasında." }, { status: 400 });
  }
}
