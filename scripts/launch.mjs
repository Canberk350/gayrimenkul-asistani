// Desktop shortcut (via launch.vbs, no console window): brings the newest version if there is one,
// then opens the app, starting it if needed.
// Exit codes are turned into plain messages by launch.vbs:
//   0 opened, 2 the port is used by another program, 3 not built yet, 4 did not start, 5 busy starting
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { ROOT, appPort, health, isBuilt, isStale, keepLock, openBrowser, sleep, startServer, stopServer, takeLock, waitHealthy } from "./lib/app-control.mjs";
import { UPDATE_BRANCH, failedLately, findUpdate, isInstalled, rememberFailure } from "./lib/updates.mjs";

const port = appPort();
/** An update that was cut off leaves the old build aside and none in its place. */
const unfinished = () => !isBuilt() && existsSync(path.join(ROOT, ".next-prev"));

/** The update runs out of sight; a small window says why the app is not there yet. */
function runUpdate({ branch }) {
  const hidden = { cwd: ROOT, windowsHide: true, stdio: "ignore" };
  const splash = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", path.join(ROOT, "scripts", "guncelleniyor.ps1")],
    { ...hidden, env: { ...process.env, EMLAK_OWNER: String(process.pid) } });
  splash.on("error", () => {}); // the update goes on without it
  return new Promise((resolve) => {
    const end = () => { splash.kill(); resolve(); };
    const child = spawn(process.execPath, [path.join(ROOT, "scripts", "update.mjs"), "--auto"], { ...hidden, env: { ...process.env, EMLAK_UPDATE_BRANCH: branch } });
    child.on("error", end);
    child.on("close", end);
  });
}

async function update(now) {
  // An answer, a share or a video in the making is not cut off; the next click brings the update.
  if (now?.busy) return;
  const found = !now && unfinished() ? null : await findUpdate();
  // Asked again: looking took a moment.
  if (found && !failedLately(found.commit) && !(await health(port))?.busy) {
    await runUpdate(found);
    if (!(await isInstalled(found.commit))) rememberFailure(found.commit);
  }
  // Cut off, just now or last time: finished before anything else, or there is no app to open.
  if (unfinished()) await runUpdate({ branch: UPDATE_BRANCH });
}

async function main() {
  let now = await health(port);
  if (now === "other") return 2;
  if (!now && !isBuilt() && !unfinished()) return 3;

  const release = takeLock("launch");
  if (!release) {
    // Another click is starting or updating it: wait for that one instead of starting a second server.
    const h = await waitHealthy(port, 60_000);
    if (h) { openBrowser(port); return 0; }
    return 5;
  }
  const rest = keepLock("launch");
  try {
    await update(now).catch(() => {}); // whatever goes wrong here, the app still opens
    now = await health(port);
    if (now === "other") return 2;
    if (now && !now.busy && isStale(now)) {
      await stopServer(port);
      now = null;
    }
    if (!now) {
      if (!isBuilt()) return 4;
      startServer(port);
      if (!(await waitHealthy(port, 90_000))) return 4;
      await sleep(300);
    }
    openBrowser(port);
    return 0;
  } finally {
    rest();
    release();
  }
}

process.exitCode = await main();
