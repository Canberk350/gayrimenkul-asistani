import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { BrowserContext } from "playwright-core";
import { WebSocketServer, type WebSocket } from "ws";
import { EXTENSION_ID, findExtension, profileArgument } from "./chrome-profile";
import { chromePath } from "./social";

// The Chrome the user has open every day, with the accounts already signed in. Chrome lets no program from
// outside drive that profile; the app's own extension (chrome-eklentisi/) does it for one tab that it opens
// itself. Here is the other end: Playwright speaks to this server as if to a browser, and the server passes
// everything about that one tab on to the extension.

const CONNECT_MS = 12_000;

export class NoExtension extends Error {}

interface FromExtension { id?: number; result?: unknown; error?: string; method?: string; params?: unknown; session?: string }
interface FromPlaywright { id: number; method: string; params?: Record<string, unknown>; sessionId?: string }

/** Opens an address in the running Chrome, or starts it: as the person who has the extension. */
export type OpenAddress = (url: string) => void;
export const openInChrome: OpenAddress = (url) => {
  const chrome = chromePath();
  if (!chrome) throw new NoExtension("chrome");
  spawn(chrome, [...profileArgument(findExtension().profile), url], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
};

/** Asks the extension to put the tab and its window in front. */
const fronts = new WeakMap<BrowserContext, () => Promise<unknown>>();
export const isDaily = (context: BrowserContext) => fronts.has(context);
export const dailyToFront = (context: BrowserContext) => fronts.get(context)?.().catch(() => {});

export async function connectDailyChrome(open: OpenAddress = openInChrome, waitMs = CONNECT_MS): Promise<BrowserContext> {
  const key = randomBytes(24).toString("hex");
  const http = createServer((_, res) => void res.writeHead(404).end());
  await new Promise<void>((resolve, reject) => http.once("error", reject).listen(0, "127.0.0.1", resolve));
  const { port } = http.address() as AddressInfo;
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 * 1024 });
  let extension: WebSocket | null = null;
  let playwright: WebSocket | null = null;
  const stop = () => {
    extension?.close();
    playwright?.close();
    http.close();
  };

  let last = 0;
  const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  const ask = (method: string, params?: unknown, session?: string) => new Promise<unknown>((resolve, reject) => {
    if (extension?.readyState !== 1) return reject(new Error("closed"));
    waiting.set(++last, { resolve, reject });
    extension.send(JSON.stringify({ id: last, method, params, session }));
  });

  const TAB = "emlak-tab";
  let info: Record<string, unknown> = {};
  const toPlaywright = (message: object) => { if (playwright?.readyState === 1) playwright.send(JSON.stringify(message)); };
  /** What Playwright asks of the browser itself is answered here; there is only one tab. */
  async function answer({ method, params, sessionId }: FromPlaywright): Promise<unknown> {
    if (sessionId) return ask(method, params, sessionId === TAB ? undefined : sessionId);
    if (method === "Browser.getVersion") return { protocolVersion: "1.3", product: "Chrome/Emlak-Asistani", revision: "", userAgent: "", jsVersion: "" };
    if (method === "Target.setAutoAttach") {
      info = ((await ask("emlak.open")) as { targetInfo: Record<string, unknown> }).targetInfo;
      toPlaywright({ method: "Target.attachedToTarget", params: { sessionId: TAB, targetInfo: { ...info, attached: true }, waitingForDebugger: false } });
      return {};
    }
    if (method === "Target.getTargetInfo") return { targetInfo: info };
    if (method === "Browser.setDownloadBehavior") return {};
    throw new Error(`not available: ${method}`);
  }

  const connected = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new NoExtension("no answer")), waitMs);
    http.on("upgrade", (request, socket, head) => {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const isExtension = url.pathname === "/eklenti";
      // Web pages cannot send this Origin, and nobody else knows the key.
      const allowed = url.searchParams.get("anahtar") === key && (isExtension
        ? !extension && request.headers.origin === `chrome-extension://${EXTENSION_ID}`
        : url.pathname === "/tarayici" && !playwright && !request.headers.origin);
      if (!allowed) return void socket.destroy();
      sockets.handleUpgrade(request, socket, head, (ws) => {
        ws.on("close", stop);
        ws.on("error", stop);
        if (isExtension) {
          extension = ws;
          clearTimeout(timer);
          ws.on("message", (data) => {
            const m = JSON.parse(String(data)) as FromExtension;
            if (m.id === undefined) return toPlaywright({ method: m.method, params: m.params, sessionId: m.session ?? TAB });
            const w = waiting.get(m.id);
            waiting.delete(m.id);
            if (m.error === undefined) w?.resolve(m.result);
            else w?.reject(new Error(m.error));
          });
          resolve();
        } else {
          playwright = ws;
          ws.on("message", (data) => {
            const m = JSON.parse(String(data)) as FromPlaywright;
            answer(m).then((result) => toPlaywright({ id: m.id, sessionId: m.sessionId, result }),
              (error: Error) => toPlaywright({ id: m.id, sessionId: m.sessionId, error: { code: -32000, message: error.message } }));
          });
        }
      });
    });
  });

  try {
    open(`chrome-extension://${EXTENSION_ID}/baglan.html?port=${port}&anahtar=${key}`);
    await connected;
    const { chromium } = await import("playwright-core");
    const browser = await chromium.connectOverCDP(`ws://127.0.0.1:${port}/tarayici?anahtar=${key}`, { isLocal: true, noDefaults: true, timeout: 20_000 });
    const context = browser.contexts()[0];
    fronts.set(context, () => ask("emlak.front"));
    return context;
  } catch (error) {
    stop();
    throw error;
  }
}
