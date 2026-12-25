import { getChat } from "../../../../lib/chat";
import { readBody, respond, sessionParam } from "../../../../lib/api";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.chat.retry_failed", () => getChat().retry(sessionParam(body.session)));
}
