import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20_000,
    // Vitest 5's on-disk module cache broke every second run here ("reading 'config'"); off.
    fsModuleCache: false,
    // Tests never write to the real data folder.
    env: { EMLAK_DATA_DIR: path.join(tmpdir(), "emlak-asistani-test-data") },
  },
});
