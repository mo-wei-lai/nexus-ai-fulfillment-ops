import { fileURLToPath } from "node:url";
import path from "node:path";
import vinext from "vinext";
import { defineConfig } from "vite";
import { sites } from "../build/sites-vite-plugin";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const statePath =
  process.env.BENCHMARK_STATE_PATH ??
  path.join(projectRoot, "benchmarks", ".temporary-state");

const localBindingConfig = {
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  d1_databases: [
    {
      binding: "DB",
      database_name: "site-creator-d1",
      database_id: "00000000-0000-4000-8000-000000000000",
    },
  ],
};

export default defineConfig(async () => {
  process.env.WRANGLER_WRITE_LOGS = "false";
  process.env.WRANGLER_LOG_PATH = path.join(statePath, "logs");
  process.env.MINIFLARE_REGISTRY_PATH = path.join(statePath, "registry");
  process.env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = "false";
  process.env.LLM_API_KEY = "";
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    root: projectRoot,
    // 评测数据库写入系统临时目录，避免污染日常演示数据。
    envDir: path.join(projectRoot, "benchmarks", "empty-env"),
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        persistState: { path: statePath },
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        config: localBindingConfig,
      }),
    ],
  };
});
