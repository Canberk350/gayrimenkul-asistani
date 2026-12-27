import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { EXTENSION_ID, findExtension } from "./chrome-profile";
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
  managed: "Bu Chrome hesabını yöneten kurum eklenti kurulmasını kapatmış. Paylaşımlar ayrı Chrome penceresinde hazırlanır.",
};
const FAILED = "Rehber açılamadı. Ayarlar'daki \"Elle kurmak isterseniz\" adımlarını izleyin.";

/** connect: tries the link with the extension and remembers it. */
export function createExtensionGuide(connect: () => Promise<void>, run: () => ChildProcess = runGuide, written = untilWritten) {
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
      let errors = ""; // the last ones only, for the support file
      child.stderr?.on("data", (chunk) => { errors = (errors + chunk).slice(-600); });
      const stop = (text: string) => { if (now.state === "running") Object.assign(now, { state: "stopped", text }); };
      child.on("error", () => stop(FAILED));
      child.on("close", async (code) => {
        log("info", "extension_guide.ended", { stage: last, code, errors: errors.trim() });
        if (last !== "installed") return stop(STOPPED[last] ?? FAILED);
        try {
          await written();
          await connect();
          Object.assign(now, { state: "ready", text: "Hazır. Paylaşımlar artık her gün kullandığınız Chrome'da hazırlanacak." });
        } catch (error) {
          stop(error instanceof Error ? error.message : FAILED);
        }
      });
    },
  };
}

/** Chrome writes down a new extension only after some seconds; until then it is not known whose Chrome it is in. */
async function untilWritten(): Promise<void> {
  for (let i = 0; i < 30 && !["ready", "unknown"].includes(findExtension().state); i++) await new Promise((r) => setTimeout(r, 500));
}

function runGuide(): ChildProcess {
  return spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", path.join(projectRoot, "scripts", "eklenti-rehberi.ps1")], {
    windowsHide: true, stdio: ["ignore", "pipe", "pipe"], timeout: 12 * 60_000,
    env: { ...process.env, EMLAK_CHROME: chromePath() ?? "", EMLAK_EXTENSION: extensionDir, EMLAK_EXTENSION_ID: EXTENSION_ID, EMLAK_PROFILE_NAME: findExtension().profile ?? "" },
  });
}
