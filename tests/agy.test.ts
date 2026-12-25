import { describe, expect, it } from "vitest";
import { parseAgyOutput } from "../src/lib/providers/agy";
import { classifyCommon } from "../src/lib/providers/classify";
import type { ProcessResult } from "../src/lib/providers/types";
import { sample } from "./samples";

const result = (over: Partial<ProcessResult>): ProcessResult => ({
  exitCode: 1, stdout: "", stderr: "", ms: 0, timedOut: false, cancelled: false, ...over,
});

describe("agy output", () => {
  it("reads the answer from a real stream-json run", () => {
    const run = sample("agy-turkish.txt");
    const reply = parseAgyOutput(run);
    expect(reply.text).toBe("Şişli'de ışıklı, \"geniş\" bir daire: ğüşıöç ĞÜŞİÖÇ");
    expect(reply.usage?.input_tokens).toBe(11978);
    expect(classifyCommon(run, reply)).toBeNull();
  });

  it("treats a refused tool with an empty answer as no answer, not success", () => {
    const run = sample("agy-restricted.txt");
    const reply = parseAgyOutput(run);
    expect(run.exitCode).toBe(0);
    expect(reply.text).toBe("");
    expect(reply.deniedActions).toEqual(["read_file"]);
    expect(classifyCommon(run, reply)).toBe("no_answer");
  });

  it("reads an invalid-setting error from stderr", () => {
    const run = result({ stderr: 'Error: --settings: invalid value for setting "agentMode"' });
    expect(classifyCommon(run, parseAgyOutput(run))).toBe("unknown");
  });
});

describe("error kinds", () => {
  const empty = { text: "", deniedActions: [] };
  it.each([
    ["Error: You have reached your weekly limit.", "quota"],
    ["RESOURCE_EXHAUSTED: quota exceeded", "quota"],
    ["429 Too Many Requests", "rate_limit"],
    ["Not signed in. Run agy login", "login_required"],
    ["dial tcp: lookup example.googleapis.com: no such host", "network"],
    ["getaddrinfo ENOTFOUND oauth2.googleapis.com", "network"],
    ["something else entirely", "unknown"],
  ])("%s -> %s", (stderr, kind) => {
    expect(classifyCommon(result({ stderr }), empty)).toBe(kind);
  });

  it("cancel and timeout win over the text", () => {
    expect(classifyCommon(result({ cancelled: true, stderr: "quota" }), empty)).toBe("cancelled");
    expect(classifyCommon(result({ timedOut: true }), empty)).toBe("timeout");
    expect(classifyCommon(result({ spawnError: "ENOENT" }), empty)).toBe("not_installed");
  });
});
