import path from "node:path";
import { readBody, respond } from "../../../lib/api";
import { UserError, getChat } from "../../../lib/chat";
import { openInChrome } from "../../../lib/daily-chrome";
import { extensionDir } from "../../../lib/extension-guide";
import { forbidden, isLocalRequest } from "../../../lib/local-request";
import { revealInExplorer } from "../../../lib/reveal";
import { chromePath, dailyAccounts, openSocial, socialAccounts, socialUrl } from "../../../lib/social";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isLocalRequest("GET", request.headers)) return forbidden();
  return respond("api.social_failed", () => {
    const chat = getChat();
    const daily = chat.dailyChrome();
    return { ...(daily ? dailyAccounts() : socialAccounts()), daily, extensionDir, offer: chat.offerChrome(), guide: chat.chromeGuide.status() };
  });
}

/** Opens a site for signing in, signing out or looking around: all by hand. Or: which Chrome shares are prepared in. */
export async function POST(request: Request) {
  if (!isLocalRequest("POST", request.headers)) return forbidden();
  const body = await readBody(request);
  return respond("api.social_failed", async () => {
    const chat = getChat();
    if (body.action === "extension") {
      revealInExplorer(path.join(extensionDir, "manifest.json"));
      return { ok: true };
    }
    if (body.action === "guide") {
      if (!chromePath()) throw new UserError("Google Chrome bulunamadı. Chrome kurulu olmalı.");
      chat.chromeGuide.start();
      return { ok: true };
    }
    if (body.action === "daily") {
      await chat.setDailyChrome(body.on === true);
      return { ok: true };
    }
    const url = socialUrl(String(body.id));
    if (chat.dailyChrome() && url) openInChrome(url);
    else {
      chat.needShareWindowClosed();
      if (!openSocial(String(body.id))) throw new UserError("Google Chrome bulunamadı. Chrome kurulu olmalı.");
    }
    return { ok: true };
  });
}
