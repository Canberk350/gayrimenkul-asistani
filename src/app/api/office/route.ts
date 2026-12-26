import { readBody, respond } from "../../../lib/api";
import { getChat } from "../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../lib/local-request";

export const dynamic = "force-dynamic";

// The office folder as the screens need it: where it is, its customers, its active listings.
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return respond("api.office.failed", () => getChat().officeInfo());
}

/** Gives a listing the name and owner shown in the list; an empty one goes back to the folder's own. */
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.office.name_failed", () => getChat().nameListing(String(body.listing ?? ""), String(body.name ?? ""), String(body.owner ?? "")));
}
