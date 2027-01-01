import { describe, expect, it } from "vitest";
import type { AppConfig } from "../src/lib/config";
import { parseAgyModels, parseCodexModels, parseGrokModels, validManual, type ProviderCatalog } from "../src/lib/models";
import { createAgy } from "../src/lib/providers/agy";
import { createCliProvider } from "../src/lib/providers/cli-provider";
import { classifyCommon } from "../src/lib/providers/classify";
import { parseCodexOutput } from "../src/lib/providers/codex";
import { parseGrokOutput } from "../src/lib/providers/grok";
import { sample } from "./samples";

describe("codex output", () => {
  it("reads the answer and tokens from a real exec --json run", () => {
    const run = sample("codex-turkish.txt");
    const reply = parseCodexOutput(run);
    expect(reply.text).toBe("Şişli'de ışıklı, \"geniş\" bir daire: ğüşıöç ĞÜŞİÖÇ");
    expect(reply.usage?.input_tokens).toBe(8261);
    expect(classifyCommon(run, reply)).toBeNull();
  });

  it("reports a failed turn", () => {
    const stdout = '{"type":"turn.failed","error":{"message":"You have hit your usage limit."}}\n';
    const run = { exitCode: 1, stdout, stderr: "", ms: 0, timedOut: false, cancelled: false };
    const reply = parseCodexOutput(run);
    expect(reply.text).toBe("");
    expect(classifyCommon(run, reply)).toBe("quota");
  });
});

describe("grok output", () => {
  it("reads the answer from a real json run", () => {
    const run = sample("grok-turkish.txt");
    const reply = parseGrokOutput(run);
    expect(reply.text).toBe("Şişli'de ışıklı, \"geniş\" bir daire: ğüşıöç ĞÜŞİÖÇ");
    expect(reply.usage?.output_tokens).toBe(723);
    expect(classifyCommon(run, reply)).toBeNull();
  });

  it("does not take a run stopped by the turn limit as an answer", () => {
    const run = sample("grok-restricted.txt");
    const reply = parseGrokOutput(run);
    expect(reply.text).toBe("");
    expect(reply.errorMessage).toBe("max_turn_requests");
    expect(classifyCommon(run, reply)).not.toBeNull();
  });
});

describe("model catalog", () => {
  it("groups agy's models into families with effort levels", () => {
    const run = sample("agy-models.txt");
    expect(parseAgyModels(run.stdout)).toEqual([
      { id: "gemini-helium", label: "Gemini Helium", efforts: ["low", "medium", "high", "xhigh"], defaultEffort: "medium" },
      { id: "gemini-4-hydrogen", label: "Gemini Hydrogen", efforts: ["low", "medium", "high", "xhigh"], defaultEffort: "medium" },
    ]);
  });

  it("lists only codex models Codex itself shows", () => {
    const models = parseCodexModels({
      models: [
        { slug: "gpt-a", display_name: "GPT-A", visibility: "list", default_reasoning_level: "medium",
          supported_reasoning_levels: [{ effort: "high" }, { effort: "low" }, { effort: "medium" }] },
        { slug: "hidden", visibility: "hide", supported_reasoning_levels: [{ effort: "low" }] },
      ],
    });
    expect(models).toEqual([{ id: "gpt-a", label: "GPT-A", description: undefined, efforts: ["low", "medium", "high"], defaultEffort: "medium" }]);
  });

  it("reads grok's models object", () => {
    const models = parseGrokModels({
      models: {
        "grok-x": { info: { id: "grok-x", name: "Grok X", reasoning_effort: "high",
          reasoning_efforts: [{ value: "xhigh" }, { value: "high" }, { value: "low" }] } },
      },
    });
    expect(models[0]).toMatchObject({ id: "grok-x", efforts: ["low", "high", "xhigh"], defaultEffort: "high" });
  });

  it("accepts a selection only if the catalog offers it", () => {
    const list: ProviderCatalog[] = [
      { id: "agy", label: "Gemini", cli: "agy", installed: true,
        models: [{ id: "gemini-helium", label: "H", efforts: ["low", "high"], defaultEffort: "low" }] },
      { id: "grok", label: "Grok", cli: "grok", installed: false,
        models: [{ id: "grok-4.7", label: "G", efforts: ["high"], defaultEffort: "high" }] },
    ];
    expect(validManual(list, { provider: "agy", model: "gemini-helium", effort: "high" })).toBe(true);
    expect(validManual(list, { provider: "agy", model: "gemini-helium", effort: "max" })).toBe(false);
    expect(validManual(list, { provider: "agy", model: "x & del", effort: "low" })).toBe(false);
    expect(validManual(list, { provider: "grok", model: "grok-4.7", effort: "high" })).toBe(false);
    expect(validManual(list, undefined)).toBe(false);
  });
});

