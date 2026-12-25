import { getChat } from "../../../../lib/chat";
import { readBody, respond, sessionParam } from "../../../../lib/api";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  const customer = typeof body.customer === "string" && body.customer ? body.customer : null;
  return respond("api.chat.customer_failed", () => getChat().chooseCustomer(sessionParam(body.session) ?? -1, customer));
}
