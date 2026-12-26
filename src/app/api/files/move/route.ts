import { readBody, respond } from "../../../../lib/api";
import { getChat } from "../../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";

export const dynamic = "force-dynamic";

// "Taşı" and "Geri al" under an answer. Only the message is named here; the paths come from the
// list the user saw, which the server stored.
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.files.move_failed", () => getChat().runMoves(Number(body.message), body.action === "undo" ? "undo" : "apply"));
}
