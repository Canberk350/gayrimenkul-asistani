import { readBody, respond, sessionParam } from "../../../lib/api";
import { getChat } from "../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../lib/local-request";

export const dynamic = "force-dynamic";

/** Templates, formats and music to choose from, and how far the running video is. */
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return respond("api.video.failed", () => getChat().videoInfo());
}

// start: makes one video per chosen format, one after the other. cancel: stops them.
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.video.failed", () =>
    body.action === "cancel" ? { ok: getChat().cancelVideo() } : getChat().startVideo(sessionParam(body.session), body));
}
