// Starting, finding and stopping the app's server. Used by the desktop shortcut (launch.mjs) and
// the updater (update.mjs). Only a server that answers /api/health as "emlak-asistani" is ever
// stopped; anything else on the port is left alone.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Same rule as src/lib/paths.ts. */
export function dataRoot() {
  if (process.env.EMLAK_DATA_DIR) return process.env.EMLAK_DATA_DIR;
  return path.join(process.env.LOCALAPPDATA ?? path.join(homedir(), ".local", "share"), "EmlakAsistani");
}

export function appPort(root = ROOT) {
  if (process.env.EMLAK_PORT) return Number(process.env.EMLAK_PORT);
  return JSON.parse(readFileSync(path.join(root, "config", "app.json"), "utf8")).port;
}

export const appUrl = (port) => `http://127.0.0.1:${port}`;

/** Our server's health answer, "other" if something else holds the port, or null if it is free. */
export async function health(port, timeoutMs = 2500) {
  try {
    const response = await fetch(`${appUrl(port)}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await response.json().catch(() => null);
    if (body?.app === "emlak-asistani") return body;
    return "other";
  } catch {
    return (await portOpen(port)) ? "other" : null;
  }
}

export function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
    socket.setTimeout(1500, () => { socket.destroy(); resolve(false); });
  });
}

export const isBuilt = (root = ROOT) => existsSync(path.join(root, ".next", "BUILD_ID"));

/** Whether the server was started before the app was last built: it still runs the old code. */
export function isStale(h, root = ROOT) {
  try {
    return !(h.startedAt > statSync(path.join(root, ".next", "BUILD_ID")).mtimeMs);
  } catch {
    return false; // no build: nothing newer to start
  }
}

/** Starts `next start` hidden and detached, output to the app's log folder. Returns the pid. */
export function startServer(port, root = ROOT) {
  const logs = path.join(dataRoot(), "logs");
  mkdirSync(logs, { recursive: true });
  const out = openSync(path.join(logs, "server.log"), "a");
  const child = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: root, detached: true, windowsHide: true, stdio: ["ignore", out, out],
    env: { ...process.env, NODE_ENV: "production" },
  });
  child.unref();
  closeSync(out);
  writeFileSync(path.join(dataRoot(), "app.pid"), String(child.pid));
  return child.pid;
}

export async function waitHealthy(port, ms = 60_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const h = await health(port, 1500);
    if (h && h !== "other") return h;
    await sleep(500);
  }
  return null;
}

/** Stops our server on this port (and its child processes). False if it was not running. */
export async function stopServer(port) {
  const h = await health(port);
  if (!h || h === "other") return false;
  const pids = new Set([h.pid]);
  try {
    pids.add(Number(readFileSync(path.join(dataRoot(), "app.pid"), "utf8")));
  } catch {
    // Started some other way: the pid from /api/health is enough.
  }
  for (const pid of pids) if (pid > 0) spawnSync("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
  for (let i = 0; i < 40 && (await portOpen(port)); i++) await sleep(250);
  return true;
}

/** Opens the default browser on the app. The URL is fixed, so nothing user-typed reaches the shell. */
export function openBrowser(port) {
  if (process.env.EMLAK_NO_BROWSER) return; // tests
  spawn("rundll32.exe", ["url.dll,FileProtocolHandler", appUrl(port)], { detached: true, stdio: "ignore" }).unref();
}

/** A lock so two quick double-clicks do not start two servers. Stale after 2 minutes. */
export function takeLock(name) {
  const file = path.join(dataRoot(), `${name}.lock`);
  mkdirSync(dataRoot(), { recursive: true });
  try {
    if (Date.now() - statSync(file).mtimeMs > 120_000) rmSync(file, { force: true });
  } catch {
    // No lock yet.
  }
  try {
    writeFileSync(file, String(process.pid), { flag: "wx" });
    return () => rmSync(file, { force: true });
  } catch {
    return null;
  }
}

/** Keeps a lock fresh through long work such as an update. Returns the way to stop. */
export function keepLock(name) {
  const file = path.join(dataRoot(), `${name}.lock`);
  const timer = setInterval(() => {
    try { utimesSync(file, new Date(), new Date()); } catch { /* gone: nothing to keep */ }
  }, 20_000);
  return () => clearInterval(timer);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
