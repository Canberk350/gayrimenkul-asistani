import { getChat } from "../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { appVersion } from "../../../lib/version";

export const dynamic = "force-dynamic";

// A database that cannot be opened must not make the server look dead.
function isBusy(): boolean {
  try {
    return getChat().isBusy();
  } catch {
    return false;
  }
}

// The desktop shortcut asks this before starting a second copy (scripts/launch.mjs).
// "app" tells our server apart from anything else that may be listening on the port.
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return Response.json({ app: "emlak-asistani", pid: process.pid, busy: isBusy(), startedAt: Math.round(Date.now() - process.uptime() * 1000), ...appVersion() });
}
