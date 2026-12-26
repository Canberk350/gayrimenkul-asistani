import { respond } from "../../../lib/api";
import { getDb } from "../../../lib/db";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { search } from "../../../lib/search";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return respond("api.search_failed", () => search(getDb(), new URL(request.url).searchParams.get("q") ?? ""));
}
