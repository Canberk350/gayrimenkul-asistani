import { UserError, getChat } from "../../../../lib/chat";
import { respond } from "../../../../lib/api";
import { forbidden, isLocalRequest } from "../../../../lib/local-request";
import { isVideo, listVideos, mediaResponse } from "../../../../lib/media";
import { findEntry } from "../../../../lib/moves";
import { loadOffice, officeExists } from "../../../../lib/office";

export const dynamic = "force-dynamic";

// GET            the office's videos, for the share screen
// GET ?path=...  one of them;  GET ?share=12  the video of a share card
export async function GET(request: Request) {
  // A <video> tag on another web site sends no Origin; Sec-Fetch-Site gives it away.
  const site = request.headers.get("sec-fetch-site");
  if (!isLocalRequest("GET", request.headers) || (site && site !== "same-origin" && site !== "none")) return forbidden();
  const params = new URL(request.url).searchParams;
  const office = loadOffice();
  const wanted = params.get("path");
  const share = params.get("share");
  if (wanted === null && share === null) {
    return respond("api.share.videos_failed", () => ({ videos: officeExists(office) ? listVideos(office) : [] }));
  }
  try {
    const file = share !== null ? getChat().shareFile(Number(share)) : findEntry(office, wanted!).full;
    if (!isVideo(file)) throw new UserError("Video değil.");
    return mediaResponse(file, request.headers.get("range"));
  } catch {
    return Response.json({ error: "Video bulunamadı." }, { status: 404 });
  }
}
