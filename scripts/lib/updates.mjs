// Looks for a newer version when the app is opened from the desktop shortcut (launch.mjs).
// It only looks; the update itself, with its backup and way back, is always scripts/update.mjs.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, dataRoot } from "./app-control.mjs";

/** Development goes on in this branch, so it wins when more than one branch has something newer. */
export const UPDATE_BRANCH = "ai-media-automation";
/** A version that would not run is not tried again on every click, only once a day. */
const RETRY_MS = 24 * 60 * 60 * 1000;

function git(args, { cwd = ROOT, timeout = 5000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn("git", args, {
      cwd, timeout, windowsHide: true, stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" }, // never a sign-in window
    });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.on("error", () => resolve({ ok: false, out: "" }));
    child.on("close", (code) => resolve({ ok: code === 0, out: out.trim() }));
  });
}

/**
 * The newest version on any branch that continues the installed one, or null. Offline, a folder
 * with local changes, or a branch that went another way: null, and the app simply opens.
 */
export async function findUpdate({ cwd = ROOT, fetchMs = 8000 } = {}) {
  const dirty = await git(["status", "--porcelain", "--untracked-files=no"], { cwd });
  if (!dirty.ok || dirty.out) return null;
  const fetched = await git(["fetch", "--quiet", "--no-tags", "--prune", "origin", "+refs/heads/*:refs/remotes/origin/*"], { cwd, timeout: fetchMs });
  if (!fetched.ok) return null;
  const refs = await git(["for-each-ref", "--sort=-committerdate", "--contains=HEAD", "--format=%(objectname) %(symref) %(refname:lstrip=3)", "refs/remotes/origin"], { cwd });
  const head = (await git(["rev-parse", "HEAD"], { cwd })).out;
  const newer = refs.out.split("\n").map((line) => /^(\S+) {2}(\S+)$/.exec(line.trimEnd())).filter(Boolean)
    .map(([, commit, branch]) => ({ commit, branch })).filter((v) => v.commit !== head);
  return newer.find((v) => v.branch === UPDATE_BRANCH) ?? newer[0] ?? null;
}

/** Whether the folder stands on this version now. The window of the update cannot say how it ended. */
export const isInstalled = async (commit, cwd = ROOT) => (await git(["merge-base", "--is-ancestor", commit, "HEAD"], { cwd })).ok;

const memory = () => path.join(dataRoot(), "update-failed.json");

export function rememberFailure(commit) {
  mkdirSync(dataRoot(), { recursive: true });
  writeFileSync(memory(), JSON.stringify({ commit, at: Date.now() }));
}

export function failedLately(commit) {
  try {
    const last = JSON.parse(readFileSync(memory(), "utf8"));
    return last.commit === commit && Date.now() - last.at < RETRY_MS;
  } catch {
    return false;
  }
}
