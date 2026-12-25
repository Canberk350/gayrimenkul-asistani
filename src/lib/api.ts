import { UserError } from "./chat";
import { log } from "./log";
import { errorText } from "./messages-tr";

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function sessionParam(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** UserError messages are shown as they are; anything else is logged and hidden. */
export async function respond(event: string, work: () => Promise<unknown> | unknown): Promise<Response> {
  try {
    return Response.json(await work());
  } catch (error) {
    if (error instanceof UserError) return Response.json({ error: error.message }, { status: 400 });
    log("error", event, { error: String(error), stack: (error as Error).stack });
    return Response.json({ error: errorText("unknown", "") }, { status: 500 });
  }
}
