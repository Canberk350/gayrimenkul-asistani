import { readBody, respond } from "../../../lib/api";
import { getChat } from "../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../lib/local-request";

export const dynamic = "force-dynamic";

// The office folder as the screens need it: where it is, its customers, its active listings.
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return respond("api.office.failed", () => getChat().officeInfo());
}

/** "İlan bilgileri": name, owner, price and size. An empty name goes back to the folder's own. */
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  if (typeof body.phone === "string") return respond("api.office.phone_failed", () => getChat().setAgentPhone(String(body.phone)));
  return respond("api.office.name_failed", () => getChat().nameListing(String(body.listing ?? ""), String(body.name ?? ""), String(body.owner ?? ""),
    body.details && typeof body.details === "object" ? (body.details as Record<string, unknown>) : undefined));
}
