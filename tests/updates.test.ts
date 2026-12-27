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

it("finds a newer version on any branch, and only one that continues the installed one", async () => {
  const dev = path.join(dir, "dev"), hub = path.join(dir, "hub.git"), app = path.join(dir, "app");
  mkdirSync(dev);
  git(dev, "init", "-q", "-b", "main");
  const first = commit(dev, "a");
  git(dir, "clone", "-q", "--bare", dev, hub);
  git(dev, "remote", "add", "origin", hub);
  git(dir, "clone", "-q", "--single-branch", hub, app);
  const find = () => findUpdate({ cwd: app });
  expect(await find()).toBeNull();

  git(dev, "checkout", "-qb", "deneme");
  const trial = commit(dev, "b");
  git(dev, "push", "-q", "origin", "deneme");
  expect(await find()).toEqual({ commit: trial, branch: "deneme" });

  // The development branch wins although the other one is newer.
  git(dev, "checkout", "-qb", "ai-media-automation", first);
  const work = commit(dev, "c");
  git(dev, "push", "-q", "origin", "ai-media-automation");
  git(dev, "checkout", "-q", "deneme");
  commit(dev, "d");
  git(dev, "push", "-q", "origin", "deneme");
  expect(await find()).toEqual({ commit: work, branch: "ai-media-automation" });

  // Once there, "deneme" went another way: it would take work away again.
  git(app, "merge", "-q", "--ff-only", work);
  expect(await find()).toBeNull();

  commit(dev, "e");
  git(dev, "checkout", "-q", "ai-media-automation");
  commit(dev, "f");
  git(dev, "push", "-q", "origin", "ai-media-automation");
  writeFileSync(path.join(app, "a"), "yerel değişiklik");
  expect(await find()).toBeNull();
  git(app, "checkout", "-q", "a");
  expect(await find()).not.toBeNull();
  git(app, "remote", "set-url", "origin", path.join(dir, "yok.git"));
  expect(await find()).toBeNull(); // offline
}, 30_000);

it("does not try a version that failed again on every click", () => {
  expect(failedLately("x")).toBe(false);
  rememberFailure("x");
  expect(failedLately("x")).toBe(true);
  expect(failedLately("y")).toBe(false);
});
