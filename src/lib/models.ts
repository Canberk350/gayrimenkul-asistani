import { readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import type { AppConfig } from "./config";
import { log } from "./log";
import { findCommand, runProcess } from "./providers/process";
import type { Selection } from "./routing";

// The model menu: every model and effort level the installed CLIs offer, read from the CLIs
// themselves (agy models, codex and grok model caches) so the list follows their updates.

export interface ModelOption {
  id: string;
  label: string;
  description?: string;
  efforts: string[];
  defaultEffort: string;
}

export interface ProviderCatalog {
  id: string;
  label: string;
  cli: string;
  installed: boolean;
  models: ModelOption[];
}

export const EFFORT_ORDER = ["minimal", "low", "medium", "high", "xhigh", "max"];

const sortEfforts = (efforts: string[]) =>
  [...new Set(efforts)].sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b));

/** `agy models`: one line per model and level, "gemini-helium-high<TAB>Gemini Helium (High)". */
export function parseAgyModels(text: string): ModelOption[] {
  const families = new Map<string, { label: string; efforts: string[] }>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([a-z0-9][a-z0-9.-]*?)-(low|medium|high|xhigh|max)\s+(.+?)(?:\s*\([^)]*\))?\s*$/i.exec(line.trim());
    if (!match) continue;
    const [, family, effort, label] = match;
    const entry = families.get(family) ?? { label, efforts: [] };
    entry.efforts.push(effort.toLowerCase());
    families.set(family, entry);
  }
  return [...families].map(([id, { label, efforts }]) => {
    const sorted = sortEfforts(efforts);
    return { id, label, efforts: sorted, defaultEffort: sorted.includes("medium") ? "medium" : sorted[0] };
  });
}

/** ~/.codex/models_cache.json: only models Codex itself lists (visibility "list"). */
export function parseCodexModels(cache: unknown): ModelOption[] {
  const models = (cache as { models?: unknown[] } | null)?.models;
  if (!Array.isArray(models)) return [];
  return models.flatMap((raw) => {
    const m = raw as {
      slug?: string; display_name?: string; description?: string; visibility?: string;
      supported_reasoning_levels?: { effort?: string }[]; default_reasoning_level?: string;
    };
    if (!m.slug || m.visibility !== "list") return [];
    const efforts = sortEfforts((m.supported_reasoning_levels ?? []).flatMap((l) => (l.effort ? [l.effort] : [])));
    if (efforts.length === 0) return [];
    const fallback = efforts.includes("medium") ? "medium" : efforts[0];
    return [{
      id: m.slug, label: m.display_name ?? m.slug, description: m.description, efforts,
      defaultEffort: m.default_reasoning_level && efforts.includes(m.default_reasoning_level) ? m.default_reasoning_level : fallback,
    }];
  });
}

/** ~/.grok/models_cache.json: models is an object keyed by id, each with info. */
export function parseGrokModels(cache: unknown): ModelOption[] {
  const models = (cache as { models?: Record<string, unknown> } | null)?.models;
  if (!models || typeof models !== "object") return [];
  return Object.values(models).flatMap((raw) => {
    const info = (raw as { info?: Record<string, unknown> })?.info as
      | { id?: string; name?: string; description?: string; hidden?: boolean; reasoning_effort?: string;
          reasoning_efforts?: { value?: string }[] }
      | undefined;
    if (!info?.id || info.hidden) return [];
    const efforts = sortEfforts((info.reasoning_efforts ?? []).flatMap((e) => (e.value ? [e.value] : [])));
    if (efforts.length === 0) efforts.push(info.reasoning_effort ?? "high");
    return [{
      id: info.id, label: info.name ?? info.id, description: info.description, efforts,
      defaultEffort: info.reasoning_effort && efforts.includes(info.reasoning_effort) ? info.reasoning_effort : efforts[0],
    }];
  });
}

function readHomeJson(relative: string): unknown {
  try {
    return JSON.parse(readFileSync(path.join(homedir(), relative), "utf8"));
  } catch {
    return null;
  }
}

async function readModels(id: string, command: string): Promise<ModelOption[]> {
  if (id === "agy") {
    const result = await runProcess(command, ["models"], { cwd: tmpdir(), input: "", timeoutMs: 30_000 });
    return parseAgyModels(result.stdout);
  }
  if (id === "codex") return parseCodexModels(readHomeJson(".codex/models_cache.json"));
  if (id === "grok") return parseGrokModels(readHomeJson(".grok/models_cache.json"));
  return [];
}

const CACHE_MS = 10 * 60_000;
const holder = globalThis as unknown as { emlakCatalog?: { at: number; value: Promise<ProviderCatalog[]> } };

/** Kept for ten minutes: `agy models` asks the server and takes a few seconds. */
export function catalog(config: AppConfig, fresh = false): Promise<ProviderCatalog[]> {
  const cached = holder.emlakCatalog;
  if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const value = Promise.all(
    config.order.map(async (id): Promise<ProviderCatalog> => {
      const provider = config.providers[id];
      const cli = config.accounts[id]?.cli ?? provider.command;
      const command = findCommand(provider.command);
      let models: ModelOption[] = [];
      if (command) {
        try {
          models = await readModels(id, command);
        } catch (error) {
          log("warn", "models.read_failed", { id, error: String(error) });
        }
      }
      // If the CLI's list cannot be read, the configured light/strong models still work.
      if (models.length === 0) {
        const byModel = new Map<string, string[]>();
        for (const t of Object.values(provider.tiers)) byModel.set(t.model, [...(byModel.get(t.model) ?? []), t.effort]);
        models = [...byModel].map(([model, efforts]) => {
          const sorted = sortEfforts(efforts);
          return { id: model, label: model, efforts: sorted, defaultEffort: sorted[0] };
        });
      }
      return { id, label: provider.label, cli, installed: command !== null, models };
    }),
  );
  holder.emlakCatalog = { at: Date.now(), value };
  return value;
}

/** A manual pick is used only if the catalog offers exactly that provider, model and effort. */
export function validManual(
  list: ProviderCatalog[], s: { provider?: unknown; model?: unknown; effort?: unknown } | undefined,
): s is Extract<Selection, { mode: "manual" }> {
  if (!s || typeof s.provider !== "string" || typeof s.model !== "string" || typeof s.effort !== "string") return false;
  const model = list.find((p) => p.id === s.provider && p.installed)?.models.find((m) => m.id === s.model);
  return Boolean(model?.efforts.includes(s.effort));
}
