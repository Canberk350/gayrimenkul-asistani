import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
// @ts-expect-error plain .mjs helper used by the desktop shortcut
import { failedLately, findUpdate, rememberFailure } from "../scripts/lib/updates.mjs";

let dir: string;
const saved = process.env.EMLAK_DATA_DIR;
let clock = 1_700_000_000;
const git = (cwd: string, ...args: string[]) => {
  const date = `${(clock += 60)} +0000`;
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, encoding: "utf8", stdio: "pipe", env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }).trim();
};
const commit = (cwd: string, name: string) => {
  writeFileSync(path.join(cwd, name), name);
  git(cwd, "add", ".");
  git(cwd, "commit", "-qm", name);
  return git(cwd, "rev-parse", "HEAD");
};

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "emlak güncelle "));
  process.env.EMLAK_DATA_DIR = path.join(dir, "veri");
});
afterAll(() => {
  if (saved === undefined) delete process.env.EMLAK_DATA_DIR;
  else process.env.EMLAK_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

it("takes updates from main alone, whatever branch the folder was installed from", async () => {
  const dev = path.join(dir, "dev"), hub = path.join(dir, "hub.git"), app = path.join(dir, "app");
  mkdirSync(dev);
  git(dev, "init", "-q", "-b", "main");
  commit(dev, "a");
  git(dir, "clone", "-q", "--bare", dev, hub);
  git(dev, "remote", "add", "origin", hub);
  git(dev, "checkout", "-qb", "ai-media-automation");
  commit(dev, "b");
  git(dev, "push", "-q", "origin", "ai-media-automation");
  // As on the computers installed before the merge: that branch, and nothing known of the others.
  git(dir, "clone", "-q", "--single-branch", "--branch", "ai-media-automation", hub, app);
  const find = () => findUpdate({ cwd: app });
  expect(await find()).toBeNull();

  commit(dev, "c");
  git(dev, "push", "-q", "origin", "ai-media-automation");
  expect(await find()).toBeNull(); // unfinished work on another branch stays there

  git(dev, "checkout", "-q", "main");
  git(dev, "merge", "-q", "--no-ff", "-m", "merge", "ai-media-automation");
  const merged = git(dev, "rev-parse", "HEAD");
  git(dev, "push", "-q", "origin", "main");
  expect(await find()).toEqual({ commit: merged, branch: "main" });

  writeFileSync(path.join(app, "a"), "yerel değişiklik");
  expect(await find()).toBeNull();
  git(app, "checkout", "-q", "a");
  git(app, "merge", "-q", "--ff-only", merged);
  expect(await find()).toBeNull();
  git(app, "remote", "set-url", "origin", path.join(dir, "yok.git"));
  expect(await find()).toBeNull(); // offline
}, 30_000);

it("does not try a version that failed again on every click", () => {
  expect(failedLately("x")).toBe(false);
  rememberFailure("x");
  expect(failedLately("x")).toBe(true);
  expect(failedLately("y")).toBe(false);
});