describe("cli provider", () => {
  const base = { label: "X", command: "definitely-not-installed-cli", tiers: { light: { model: "m", effort: "low" }, strong: { model: "m", effort: "high" } }, timeoutMs: 1000, args: [], readsFiles: true };

  it("agy folds the effort into the model id", () => {
    expect(createAgy(base).modelId({ model: "gemini-helium", effort: "high" })).toBe("gemini-helium-high");
  });

  it("refuses model ids that could carry shell syntax", async () => {
    const provider = createCliProvider({ id: "t", stdin: (p) => p, parse: () => ({ text: "", deniedActions: [] }) }, base);
    const signal = new AbortController().signal;
    await expect(provider.run("x", { model: 'a" & calc', effort: "low" }, signal)).rejects.toThrow(/Refused/);
    await expect(provider.run("x", { model: "ok", effort: "LOW;" }, signal)).rejects.toThrow(/Refused/);
  });

  it("reports a missing CLI as not installed", async () => {
    const provider = createCliProvider({ id: "t", stdin: (p) => p, parse: () => ({ text: "", deniedActions: [] }) }, base);
    const run = await provider.run("x", { model: "ok", effort: "low" }, new AbortController().signal);
    expect(classifyCommon(run, { text: "", deniedActions: [] })).toBe("not_installed");
  });
});

// Keeps the real config honest: every provider's args must stay in the restricted mode.
describe("config/providers.json", async () => {
  const { loadConfig } = await import("../src/lib/config");
  const config: AppConfig = loadConfig();

  it("never uses bulk-approval or unsandboxed modes", () => {
    const all = JSON.stringify(config.providers);
    expect(all).not.toMatch(/dangerously|yolo|approval_policy|bypass|full-auto|danger-full-access|workspace-write/i);
  });

  it("lets the AIs only read: no command, write or page-opening tools anywhere", () => {
    const codex = config.providers.codex.args;
    expect(codex[codex.indexOf("--sandbox") + 1]).toBe("read-only");
    expect(codex).toContain("shell_tool");
    expect(config.providers.codex.readsFiles).toBe(true);
    expect(config.providers.grok).toMatchObject({ uploadsOnly: true, areas: [] });
    const grok = config.providers.grok.args;
    expect(grok[grok.indexOf("--tools") + 1]).toBe("read_file,list_dir,web_search");
    for (const tool of ["Bash", "Edit", "Write", "MCPTool", "WebFetch"]) expect(grok).toContain(tool);
    expect(Number(grok[grok.indexOf("--max-turns") + 1])).toBeLessThanOrEqual(12);
    const agy = JSON.stringify(config.providers.agy.files);
    for (const rule of ["command(*)", "write_file(*)", "edit_file(*)", "read_url(*)"]) expect(agy).toContain(rule);
    expect(agy).not.toMatch(/"allow":\[[^\]]*write/);
  });

  it("adds the office as readable and the sensitive folders as denied to each run", async () => {
    const { prepareGrok } = await import("../src/lib/providers/grok");
    const { prepareAgy } = await import("../src/lib/providers/agy");
    const ctx = { cwd: "C:\\ofis", readable: ["C:\\up"], denyRead: ["C:\\Users\\u\\.codex"] };
    const grok = prepareGrok({ files: {}, args: ["-p"] }, ctx).args;
    expect(grok).toEqual(["-p", "--allow", "Read(C:/ofis/**)", "--deny", "Read(C:/Users/u/.codex/**)"]);
    const base = { files: structuredClone(config.providers.agy.files ?? {}), args: ["x"] };
    const agy = prepareAgy(base, ctx);
    const permissions = (agy.files["agy-settings.json"] as { permissions: { allow: string[]; deny: string[] } }).permissions;
    expect(permissions.allow).toEqual(["read_file(C:\\ofis)", "read_file(C:\\up)"]);
    expect(permissions.deny).toContain("read_file(C:\\Users\\u\\.codex)");
    expect(permissions.deny).toContain("write_file(*)");
    expect(permissions.deny).not.toContain("read_file(*)");
    expect(agy.args).toEqual(["x", "--add-dir", "C:\\up"]);
    // The configured settings are not changed for the next run.
    expect(JSON.stringify(config.providers.agy.files)).not.toContain("ofis");
  });
});
