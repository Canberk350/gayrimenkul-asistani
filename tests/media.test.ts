import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { listVideos, mediaResponse } from "../src/lib/media";
import type { OfficeConfig } from "../src/lib/office";

let dir: string;
let file: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak medya "));
  mkdirSync(path.join(dir, "MÜŞTERİLER/ÖRNEK"), { recursive: true });
  mkdirSync(path.join(dir, ".gizli"));
  file = path.join(dir, "MÜŞTERİLER/ÖRNEK/ev.MP4");
  writeFileSync(file, "0123456789");
  writeFileSync(path.join(dir, ".gizli/x.mp4"), "x");
  writeFileSync(path.join(dir, "notlar.txt"), "x");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it("lists only videos, with paths from the office folder", () => {
  expect(listVideos({ root: dir } as OfficeConfig)).toEqual([{ path: "MÜŞTERİLER/ÖRNEK/ev.MP4", bytes: 10 }]);
});

it("answers the partial requests of a video player", async () => {
  const get = async (range: string | null) => {
    const r = mediaResponse(file, range);
    return [r.status, await r.text(), r.headers.get("content-range")];
  };
  expect(await get(null)).toEqual([200, "0123456789", null]);
  expect(await get("bytes=2-4")).toEqual([206, "234", "bytes 2-4/10"]);
  expect(await get("bytes=7-")).toEqual([206, "789", "bytes 7-9/10"]);
  expect(await get("bytes=-2")).toEqual([206, "89", "bytes 8-9/10"]);
  expect(await get("bytes=20-")).toEqual([416, "", "bytes */10"]);
});
