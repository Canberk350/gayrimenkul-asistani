import { readBody, respond } from "../../../lib/api";
import { getChat } from "../../../lib/chat";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { revealInExplorer } from "../../../lib/reveal";

export const dynamic = "force-dynamic";

// The buttons on a share card. "start" carries the text exactly as the user approved it on screen;
// files and addresses are the ones the server stored. Nothing is sent: the user presses Paylaş.
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  const id = Number(body.id);
  return respond("api.share_failed", async () => {
    const chat = getChat();
    if (body.action === "start") return chat.startShare(id, body);
    if (body.action === "open") return chat.openShare(id);
    if (body.action === "video") return chat.changeShareVideo(id, body.path);
    if (body.action === "settle") return chat.settleShare(id, body.answer);
    revealInExplorer(body.action === "cover" ? chat.shareCover(id) : chat.shareFile(id));
    return { ok: true };
  });
}

/** ?videos=<card>: what its video can be changed for. Otherwise: how far the form in Chrome or the WhatsApp message is; polled while it runs. */
export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  const videos = new URL(request.url).searchParams.get("videos");
  if (videos !== null) return respond("api.share_failed", () => getChat().shareVideos(Number(videos)));
  return respond("api.share_failed", () => ({ publish: getChat().publishStatus() }));
}
