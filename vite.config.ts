import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

function readDotenvMap(rootDir: string): Record<string, string> {
  const envPath = path.join(rootDir, ".env");
  if (!existsSync(envPath)) return {};
  try {
    return dotenv.parse(readFileSync(envPath, "utf8"));
  } catch {
    return {};
  }
}

function resolvePort(
  key: "AGENT_PORT" | "WEB_PORT",
  dotenvMap: Record<string, string>,
  fallback: number,
): number {
  const raw = dotenvMap[key]?.trim() || process.env[key]?.trim();
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1024 && num <= 65535 ? num : fallback;
}

export default defineConfig(({ command }) => {
  const rootDir = __dirname;
  const dotenvMap = readDotenvMap(rootDir);
  const agentPort = resolvePort("AGENT_PORT", dotenvMap, 3001);
  const webPort = resolvePort("WEB_PORT", dotenvMap, 5173);
  const devHost = process.env.DEV_HOST?.trim() || "127.0.0.1";

  return {
    // Isolate Vite's env loader/watcher from the project root `.env` (which is
    // managed at runtime by the local Express config API and read once above).
    // Vite 5 falls back to `root` when `envDir` is falsy, so point to an
    // ignored non-public path instead of `false`.
    envDir: path.resolve(rootDir, "node_modules/.vite-env"),
    plugins: [vue()],
    base: command === "serve" ? "/" : process.env.VITE_BASE || "/shuyuan-lab/",
    resolve: {
      alias: { "@": path.resolve(rootDir, "src") },
    },
    server: {
      host: devHost,
      port: webPort,
      watch: {
        // Ignore root `.env` and atomic temp files (`.env.tmp.<pid>`) so saving
        // settings never triggers Vite server restarts or full page reloads.
        ignored: ["**/.env", "**/.env.*"],
      },
      proxy: {
        "/api": {
          target: `http://127.0.0.1:${agentPort}`,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes("node_modules/@codemirror/") ||
              id.includes("node_modules/@lezer/")
            ) {
              return "codemirror";
            }
            if (id.includes("node_modules/marked")) {
              return "markdown";
            }
            return undefined;
          },
        },
      },
    },
  };
});
