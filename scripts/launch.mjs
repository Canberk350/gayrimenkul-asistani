// Desktop shortcut (via launch.vbs, no console window): opens the app, starting it if needed.
// Exit codes are turned into plain messages by launch.vbs:
//   0 opened, 2 the port is used by another program, 3 not built yet, 4 did not start, 5 busy starting
import { appPort, health, isBuilt, openBrowser, sleep, startServer, takeLock, waitHealthy } from "./lib/app-control.mjs";

const port = appPort();

async function main() {
  const now = await health(port);
  if (now && now !== "other") { openBrowser(port); return 0; }
  if (now === "other") return 2;
  if (!isBuilt()) return 3;

  const release = takeLock("launch");
  if (!release) {
    // Another click is starting it: wait for that one instead of starting a second server.
    const h = await waitHealthy(port, 60_000);
    if (h) { openBrowser(port); return 0; }
    return 5;
  }
  try {
    startServer(port);
    const h = await waitHealthy(port, 90_000);
    if (!h) return 4;
    await sleep(300);
    openBrowser(port);
    return 0;
  } finally {
    release();
  }
}

process.exitCode = await main();
