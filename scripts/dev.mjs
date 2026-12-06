#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";
const children = [];
let shuttingDown = false;

function readDotenvMap() {
  const envPath = path.join(projectRoot, ".env");
  if (!existsSync(envPath)) return {};
  try {
    return dotenv.parse(readFileSync(envPath, "utf8"));
  } catch {
    return {};
  }
}

function resolvePort(key, dotenvMap, fallback) {
  const raw = dotenvMap[key]?.trim() || process.env[key]?.trim();
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1024 && num <= 65535 ? num : fallback;
}

function isChildAlive(child) {
  return Boolean(child.pid) && child.exitCode === null && child.signalCode === null;
}

function signalTree(child, signal) {
  if (!isChildAlive(child)) return;

  if (isWindows) {
    // Node/tsx and Vite both create descendants. /T is required to avoid
    // leaving the actual server process listening after the wrapper exits.
    const args = ["/PID", String(child.pid), "/T"];
    if (signal === "SIGKILL") args.push("/F");
    spawnSync("taskkill", args, {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }

  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error?.code !== "ESRCH") {
      console.error(`[dev] 向 PID ${child.pid} 发送 ${signal} 失败`, error);
    }
  }
}

function waitForExit(child) {
  if (!isChildAlive(child)) return Promise.resolve();
  return new Promise((resolve) => {
    child.once("exit", () => resolve());
    child.once("close", () => resolve());
  });
}

function start(name, args) {
  const child = spawn(process.execPath, args, {
    cwd: projectRoot,
    env: process.env,
    stdio: "inherit",
    windowsHide: true,
    // On POSIX this creates a process group so descendants can be terminated together.
    detached: !isWindows,
  });
  children.push({ name, child });

  child.once("error", (error) => {
    console.error(`[dev:${name}] 启动失败: ${error.message}`);
    void shutdown(1);
  });
  child.once("exit", (code, signal) => {
    if (shuttingDown) return;
    const reason = signal ? `signal ${signal}` : `code ${code ?? 1}`;
    console.error(`[dev:${name}] 已退出 (${reason})，正在停止其他开发进程…`);
    void shutdown(code ?? 1);
  });
}

async function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  process.exitCode = exitCode;

  const alive = children.map((entry) => entry.child).filter(isChildAlive);
  if (alive.length === 0) {
    process.exit(exitCode);
    return;
  }

  for (const child of alive) {
    signalTree(child, "SIGTERM");
  }

  const allExited = Promise.all(alive.map(waitForExit));
  let forceKillTimer;
  const timedOut = await Promise.race([
    allExited.then(() => false),
    new Promise((resolve) => {
      forceKillTimer = setTimeout(() => resolve(true), 3000);
      forceKillTimer.unref?.();
    }),
  ]);
  clearTimeout(forceKillTimer);

  if (timedOut) {
    const remaining = alive.filter(isChildAlive);
    if (remaining.length > 0) {
      console.error("[dev] 子进程 3s 内未响应 SIGTERM，执行 SIGKILL 强制清理…");
      for (const child of remaining) {
        signalTree(child, "SIGKILL");
      }
      await Promise.race([
        Promise.all(remaining.map(waitForExit)),
        new Promise((resolve) => setTimeout(resolve, 500)),
      ]);
    }
  }

  process.exit(exitCode);
}

const shutdownSignals = ["SIGINT", "SIGTERM", "SIGHUP"];
if (isWindows) shutdownSignals.push("SIGBREAK");
for (const signal of shutdownSignals) {
  process.once(signal, () => {
    void shutdown(signal === "SIGINT" || signal === "SIGBREAK" ? 0 : 1);
  });
}
process.once("uncaughtException", (error) => {
  console.error(error);
  void shutdown(1);
});
process.once("unhandledRejection", (error) => {
  console.error(error);
  void shutdown(1);
});
process.once("exit", () => {
  // Last-resort synchronous cleanup if exiting unexpectedly.
  for (const { child } of children) {
    if (isChildAlive(child)) signalTree(child, "SIGKILL");
  }
});

const dotenvMap = readDotenvMap();
const agentPort = resolvePort("AGENT_PORT", dotenvMap, 3001);
const webPort = resolvePort("WEB_PORT", dotenvMap, 5173);
const devHost = process.env.DEV_HOST?.trim() || "127.0.0.1";

console.log(
  `[dev] starting web (http://${devHost}:${webPort}) + agent (http://127.0.0.1:${agentPort})`,
);

const viteCli = path.join(projectRoot, "node_modules", "vite", "bin", "vite.js");
const viteArgs = [viteCli, "--host", devHost, "--port", String(webPort)];

start("agent", [
  "--import",
  "tsx",
  path.join(projectRoot, "server", "index.ts"),
]);
start("web", viteArgs);
