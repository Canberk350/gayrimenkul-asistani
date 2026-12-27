import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { bySpan } from "../src/app/components/format";
import { EXTENSION_ID, findExtension } from "../src/lib/chrome-profile";
import { createExtensionGuide } from "../src/lib/extension-guide";

function guideWith(connect: () => Promise<void>) {
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter() });
  const guide = createExtensionGuide(connect, () => child as unknown as ChildProcess, async () => {});
  guide.start();
  return { guide, say: (word: string) => child.stdout.emit("data", `${word}\r\n`), end: () => child.emit("close", 0) };
}

it("connects by itself once the extension is in", async () => {
  const connect = vi.fn(async () => {});
  const { guide, say, end } = guideWith(connect);
  say("opened");
  say("step2");
  expect(guide.status()).toMatchObject({ state: "running", text: expect.stringContaining("Adım 2 / 3") });
  say("installed");
  end();
  await expect.poll(() => guide.status()?.state).toBe("ready");
  expect(connect).toHaveBeenCalledOnce();
});

it("says so when it was left halfway, or when the extension does not answer", async () => {
  const connect = vi.fn(async () => { throw new Error("Eklenti cevap vermedi."); });
  const left = guideWith(connect);
  left.say("step1");
  left.say("closed");
  left.end();
  expect(left.guide.status()).toMatchObject({ state: "stopped", text: expect.stringContaining("yarım kaldı") });
  expect(connect).not.toHaveBeenCalled();
  const silent = guideWith(connect);
  silent.say("installed");
  silent.end();
  await expect.poll(() => silent.guide.status()).toMatchObject({ state: "stopped", text: "Eklenti cevap vermedi." });
});

it("finds whose Chrome the extension is in, when there are several people", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "emlak chrome "));
  const write = (profile: string, settings: object) => {
    mkdirSync(path.join(dir, profile), { recursive: true });
    writeFileSync(path.join(dir, profile, "Secure Preferences"), JSON.stringify({ extensions: { settings } }));
  };
  const entry = (disable_reasons: number[]) => ({ [EXTENSION_ID]: { path: "C:/x", location: 4, disable_reasons } });
  expect(findExtension(path.join(dir, "yok"))).toEqual({ state: "unknown", profile: null });
  write("Default", {});
  write("Profile 1", {});
  writeFileSync(path.join(dir, "Local State"), JSON.stringify({ profile: { last_used: "Profile 1" } }));
  expect(findExtension(dir)).toEqual({ state: "missing", profile: "Profile 1" });
  write("Default", entry([1]));
  expect(findExtension(dir)).toEqual({ state: "disabled", profile: "Default" });
  write("Default", entry([]));
  expect(findExtension(dir)).toEqual({ state: "ready", profile: "Default" });
  write("Profile 1", entry([]));
  expect(findExtension(dir)).toEqual({ state: "ready", profile: "Profile 1" }); // in both: the one used last
  rmSync(dir, { recursive: true, force: true });
});

it("puts chats under today, yesterday, the day before, a week, a month and the past", () => {
  const days = ["2026-12-27", "2026-12-26", "2026-12-25", "2026-12-24", "2026-12-20", "2026-12-19", "2026-11-27", "2026-11-26", "2025-01-01"].map((day) => ({ day }));
  expect(bySpan(days, "2026-12-27").map(([name, list]) => [name, list.length])).toEqual([["Bugün", 1], ["Dün", 1], ["Önceki gün", 1], ["Son 1 hafta", 2], ["Son 1 ay", 2], ["Geçmiş işler", 2]]);
  expect(bySpan([{ day: "2026-12-26" }], "2026-12-27")).toEqual([["Dün", [{ day: "2026-12-26" }]]]);
});
