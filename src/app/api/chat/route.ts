import { getChat } from "../../../lib/chat";
import { readBody, respond, sessionParam } from "../../../lib/api";
import { forbidden, isLocalRequest } from "../../../lib/local-request";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  const session = sessionParam(new URL(request.url).searchParams.get("session"));
  return respond("api.chat.state_failed", () => getChat().state(session));
}

export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  const text = typeof body.text === "string" ? body.text : "";
  return respond("api.chat.failed", () => getChat().send(text, sessionParam(body.session), body.attachments));
}
