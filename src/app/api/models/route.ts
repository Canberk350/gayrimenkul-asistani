import { getChat } from "../../../lib/chat";
import { readBody, respond } from "../../../lib/api";
import { loadConfig } from "../../../lib/config";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { catalog } from "../../../lib/models";

export const dynamic = "force-dynamic";

// The model menu: every installed CLI's models and effort levels, and the current choice.
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  return respond("api.models.failed", async () => ({
    providers: await catalog(loadConfig(), fresh),
    selection: getChat().selection(),
  }));
}

export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.models.select_failed", async () => ({
    selection: await getChat().setSelection({
      provider: body.provider as string, model: body.model as string, effort: body.effort as string,
    }),
  }));
}
