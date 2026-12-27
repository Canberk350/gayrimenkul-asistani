import type { NextConfig } from "next";

const config: NextConfig = {
  // Load these from node_modules at runtime instead of bundling them.
  serverExternalPackages: ["better-sqlite3", "playwright-core", "ws"],
  poweredByHeader: false,
};

export default config;
