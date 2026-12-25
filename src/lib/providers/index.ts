import type { AppConfig, ProviderConfig } from "../config";
import { createAgy } from "./agy";
import { createCodex } from "./codex";
import { createGrok } from "./grok";
import type { Provider } from "./types";

const FACTORIES: Record<string, (config: ProviderConfig) => Provider> = {
  agy: createAgy,
  codex: createCodex,
  grok: createGrok,
};

export function providerFor(config: AppConfig, id: string): Provider {
  const factory = FACTORIES[id];
  const providerConfig = config.providers[id];
  if (!factory || !providerConfig) throw new Error(`Unknown provider in config: ${id}`);
  return factory(providerConfig);
}
