import { getChat } from "../../../../lib/chat";
import { respond } from "../../../../lib/api";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  return respond("api.chat.new_failed", () => getChat().newChat());
}
