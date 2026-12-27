import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { EXTENSION_ID } from "./daily-chrome";
import { log } from "./log";
import { projectRoot } from "./paths";
import { chromePath } from "./social";

// Chrome lets no program install an extension that is not in its store. scripts/eklenti-rehberi.ps1 does the
// next best thing: it frames the real buttons in Chrome one after the other, and the user presses them.

export const extensionDir = path.join(projectRoot, "chrome-eklentisi");

export interface GuideStatus { state: "running" | "ready" | "stopped"; text: string }

const STAGES: Record<string, string> = {
  opened: "Chrome açılıyor",
  step1: "Adım 1 / 3: Chrome'da kırmızı çerçeveli düğmeye tıklayın",
  step2: "Adım 2 / 3: Chrome'da kırmızı çerçeveli düğmeye tıklayın",
  step3: "Adım 3 / 3: Klasör Seç'e tıklayın",
  enable: "Eklenti kapalı duruyor, Chrome'da açın",
  installed: "Eklenti kuruldu, bağlantı deneniyor",
};
const STOPPED: Record<string, string> = {
  closed: "Kurulum yarım kaldı. İstediğiniz zaman yeniden başlatabilirsiniz.",
  timeout: "Uzun süre bir şeye tıklanmadığı için durduruldu. Yeniden başlatabilirsiniz.",
};
const FAILED = "Rehber açılamadı. Ayarlar'daki \"Elle kurmak isterseniz\" adımlarını izleyin.";

/** connect: tries the link with the extension and remembers it. */
export function createExtensionGuide(connect: () => Promise<void>, run: () => ChildProcess = runGuide) {
  let status: GuideStatus | null = null;
  return {
    status: () => status,
    start(): void {
      if (status?.state === "running") return;
      const now: GuideStatus = (status = { state: "running", text: STAGES.opened });
      let last = "";
      const child = run();
      child.stdout?.on("data", (chunk) => {
        last = String(chunk).trim().split(/\s+/).at(-1) || last;
        now.text = STAGES[last] ?? now.text;
      });
      const stop = (text: string) => { if (now.state === "running") Object.assign(now, { state: "stopped", text }); };
      child.on("error", () => stop(FAILED));
      child.on("close", async (code) => {
        log("info", "extension_guide.ended", { stage: last, code });
        if (last !== "installed") return stop(STOPPED[last] ?? FAILED);
        try {
          await connect();
          Object.assign(now, { state: "ready", text: "Hazır. Paylaşımlar artık her gün kullandığınız Chrome'da hazırlanacak." });
        } catch (error) {
          stop(error instanceof Error ? error.message : FAILED);
        }
      });
    },
  };
}

function runGuide(): ChildProcess {
  return spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", path.join(projectRoot, "scripts", "eklenti-rehberi.ps1")], {
    windowsHide: true, stdio: ["ignore", "pipe", "ignore"], timeout: 12 * 60_000,
    env: { ...process.env, EMLAK_CHROME: chromePath() ?? "", EMLAK_EXTENSION: extensionDir, EMLAK_EXTENSION_ID: EXTENSION_ID },
  });
}

const userData = () => path.join(process.env.LOCALAPPDATA ?? "", "Google", "Chrome", "User Data");

/**
 * Whether some profile of the everyday Chrome has the extension. Only this one entry of the settings file is
 * looked at. Null when it cannot be told: then nobody is bothered about it.
 */
export function extensionInstalled(dir = userData()): boolean | null {
  let read = false;
  try {
    for (const profile of readdirSync(dir).filter((n) => n === "Default" || /^Profile \d+$/.test(n))) {
      const file = path.join(dir, profile, "Secure Preferences");
      if (!existsSync(file)) continue;
      const entry = JSON.parse(readFileSync(file, "utf8")).extensions?.settings?.[EXTENSION_ID];
      read = true;
      if (entry?.path) return true;
    }
  } catch {
    return null;
  }
  return read ? false : null;
}
