import { readBody, respond } from "../../../lib/api";
import { UserError, getChat } from "../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { openSocial, socialAccounts } from "../../../lib/social";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return respond("api.social_failed", () => socialAccounts());
}

/** Opens a site for signing in, signing out or looking around: all by hand. */
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.social_failed", () => {
    getChat().needShareWindowClosed();
    if (!openSocial(String(body.id))) throw new UserError("Google Chrome bulunamadı. Chrome kurulu olmalı.");
    return { ok: true };
  });
}
