import { getChat } from "../../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  return Response.json({ stopped: getChat().stop() });
}
