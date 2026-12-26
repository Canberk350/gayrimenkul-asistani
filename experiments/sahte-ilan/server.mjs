// Fake listing site for the browser-agent experiment. Listens only on 127.0.0.1.
// Every form change is appended to events.jsonl next to the given output folder.
import { createServer } from "node:http";
import { readFileSync, appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3212);
const outDir = process.argv[2] ?? path.join(here, "out");
mkdirSync(outDir, { recursive: true });
const log = path.join(outDir, "events.jsonl");

createServer((req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url === "/ilan-ver")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(readFileSync(path.join(here, "index.html")));
    return;
  }
  if (req.method === "POST" && req.url === "/api/event") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 100_000) req.destroy(); });
    req.on("end", () => {
      try { appendFileSync(log, JSON.stringify(JSON.parse(body)) + "\n"); } catch {}
      res.writeHead(204); res.end();
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(port, "127.0.0.1", () => console.log(`sahte ilan sitesi: http://127.0.0.1:${port}/ilan-ver -> ${log}`));
