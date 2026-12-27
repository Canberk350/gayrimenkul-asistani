// A rough stand-in for Instagram's "Oluştur" flow, for testing who can fill it without sharing.
// Usage: node experiments/sahte-instagram/server.mjs [port] [sahte-facebook|sahte-youtube|sahte-linkedin|sahte-whatsapp]   (listens on 127.0.0.1 only)
//   /            the page; ?giris=1 starts signed out, ?bozuk=1 has a renamed button
//   /durum       what has been filled in so far, as JSON;  POST /sifirla clears it
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const EMPTY = { video: null, crop: "1:1", cover: null, caption: "", step: "ana sayfa", shared: 0, clicks: 0 };

/** page: which fake site, the name of its folder. */
export function startFakeInstagram(port = 0, site = "sahte-instagram") {
  const page = path.join(here, "..", site, "index.html");
  let state = { ...EMPTY };
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        if (url.pathname === "/sifirla") state = { ...EMPTY };
        if (url.pathname === "/olay") {
          const change = JSON.parse(body);
          if (change.share) state.shared++;
          else if (change.click) state.clicks++;
          else Object.assign(state, change);
        }
        res.writeHead(204).end();
      });
    } else if (url.pathname === "/durum") {
      res.writeHead(200, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(state));
    } else if (url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(readFileSync(page));
    } else res.writeHead(404).end();
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({
    url: `http://127.0.0.1:${server.address().port}/`, state: () => state, close: () => server.close(),
  })));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log((await startFakeInstagram(Number(process.argv[2] ?? 3212), process.argv[3])).url);
}
