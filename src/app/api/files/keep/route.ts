import { readBody, respond } from "../../../../lib/api";
import { getChat } from "../../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";

export const dynamic = "force-dynamic";

// "İlan klasörüne kaydet": only the message is named; its files and the listing come from the database.
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.files.keep_failed", () => getChat().keepUploads(Number(body.message)));
}
