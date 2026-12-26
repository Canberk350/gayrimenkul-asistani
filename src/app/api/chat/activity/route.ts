import { getChat } from "../../../../lib/chat";
import { respond } from "../../../../lib/api";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";

export const dynamic = "force-dynamic";

// What the AI is doing right now ("Dosya okuyor: tapu.pdf"), for the line under the question.
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return respond("api.chat.activity_failed", () => getChat().activity());
}
